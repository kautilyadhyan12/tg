import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { MEAL_SCAN_SAVE_SECONDS, bodyMeasurementListResponseSchema, bodyMeasurementSchema, mealPhotoAnalysisSchema, nutritionTargetsResponseSchema, type VisionEvidence, type VisionItem } from "@app/shared";
import { buildApp } from "../src/app.js";
import { givePro } from "./givePro.js";
import { loadConfig } from "../src/config.js";
import { createMemoryRedis, type RedisLike } from "../src/redis.js";
import { quotaKey } from "../src/modules/quotas/service.js";
import { REFUSAL_REPORT_SECONDS, RETAKE_TTL_SECONDS, SCANNER_PAUSE_SECONDS } from "../src/modules/nutrition/service.js";
import { VisionProviderError, type VisionProvider, type VisionResult } from "../src/modules/nutrition/vision.adapter.js";
import { labelMore, servingOf, type FoodSearchProvider } from "../src/modules/nutrition/openfoodfacts.adapter.js";
import { MEAL_PHOTO, MEAL_PHOTO_BYTES } from "./fixtures/mealPhoto.js";
import { ageFirst, setAge } from "./setAge.js";
import { allowAiPhotosByEmail } from "./allowAiPhotos.js";

// Sentry is only ever called, never reached: a test that sets SENTRY_DSN reads what the app
// handed it. What the real SDK would send is test/sentry.test.ts's.
const sentry = vi.hoisted(() => ({ init: vi.fn(), captureException: vi.fn(), httpIntegration: vi.fn() }));
vi.mock("@sentry/node", () => sentry);

const url=process.env["DATABASE_URL"];const d=describe.skipIf(url===undefined||url==="");
/** A packaged list answering with these products, each served by its label. */
const listOf = (answer: (query: string) => { code: string; product_name: string; serving_size?: string; nutriments: Record<string, number> }[]): FoodSearchProvider => ({
  search: (query) => Promise.resolve(answer(query.toLowerCase()).map((p) => {
    const more = labelMore(p.nutriments);
    const serving = servingOf(p.serving_size);
    return { canonical: `off_${p.code}`, name: p.product_name, kcal: p.nutriments["energy-kcal_100g"] ?? 0, proteinG: p.nutriments["proteins_100g"] ?? 0, carbsG: p.nutriments["carbohydrates_100g"] ?? 0, fatG: p.nutriments["fat_100g"] ?? 0, fiberG: more.fiberG, serving: serving.grams, unit: serving.unit, source: "openfoodfacts" as const, more };
  })),
});

const PASSWORD="p26a-safe-test-password-1"; // gitleaks:allow
const env={NODE_ENV:"test",DATABASE_URL:url??"",WEB_ORIGIN:"http://localhost:5173",JWT_SECRET:"p26a-test-secret-0123456789abcdef-32",LOG_LEVEL:"error"}; // gitleaks:allow
type App=Awaited<ReturnType<typeof buildApp>>;
/** A scanned food as the reply is read (one list per food, RULINGS 2026-09-16), with no estimate of its own unless one is given: a food no table has is then named under "Not in the total", as these tests expect, and not estimated. */
const seen=(o:{name:string;canonical_hint:string;count?:number|null;grams?:number|null;kcal?:number|null;protein_g?:number|null;carbs_g?:number|null;fat_g?:number|null}):VisionItem=>({count:null,grams:null,kcal:null,protein_g:null,carbs_g:null,fat_g:null,...o});
/** Evidence as the model writes it on the wire: one list per food. */
const wire=(e:VisionEvidence)=>({meal_name:e.meal_name,items:e.items.map((i)=>[i.name,i.canonical_hint,i.count,i.grams,i.kcal,i.protein_g,i.carbs_g,i.fat_g]),unknown_items:e.unknown_items,photo_quality:e.photo_quality});
const goodEvidence:VisionEvidence={meal_name:"Dal and roti",items:[seen({name:"Dal",canonical_hint:"dal"}),seen({name:"Roti",canonical_hint:"roti",count:2})],unknown_items:[],photo_quality:"good"};
function fakeVision():VisionProvider&{queue:VisionEvidence[];calls:number}{const queue:VisionEvidence[]=[];return{queue,calls:0,analyze(){this.calls++;const evidence=queue.shift()??goodEvidence;return Promise.resolve({evidence,tokensIn:100,tokensOut:200} satisfies VisionResult);}};}
const noExternal:FoodSearchProvider={search:()=>Promise.resolve([])};
const jpeg=MEAL_PHOTO;

d("nutrition + body routes (real Postgres, fake providers)",()=>{
  const sql=postgres(url??"",{prepare:false,max:5});const redis=createMemoryRedis();const vision=fakeVision();let app:App|undefined;let ringApp:App|undefined;let cookieA="",cookieB="",userA="";
  const api=():App=>{if(app===undefined)throw new Error("beforeAll did not run");return app;};
  const inject=(method:"GET"|"POST"|"PUT"|"PATCH"|"DELETE",path:string,access:string,body?:unknown)=>api().inject({method,url:path,cookies:access===""?{}:{accessToken:access},headers:body===undefined?{}:{"content-type":"application/json"},...(body===undefined?{}:{payload:JSON.stringify(body)})});
  async function session(email:string){const reg=await inject("POST","/v1/auth/register","",{email,password:PASSWORD,displayName:"P26a Fixture"});if(reg.statusCode!==201)throw new Error(reg.body);const userId=reg.json<{userId:string}>().userId;const login=await inject("POST","/v1/auth/login","",{email,password:PASSWORD});await allowAiPhotosByEmail(sql,email);return{userId,access:login.cookies.find((c)=>c.name==="accessToken")?.value??""};}
  beforeAll(async()=>{await sql`DELETE FROM subscriptions WHERE owner_type='user' AND owner_id IN (SELECT id FROM users WHERE email LIKE 'p26a-%@example.com')`;await sql`DELETE FROM meal_logs WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p26a-%@example.com')`;await sql`DELETE FROM body_measurements WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p26a-%@example.com')`;await sql`DELETE FROM user_dishware WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p26a-%@example.com')`;await sql`DELETE FROM api_cost_events WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'p26a-%@example.com')`;await sql`DELETE FROM users WHERE email LIKE 'p26a-%@example.com'`;app=await buildApp(loadConfig(env),{redis,nutrition:{visionProvider:vision,foodSearchProvider:noExternal}});const a=await session("p26a-alice@example.com");userA=a.userId;cookieA=a.access;const b=await session("p26a-bob@example.com");cookieB=b.access;
    // A free account scans three times a month (rulings/2026-10-31-33b-iii-c.md) and these two scan all through the file, so both are on the $10 plan; the free limit has its own test below.
    for(const id of [a.userId,b.userId])await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${id}, id, 'active', 'pilot' FROM plans WHERE code='pro_us_m'`;},60_000);
  afterAll(async()=>{if(app!==undefined)await app.close();if(ringApp!==undefined)await ringApp.close();await sql.end({timeout:5});});

  it("auth and validation run before quota",async()=>{expect((await inject("POST","/v1/nutrition/analyze-photo","",{imageBase64:jpeg,mimeType:"image/jpeg"})).statusCode).toBe(401);for(let i=0;i<3;i++)expect((await inject("POST","/v1/nutrition/analyze-photo",cookieA,{imageBase64:"bad",mimeType:"image/jpeg"})).statusCode).toBe(400);const key=quotaKey("meal_scan",userA,"day",new Date());expect(await redis.get(key)).toBeNull();},30_000);

  let scanToken="",mealId="",dishId="",measurementId="";
  it("poor parse grants one single-use retake without a second quota unit",async()=>{vision.queue.push({...goodEvidence,photo_quality:"poor"},goodEvidence);const poor=await inject("POST","/v1/nutrition/analyze-photo",cookieA,{imageBase64:jpeg,mimeType:"image/jpeg"});expect(poor.statusCode).toBe(422);const retakeToken=poor.json<{retakeToken:string}>().retakeToken;const good=await inject("POST","/v1/nutrition/analyze-photo",cookieA,{imageBase64:jpeg,mimeType:"image/jpeg",retakeToken});expect(good.statusCode).toBe(200);scanToken=good.json<{scanToken:string}>().scanToken;expect(await redis.get(quotaKey("meal_scan",userA,"day",new Date()))).toBe("1");expect((await inject("POST","/v1/nutrition/analyze-photo",cookieA,{imageBase64:jpeg,mimeType:"image/jpeg",retakeToken})).statusCode).toBe(400);},30_000);

  it("confirms a photo meal, records ledger, and fires photo badge",async()=>{const scanResponse=await inject("POST","/v1/nutrition/analyze-photo",cookieA,{imageBase64:jpeg,mimeType:"image/jpeg"});expect(scanResponse.statusCode,scanResponse.body).toBe(200);const scan=scanResponse.json<{scanToken:string;items:{canonical:string}[]}>();scanToken=scan.scanToken;const confirmed=await inject("POST","/v1/nutrition/meals",cookieA,{scanToken,takenAt:new Date().toISOString(),items:scan.items.map((i)=>({canonical:i.canonical,grams:100}))});expect(confirmed.statusCode,confirmed.body).toBe(201);const meal=confirmed.json<{meal:{id:string;origin:string}}>().meal;mealId=meal.id;expect(meal.origin).toBe("photo");const [counts]=await sql<{photo:string;costs:string}[]>`SELECT (SELECT count(*) FROM meal_logs WHERE user_id=${userA} AND origin='photo') AS photo,(SELECT count(*) FROM api_cost_events WHERE user_id=${userA} AND feature='meal_scan') AS costs`;expect(counts?.photo).toBe("1");expect(Number(counts?.costs)).toBeGreaterThanOrEqual(2);const earned=await sql<{code:string}[]>`SELECT code FROM user_achievements WHERE user_id=${userA}`;expect(earned.map((v)=>v.code)).toEqual(expect.arrayContaining(["first_meal","photo_meal"]));},30_000);

  it("the ledger row names the configured scanner and prices it at that model's own list price (RULINGS 2026-09-15)",async()=>{
    // The fake provider reports 100 in + 200 out; the scanner is GPT-6 Luna ($0.10 / $0.50 per 1M): 10 + 100 micro-USD.
    const rows=await sql<{provider:string;units:string;unit_type:string;cost_micro:string}[]>`SELECT provider, units, unit_type, cost_micro FROM api_cost_events WHERE user_id=${userA} AND feature='meal_scan' ORDER BY at DESC LIMIT 1`;
    expect(rows[0]?.provider).toBe("openai:gpt-6-luna");
    expect(rows[0]?.unit_type).toBe("tokens");
    expect(Number(rows[0]?.units)).toBe(300);
    expect(String(rows[0]?.cost_micro)).toBe("110");
  },30_000);

  it("PATCH preserves originals in meal_log_corrections; foreign user gets 404",async()=>{const patch=await inject("PATCH",`/v1/nutrition/meals/${mealId}`,cookieA,{mealName:"Corrected meal"});expect(patch.statusCode).toBe(200);const rows=await sql<{field:string;original:unknown;corrected:unknown}[]>`SELECT field,original,corrected FROM meal_log_corrections WHERE meal_log_id=${mealId}`;expect(rows.some((r)=>r.field==="meal_name"&&r.original==="Dal and roti"&&r.corrected==="Corrected meal")).toBe(true);expect((await inject("GET",`/v1/nutrition/meals/${mealId}`,cookieB)).statusCode).toBe(404);expect((await inject("PATCH",`/v1/nutrition/meals/${mealId}`,cookieB,{mealName:"stolen"})).statusCode).toBe(404);},30_000);

  it("manual meal (GAP-2): no scanToken, items via food search, origin=manual, badge fires without photo badge",async()=>{const m=await session("p26a-manual@example.com");const created=await inject("POST","/v1/nutrition/meals",m.access,{mealName:"Lunch dal and rice",takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",grams:150},{canonical:"rice_white_cooked",grams:200}]});expect(created.statusCode,created.body).toBe(201);const meal=created.json<{meal:{origin:string;totals:{kcalPoint:number};items:{nutritionSource:string}[]}}>().meal;expect(meal.origin).toBe("manual");const exact=(kcalPer100:number,grams:number):number=>Math.round(kcalPer100*grams/100);expect(meal.totals.kcalPoint).toBe(exact(145,150)+exact(130,200));expect(meal.items.every((i)=>i.nutritionSource==="curated")).toBe(true);const earned=await sql<{code:string}[]>`SELECT code FROM user_achievements WHERE user_id=${m.userId}`;const codes=earned.map((v)=>v.code);expect(codes).toContain("first_meal");expect(codes).not.toContain("photo_meal");const unknown=await inject("POST","/v1/nutrition/meals",m.access,{mealName:"Mystery",takenAt:new Date().toISOString(),items:[{canonical:"definitely_not_a_food_xyz",grams:100}]});expect(unknown.statusCode).toBe(400);},30_000);

  // Preview endpoint (Kd-approved 2026-07-16 at the Card-5a smoke): the SERVER
  // answers "what would these grams be?" live, without saving — the client
  // never computes nutrition (2B). No quota (curated-table math, no AI spend).
  it("preview computes server-side nutrition without persisting or metering",async()=>{const before=await sql<{n:string}[]>`SELECT count(*) AS n FROM meal_logs WHERE user_id=${userA}`;const res=await inject("POST","/v1/nutrition/meals/preview",cookieA,{items:[{canonical:"dal_lentil_curry",grams:150},{canonical:"rice_white_cooked",grams:200}]});expect(res.statusCode,res.body).toBe(200);const preview=res.json<{items:{kcalPoint:number;proteinG:number}[];totals:{kcalPoint:number}}>();const exact=(kcalPer100:number,grams:number):number=>Math.round(kcalPer100*grams/100);expect(preview.totals.kcalPoint).toBe(exact(145,150)+exact(130,200));expect(preview.items).toHaveLength(2);const after=await sql<{n:string}[]>`SELECT count(*) AS n FROM meal_logs WHERE user_id=${userA}`;expect(after[0]?.n).toBe(before[0]?.n);},30_000);
  it("preview consumes no meal_scan quota in either window",async()=>{const read=async()=>[await redis.get(quotaKey("meal_scan",userA,"day",new Date())),await redis.get(quotaKey("meal_scan",userA,"month",new Date()))];const before=await read();expect((await inject("POST","/v1/nutrition/meals/preview",cookieA,{items:[{canonical:"dal_lentil_curry",grams:100}]})).statusCode).toBe(200);expect(await read()).toEqual(before);},30_000);
  it("preview: unknown food is 400, unauthenticated is 401, .strict() boundary rejects extra keys and bad grams",async()=>{expect((await inject("POST","/v1/nutrition/meals/preview",cookieA,{items:[{canonical:"definitely_not_a_food_xyz",grams:100}]})).statusCode).toBe(400);expect((await inject("POST","/v1/nutrition/meals/preview","",{items:[{canonical:"dal_lentil_curry",grams:100}]})).statusCode).toBe(401);expect((await inject("POST","/v1/nutrition/meals/preview",cookieA,{items:[{canonical:"dal_lentil_curry",grams:100}],smuggled:true})).statusCode).toBe(400);expect((await inject("POST","/v1/nutrition/meals/preview",cookieA,{items:[{canonical:"dal_lentil_curry",grams:-1}]})).statusCode).toBe(400);},30_000);

  // T3 finding (nutrition-preview): for OFF-sourced photo items the preview
  // MUST equal what confirm saves — both must read the same draft snapshot,
  // and previewing must not consume the single-use draft.
  it("preview with scanToken matches the confirmed meal exactly for an OFF-sourced draft item",async()=>{
    const offFood={canonical:"off_test_dish",name:"Test Dish",kcal:200,proteinG:10,carbsG:20,fatG:5,fiberG:0,serving:100,unit:"g",source:"openfoodfacts" as const};
    const offVision=fakeVision();offVision.queue.push({...goodEvidence,meal_name:"Test dish plate",items:[seen({name:"Test Dish",canonical_hint:"test dish",count:1})]});
    const app3=await buildApp(loadConfig(env),{redis:createMemoryRedis(),nutrition:{visionProvider:offVision,foodSearchProvider:{search:()=>Promise.resolve([offFood])}}});
    try{
      const login=async(email:string)=>{await app3.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD,displayName:"P26a OFF"})});const l=await app3.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD})});await allowAiPhotosByEmail(sql,email);return l.cookies.find((c)=>c.name==="accessToken")?.value??"";};
      const access=await login("p26a-off@example.com");
      const call=(url:string,body:unknown)=>app3.inject({method:"POST",url,headers:{"content-type":"application/json"},cookies:{accessToken:access},payload:JSON.stringify(body)});
      const scan=await call("/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      expect(scan.statusCode,scan.body).toBe(200);
      const draft=scan.json<{scanToken:string;items:{canonical:string}[]}>();
      expect(draft.items[0]?.canonical).toBe("off_test_dish");
      const items=[{canonical:"off_test_dish",grams:250}];
      const preview=await call("/v1/nutrition/meals/preview",{scanToken:draft.scanToken,items});
      expect(preview.statusCode,preview.body).toBe(200);
      const previewed=preview.json<{items:{kcalPoint:number;portionSource:string}[];totals:Record<string,number>}>();
      // Previewing must NOT consume the draft: confirm still succeeds after it.
      const confirmed=await call("/v1/nutrition/meals",{scanToken:draft.scanToken,takenAt:new Date().toISOString(),items});
      expect(confirmed.statusCode,confirmed.body).toBe(201);
      const meal=confirmed.json<{meal:{items:{kcalPoint:number;portionSource:string}[];totals:Record<string,number>}}>().meal;
      expect(previewed.totals).toEqual(meal.totals);
      expect(previewed.items[0]?.kcalPoint).toBe(meal.items[0]?.kcalPoint);
      expect(previewed.items[0]?.portionSource).toBe(meal.items[0]?.portionSource);
    }finally{await app3.close();}
  },30_000);

  // Card-5b smoke finding: an OFF food shown by /v1/nutrition/foods could not
  // be LOGGED manually — findFood full-text-searched the canonical slug and
  // missed. Search results must stay resolvable by canonical afterwards.
  it("a food returned by search is manually loggable by its canonical (OFF slug)",async()=>{
    const offFood={canonical:"off_moong_dal_x",name:"Moong Dal",kcal:476,proteinG:21,carbsG:51,fatG:21,fiberG:0,serving:100,unit:"g",source:"openfoodfacts" as const};
    // Provider answers ONLY the human query — a canonical-slug query misses,
    // exactly like the real OFF full-text search.
    const provider={search:(q:string)=>Promise.resolve(q==="moong dal"?[offFood]:[])};
    const app4=await buildApp(loadConfig(env),{redis:createMemoryRedis(),nutrition:{visionProvider:fakeVision(),foodSearchProvider:provider}});
    try{
      await app4.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-off2@example.com",password:PASSWORD,displayName:"P26a OFF2"})});
      const l=await app4.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-off2@example.com",password:PASSWORD})});
      await allowAiPhotosByEmail(sql, "p26a-off2@example.com");
      const access=l.cookies.find((c)=>c.name==="accessToken")?.value??"";
      const searched=await app4.inject({method:"GET",url:"/v1/nutrition/foods?q=moong%20dal",cookies:{accessToken:access}});
      expect(searched.statusCode).toBe(200);
      expect(searched.json<{items:{canonical:string}[]}>().items.some((f)=>f.canonical==="off_moong_dal_x")).toBe(true);
      const items=[{canonical:"off_moong_dal_x",grams:150}];
      const preview=await app4.inject({method:"POST",url:"/v1/nutrition/meals/preview",headers:{"content-type":"application/json"},cookies:{accessToken:access},payload:JSON.stringify({items})});
      expect(preview.statusCode,preview.body).toBe(200);
      const created=await app4.inject({method:"POST",url:"/v1/nutrition/meals",headers:{"content-type":"application/json"},cookies:{accessToken:access},payload:JSON.stringify({mealName:"Moong Dal",takenAt:new Date().toISOString(),items})});
      expect(created.statusCode,created.body).toBe(201);
      const meal=created.json<{meal:{totals:{kcalPoint:number}}}>().meal;
      expect(meal.totals.kcalPoint).toBe(Math.round(476*150/100));
    }finally{await app4.close();}
  },30_000);

  // Saving re-finds each food by its canonical, and a canonical holding another
  // food's (peanut_butter holds butter, pineapple holds apple) is still its own food.
  it("a food picked in the search box is the food priced, even when its canonical holds another food's",async()=>{
    const picked=["peanut_butter","almond_butter","orange_juice","apple_juice","pineapple","sweet_potato_baked","butter_chicken"];
    const res=await inject("POST","/v1/nutrition/meals/preview",cookieA,{items:picked.map((canonical)=>({canonical,grams:100}))});
    expect(res.statusCode,res.body).toBe(200);
    expect(res.json<{items:{canonical:string}[]}>().items.map((i)=>i.canonical)).toEqual(picked);
  },30_000);

  // What a photo's count and grams start each row at is the test plates' (nutrition.scan.routes.test.ts,
  // ROADMAP 7a-iv-b), where the count cases this plate held became review plates with the grams the model writes.
  it("names what matches no food beside what the model could not identify, and the draft it leaves confirms as the sheet starts it",async()=>{
    const counted=fakeVision();
    const item=(canonical_hint:string,count:number)=>seen({name:canonical_hint,canonical_hint,count});
    counted.queue.push({...goodEvidence,meal_name:"Counted plate",unknown_items:["Mystery sauce","  ","MYSTERY  sauce "],items:[item("chicken nuggets",6),item("beer",2),{...item("mango_lassi",1),name:"  Mango  Lassi "},{...item("black_garlic_relish",1),name:"   "},item("mystery sauce",1)]});
    const a=await buildApp(loadConfig(env),{redis:createMemoryRedis(),nutrition:{visionProvider:counted,foodSearchProvider:noExternal}});
    try{
      const email="p26a-counted@example.com";
      await a.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD,displayName:"P26a Counted"})});
      const login=await a.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD})});
      await allowAiPhotosByEmail(sql, email);
      const access=login.cookies.find((c)=>c.name==="accessToken")?.value??"";
      const call=(url:string,body:unknown)=>a.inject({method:"POST",url,cookies:{accessToken:access},headers:{"content-type":"application/json"},payload:JSON.stringify(body)});
      const scan=await call("/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      expect(scan.statusCode,scan.body).toBe(200);
      const draft=mealPhotoAnalysisSchema.parse(scan.json());
      // The model gave these no grams, so each starts where Add food starts it, an estimate.
      expect(draft.items.map((i)=>[i.canonical,i.portionEstimated])).toEqual([["chicken_nuggets",true],["beer_regular",true]]);
      // What matches no food is named beside what the model could not identify, once
      // each, by its name as written (a blank name by its hint), never a blank entry.
      expect(draft.unknownItems).toEqual(["Mystery sauce","Mango Lassi","black garlic relish"]);
      // The stored draft loads, and takes each row as the sheet sends it: by the measure it starts at.
      const confirmed=await call("/v1/nutrition/meals",{scanToken:draft.scanToken,takenAt:new Date().toISOString(),items:draft.items.map((i)=>({canonical:i.canonical,measure:i.startsAt.measure,amount:i.startsAt.amount}))});
      expect(confirmed.statusCode,confirmed.body).toBe(201);
      expect(confirmed.json<{meal:{items:{gramsPoint:number}[]}}>().meal.items.map((i)=>i.gramsPoint)).toEqual(draft.items.map((i)=>i.gramsPoint));
    }finally{await a.close();}
  },30_000);

  // A packaged product prices a scanned item (§3.5) only where its name holds every
  // word of the item's hint: the search's top product for other words is another
  // food, so the item is named as not on the list instead of priced as that food.
  it("a scanned item takes a packaged product only when the product's name holds every word of its hint",async()=>{
    // The search's top product for every query, and Yakult's label, "1 bottle (65 ml)". Every hint here is
    // one neither our list nor USDA holds ("chips" alone is USDA's rice chips), so the
    // packaged product is the table asked.
    const hit=(code:string,product_name:string,serving_size:string)=>({code,product_name,serving_size,nutriments:{"energy-kcal_100g":65}});
    const top=(q:string)=>q.includes("yakult")?hit("4901392000034","Yakult Original","1 bottle (65 ml)"):q.includes("noodles")?hit("4902105000001","Cup Noodles Chicken","1 cup (64 g)"):hit("1","Mystery","30 g");
    const answersEverything=listOf((q)=>[top(q)]);
    const scanned=fakeVision();
    const item=(name:string,canonical_hint:string,count:number|null=null)=>seen({name,canonical_hint,count});
    // Three bottles the model saw at 195 g, 127 kcal: Yakult's own 65 kcal per 100 g.
    const yakult=seen({name:"Yakult",canonical_hint:"bottles of yakult",count:3,grams:195,kcal:127,protein_g:2,carbs_g:30,fat_g:0});
    scanned.queue.push({...goodEvidence,meal_name:"Packaged plate",unknown_items:[],items:[item("Mystery sauce","mystery sauce"),yakult,item("Chips","qwzxchips"),item("Bowl noodles","bowl noodles")]});
    const a=await buildApp(loadConfig(env),{redis:createMemoryRedis(),nutrition:{visionProvider:scanned,foodSearchProvider:answersEverything}});
    try{
      const email="p26a-packaged@example.com";
      await a.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD,displayName:"P26a Packaged"})});
      const login=await a.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD})});
      await allowAiPhotosByEmail(sql, email);
      const access=login.cookies.find((c)=>c.name==="accessToken")?.value??"";
      const scan=await a.inject({method:"POST",url:"/v1/nutrition/analyze-photo",cookies:{accessToken:access},headers:{"content-type":"application/json"},payload:JSON.stringify({imageBase64:jpeg,mimeType:"image/jpeg"})});
      expect(scan.statusCode,scan.body).toBe(200);
      const draft=mealPhotoAnalysisSchema.parse(scan.json());
      // Three 65 g bottles, by the label's own pack, which the photo's count and grams agree on.
      expect(draft.items.map((i)=>[i.canonical,i.gramsPoint,i.startsAt,i.portionEstimated])).toEqual([["off_4901392000034",195,{measure:"serving",amount:3},false]]);
      expect(draft.items[0]?.measures.map((m)=>[m.id,m.name,m.grams])).toEqual([["serving","bottle",65],["g","g",1],["oz","oz",28.349523125]]);
      // Cup Noodles is no bowl noodles: "bowl" is the food's own word, not a measure.
      expect(draft.unknownItems).toEqual(["Mystery sauce","Chips","Bowl noodles"]);
    }finally{await a.close();}
  },30_000);

  // The curated list carries each food's diet and citation for the server's own
  // use; the search box receives the fields every food has, and its measures
  // (ROADMAP 7a-iv-a).
  it("search sends a curated food's reference fields and measures, never the list's diet or citation",async()=>{
    const res=await inject("GET","/v1/nutrition/foods?q=ham&limit=3",cookieA);
    expect(res.statusCode,res.body).toBe(200);
    const items=res.json<{items:Record<string,unknown>[]}>().items;
    expect(items[0]?.["canonical"]).toBe("ham_sliced");
    expect(items.length).toBeGreaterThan(0);
    for(const item of items)expect(Object.keys(item).sort()).toEqual(["canonical","carbsG","fatG","fiberG","kcal","measures","name","proteinG","serving","source","startsAt","startsKcal","unit"]);
  },30_000);

  it("search lists each food's calories at its start as a save of that amount prices them (32b-ii-b's review, L6)",async()=>{
    for(const q of ["apple","rice","bacon","ham"]){
      const res=await inject("GET",`/v1/nutrition/foods?q=${q}&limit=3`,cookieA);
      expect(res.statusCode,res.body).toBe(200);
      for(const food of res.json<{items:{canonical:string;startsAt:{measure:string;amount:number};startsKcal:number}[]}>().items){
        const priced=await inject("POST","/v1/nutrition/meals/preview",cookieA,{items:[{canonical:food.canonical,measure:food.startsAt.measure,amount:food.startsAt.amount}]});
        expect(priced.statusCode,priced.body).toBe(200);
        expect(priced.json<{totals:{kcalPoint:number}}>().totals.kcalPoint,`${q}: ${food.canonical}`).toBe(food.startsKcal);
      }
    }
  },60_000);

  // T3 (manual-off-foods) violation 1: an OFF slug EMBEDDING a curated
  // canonical (off_banana_chips ⊃ banana) must save the OFF macros the search
  // displayed — never hijack to curated banana via the fuzzy substring match.
  it("an off_ canonical embedding a curated slug saves the OFF food, not the curated hijack",async()=>{
    const chips={canonical:"off_banana_chips",name:"Banana Chips",kcal:519,proteinG:2.3,carbsG:58,fatG:34,fiberG:7.7,serving:30,unit:"g",source:"openfoodfacts" as const};
    const provider={search:(q:string)=>Promise.resolve(q==="banana chips"?[chips]:[])};
    const app5=await buildApp(loadConfig(env),{redis:createMemoryRedis(),nutrition:{visionProvider:fakeVision(),foodSearchProvider:provider}});
    try{
      await app5.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-off3@example.com",password:PASSWORD,displayName:"P26a OFF3"})});
      const l=await app5.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-off3@example.com",password:PASSWORD})});
      await allowAiPhotosByEmail(sql, "p26a-off3@example.com");
      const access=l.cookies.find((c)=>c.name==="accessToken")?.value??"";
      await app5.inject({method:"GET",url:"/v1/nutrition/foods?q=banana%20chips",cookies:{accessToken:access}});
      const created=await app5.inject({method:"POST",url:"/v1/nutrition/meals",headers:{"content-type":"application/json"},cookies:{accessToken:access},payload:JSON.stringify({mealName:"Chips",takenAt:new Date().toISOString(),items:[{canonical:"off_banana_chips",grams:100}]})});
      expect(created.statusCode,created.body).toBe(201);
      const meal=created.json<{meal:{totals:{kcalPoint:number};items:{nutritionSource:string}[]}}>().meal;
      expect(meal.totals.kcalPoint).toBe(519); // OFF chips, NOT curated banana's 89
      expect(meal.items[0]?.nutritionSource).toBe("openfoodfacts");
    }finally{await app5.close();}
  },30_000);

  // Kd ruling 2026-07-17: mealType is a user-chosen label; takenAt stays the
  // exact real time. Nullable; PATCH null clears; invalid values 400.
  it("mealType: stored on create, patchable, clearable, invalid rejected",async()=>{
    const m=await session("p26a-mealtype@example.com");
    const created=await inject("POST","/v1/nutrition/meals",m.access,{mealName:"Late dal",takenAt:new Date().toISOString(),mealType:"dinner",items:[{canonical:"dal_lentil_curry",grams:150}]});
    expect(created.statusCode,created.body).toBe(201);
    const meal=created.json<{meal:{id:string;mealType:string|null}}>().meal;
    expect(meal.mealType).toBe("dinner");
    const relabeled=await inject("PATCH",`/v1/nutrition/meals/${meal.id}`,m.access,{mealType:"lunch"});
    expect(relabeled.json<{meal:{mealType:string|null}}>().meal.mealType).toBe("lunch");
    // takenAt edit does NOT disturb the label (the whole point of the ruling).
    const timeEdit=await inject("PATCH",`/v1/nutrition/meals/${meal.id}`,m.access,{takenAt:new Date(Date.now()-3600_000).toISOString()});
    expect(timeEdit.json<{meal:{mealType:string|null}}>().meal.mealType).toBe("lunch");
    const cleared=await inject("PATCH",`/v1/nutrition/meals/${meal.id}`,m.access,{mealType:null});
    expect(cleared.json<{meal:{mealType:string|null}}>().meal.mealType).toBeNull();
    expect((await inject("POST","/v1/nutrition/meals",m.access,{mealName:"Bad",takenAt:new Date().toISOString(),mealType:"brunch",items:[{canonical:"dal_lentil_curry",grams:100}]})).statusCode).toBe(400);
    // Unlabeled create stays null (no default invented).
    const plain=await inject("POST","/v1/nutrition/meals",m.access,{mealName:"Plain",takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",grams:100}]});
    expect(plain.json<{meal:{mealType:string|null}}>().meal.mealType).toBeNull();
  },30_000);

  it("takenAt more than 24h in the future is a 400 (GAP-3)",async()=>{const future=new Date(Date.now()+25*60*60*1000).toISOString();const res=await inject("POST","/v1/nutrition/meals",cookieA,{mealName:"Time travel",takenAt:future,items:[{canonical:"dal_lentil_curry",grams:100}]});expect(res.statusCode).toBe(400);},30_000);

  // Card 5c — meal composition. These run on FRESH app instances (own
  // in-memory rate limiter + redis, the OFF-test precedent above) so they cost
  // nothing against the shared per-IP auth budget (DECISIONS 2026-07-11 GAP-4).
  async function freshApp(email:string){const a=await buildApp(loadConfig(env),{redis:createMemoryRedis(),nutrition:{visionProvider:fakeVision(),foodSearchProvider:noExternal}});await a.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD,displayName:"P26a Comp"})});const l=await a.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email,password:PASSWORD})});await allowAiPhotosByEmail(sql,email);const access=l.cookies.find((c)=>c.name==="accessToken")?.value??"";const call=(method:"GET"|"POST"|"PATCH"|"DELETE",url:string,body?:unknown)=>a.inject({method,url,cookies:{accessToken:access},headers:body===undefined?{}:{"content-type":"application/json"},...(body===undefined?{}:{payload:JSON.stringify(body)})});return{app:a,call};}

  // A photo CONFIRM may carry EXTRA items the user added by search beyond the
  // scan draft (the oats-with-milk case). The extra resolves via findFood at
  // rung 'default'; the originalItems-vs-items diff records the addition as a
  // Stage-5 correction (no new plumbing). Preview reads the same draft so live
  // math == what is saved; the draft survives the preview.
  it("confirm/preview accept an EXTRA item beyond the scan draft; addition is a Stage-5 correction",async()=>{
    const {app:a,call}=await freshApp("p26a-comp1@example.com");
    try{
      const scan=await call("POST","/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      expect(scan.statusCode,scan.body).toBe(200);
      const draft=scan.json<{scanToken:string;items:{canonical:string;gramsPoint:number}[]}>();
      // draft = dal + roti; the user adds milk (curated, NOT in the draft).
      const items=[...draft.items.map((i)=>({canonical:i.canonical,grams:120})),{canonical:"milk_whole",grams:200}];
      // Preview includes the extra and does NOT consume the single-use draft.
      const preview=await call("POST","/v1/nutrition/meals/preview",{scanToken:draft.scanToken,items});
      expect(preview.statusCode,preview.body).toBe(200);
      const previewed=preview.json<{totals:Record<string,number>;items:{canonical:string}[]}>();
      expect(previewed.items.map((i)=>i.canonical)).toContain("milk_whole");
      const confirmed=await call("POST","/v1/nutrition/meals",{scanToken:draft.scanToken,takenAt:new Date().toISOString(),items});
      expect(confirmed.statusCode,confirmed.body).toBe(201);
      const meal=confirmed.json<{meal:{id:string;totals:Record<string,number>;items:{canonical:string;portionSource:string}[]}}>().meal;
      expect(meal.items).toHaveLength(3);
      expect(meal.items.map((i)=>i.canonical)).toContain("milk_whole");
      // added item is rung 'default' (it had no draft estimate).
      expect(meal.items.find((i)=>i.canonical==="milk_whole")?.portionSource).toBe("default");
      // preview equals what confirm saved.
      expect(previewed.totals).toEqual(meal.totals);
    }finally{await a.close();}
  },30_000);

  // T3 finding 2, degenerate case: a confirm whose items are ALL additions
  // (every drafted item deselected) estimated nothing, so there is no
  // correction and no rung to stamp. Without the guard, worst([]) falls through
  // every .some() and fabricates the BEST rung ('user_dishware') — a row
  // claiming user-dishware produced a corrected-away estimate that never was.
  it("an all-additions confirm writes NO correction row (worst([]) can never fabricate a rung)",async()=>{
    const {app:a,call}=await freshApp("p26a-comp4@example.com");
    try{
      const scan=await call("POST","/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      const draft=scan.json<{scanToken:string}>();
      const confirmed=await call("POST","/v1/nutrition/meals",{scanToken:draft.scanToken,takenAt:new Date().toISOString(),items:[{canonical:"milk_whole",grams:200}]});
      expect(confirmed.statusCode,confirmed.body).toBe(201);
      const meal=confirmed.json<{meal:{id:string;items:{canonical:string}[]}}>().meal;
      expect(meal.items.map((i)=>i.canonical)).toEqual(["milk_whole"]);
      const corr=await sql<{portion_source:string|null}[]>`SELECT portion_source FROM meal_log_corrections WHERE meal_log_id=${meal.id}`;
      expect(corr).toHaveLength(0);
    }finally{await a.close();}
  },30_000);

  // T3 Card 5c F3: the confirm classification branch must NOT discard a draft
  // that take() successfully recovers. Simulate a Redis flap where get() is
  // momentarily blind (returns null) but take()'s Lua GET+DEL still sees the
  // key — confirmMeal must build from the recovered draft, not 400 it away.
  it("a confirm whose readDraft.get is blind but take() recovers the draft still succeeds (F3 flap)",async()=>{
    const base=createMemoryRedis();
    let blindGets=1; // blind for exactly the confirm's first draft get, then normal
    const flaky:RedisLike={
      incrWithTtl:(k,t)=>base.incrWithTtl(k,t),
      decrIfPositive:(k)=>base.decrIfPositive(k),
      setNx:(k,t,v)=>base.setNx(k,t,v),
      // The draft key (`meal-scan:`) reads null once — the "Redis momentarily
      // down" moment. take() below still sees it: the flap recovered.
      get:(k)=>k.startsWith("meal-scan:")&&blindGets-->0?Promise.resolve(null):base.get(k),
      setex:(k,t,v)=>base.setex(k,t,v),
      take:(k)=>base.take(k),
      del:(k)=>base.del(k),
      close:()=>base.close(),
    };
    const app6=await buildApp(loadConfig(env),{redis:flaky,nutrition:{visionProvider:fakeVision(),foodSearchProvider:noExternal}});
    try{
      await app6.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-flap@example.com",password:PASSWORD,displayName:"P26a Flap"})});
      const l=await app6.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-flap@example.com",password:PASSWORD})});
      await allowAiPhotosByEmail(sql, "p26a-flap@example.com");
      const access=l.cookies.find((c)=>c.name==="accessToken")?.value??"";
      const c=(url:string,body:unknown)=>app6.inject({method:"POST",url,headers:{"content-type":"application/json"},cookies:{accessToken:access},payload:JSON.stringify(body)});
      const scan=await c("/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      const draft=scan.json<{scanToken:string;items:{canonical:string}[]}>();
      const confirmed=await c("/v1/nutrition/meals",{scanToken:draft.scanToken,takenAt:new Date().toISOString(),items:draft.items.map((i)=>({canonical:i.canonical,grams:100}))});
      // The blind get would have 400'd on the old code; the recovered take saves it.
      expect(confirmed.statusCode,confirmed.body).toBe(201);
    }finally{await app6.close();}
  },30_000);
  it("an unsaved scan can still be saved a day later, a saved one is gone at once, and bytes that are no picture are refused unscanned (33b-i)",async()=>{
    const base=createMemoryRedis();const kept:{key:string;ttl:number}[]=[];const scanner=fakeVision();
    const recording:RedisLike={
      incrWithTtl:(k,t)=>base.incrWithTtl(k,t),
      decrIfPositive:(k)=>base.decrIfPositive(k),
      setNx:(k,t,v)=>base.setNx(k,t,v),
      get:(k)=>base.get(k),
      setex:(k,t,v)=>{kept.push({key:k,ttl:t});return base.setex(k,t,v);},
      take:(k)=>base.take(k),
      del:(k)=>base.del(k),
      close:()=>base.close(),
    };
    const app7=await buildApp(loadConfig(env),{redis:recording,nutrition:{visionProvider:scanner,foodSearchProvider:noExternal}});
    try{
      await app7.inject({method:"POST",url:"/v1/auth/register",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-dayold@example.com",password:PASSWORD,displayName:"P26a Day"})});
      const l=await app7.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-dayold@example.com",password:PASSWORD})});
      await allowAiPhotosByEmail(sql, "p26a-dayold@example.com");
      const access=l.cookies.find((c)=>c.name==="accessToken")?.value??"";
      const c=(url:string,body:unknown)=>app7.inject({method:"POST",url,headers:{"content-type":"application/json"},cookies:{accessToken:access},payload:JSON.stringify(body)});
      const madeUp=(()=>{const bytes=Buffer.alloc(1200,1);bytes[0]=0xff;bytes[1]=0xd8;bytes[2]=0xff;return bytes.toString("base64");})();
      const refused=await c("/v1/nutrition/analyze-photo",{imageBase64:madeUp,mimeType:"image/jpeg"});
      expect(refused.statusCode,refused.body).toBe(400);
      expect(refused.json<{error:string}>().error).toBe("invalid_image");
      expect(scanner.calls).toBe(0);
      // A poor photo's free try still runs out in ten minutes; the scan it brings is kept a day.
      scanner.queue.push({...goodEvidence,photo_quality:"poor"});
      const poor=await c("/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      expect(poor.statusCode,poor.body).toBe(422);
      expect(kept.filter((k)=>k.key.startsWith("meal-retake:")).map((k)=>k.ttl)).toEqual([RETAKE_TTL_SECONDS]);
      expect(RETAKE_TTL_SECONDS).toBe(10*60);
      const scan=await c("/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg",retakeToken:poor.json<{retakeToken:string}>().retakeToken});
      expect(scan.statusCode,scan.body).toBe(200);
      const draft=scan.json<{scanToken:string;items:{canonical:string}[]}>();
      const drafts=kept.filter((k)=>k.key.startsWith("meal-scan:"));
      expect(drafts.map((k)=>k.ttl)).toEqual([MEAL_SCAN_SAVE_SECONDS]);
      expect(MEAL_SCAN_SAVE_SECONDS).toBe(24*60*60);
      const saved=await c("/v1/nutrition/meals",{id:randomUUID(),scanToken:draft.scanToken,takenAt:new Date().toISOString(),items:draft.items.map((i)=>({canonical:i.canonical,grams:100}))});
      expect(saved.statusCode,saved.body).toBe(201);
      expect(await base.get(drafts[0]?.key??"")).toBeNull();
    }finally{await app7.close();}
  },30_000);

  // The other half of T3 finding 2: when the user BOTH corrects the estimate
  // and adds an item, the correction row covers the estimated items ONLY —
  // stamped with the rung that produced the corrected-away number.
  it("a corrected estimate + an added item: the correction records the estimate only, never the addition",async()=>{
    const {app:a,call}=await freshApp("p26a-comp3@example.com");
    try{
      const scan=await call("POST","/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      const draft=scan.json<{scanToken:string;items:{canonical:string;gramsPoint:number}[]}>();
      const items=[...draft.items.map((i)=>({canonical:i.canonical,grams:i.gramsPoint+37})),{canonical:"milk_whole",grams:200}];
      const confirmed=await call("POST","/v1/nutrition/meals",{scanToken:draft.scanToken,takenAt:new Date().toISOString(),items});
      expect(confirmed.statusCode,confirmed.body).toBe(201);
      const meal=confirmed.json<{meal:{id:string;items:unknown[]}}>().meal;
      expect(meal.items).toHaveLength(3);
      const rows=await sql<{field:string;original:{canonical:string}[];corrected:{canonical:string}[];portion_source:string|null}[]>`
        SELECT field,original,corrected,portion_source FROM meal_log_corrections WHERE meal_log_id=${meal.id} AND field='items'`;
      expect(rows).toHaveLength(1);
      const row=rows[0];
      // Both sides carry the 2 ESTIMATED items; milk appears on neither.
      expect(row?.original.map((i)=>i.canonical)).toEqual(draft.items.map((i)=>i.canonical));
      expect(row?.corrected.map((i)=>i.canonical)).toEqual(draft.items.map((i)=>i.canonical));
      expect(row?.corrected.some((i)=>i.canonical==="milk_whole")).toBe(false);
      // Stamped with the estimate's rung. Since ROADMAP 7a-iv-b a scanned row starts at
      // the photo's grams or a measure its count agrees with, never a regional prior, so
      // that rung is 'default', as an added item's is: the canonicals above are what
      // tell the estimate from the addition.
      expect(row?.portion_source).toBe("default");
    }finally{await a.close();}
  },30_000);

  // T3 Card 5c: a rejected confirm must NOT consume the scan. takeDraft is
  // destructive, so resolving items after it meant one unresolvable ingredient
  // killed the scanToken outright — the user's only way back was another photo
  // (a fresh vision call + another quota unit) to fix one bad item.
  it("an EXTRA item with an unknown canonical 400s the confirm WITHOUT burning the scan; mealType persists through a photo confirm (5b T3 advisory)",async()=>{
    const {app:a,call}=await freshApp("p26a-comp2@example.com");
    try{
      const scan=await call("POST","/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      const d=scan.json<{scanToken:string;items:{canonical:string}[]}>();
      const good=d.items.map((i)=>({canonical:i.canonical,grams:100}));
      // 1) unknown extra → 400 (never a silent drop).
      const bad=[...good,{canonical:"definitely_not_a_food_xyz",grams:100}];
      expect((await call("POST","/v1/nutrition/meals",{scanToken:d.scanToken,takenAt:new Date().toISOString(),items:bad})).statusCode).toBe(400);
      // 2) …and the SAME scanToken still works once the bad item is dropped —
      //    the whole point: fixing a typo must not cost another photo. This
      //    doubles as the mealType-through-photo-confirm assertion.
      const confirmed=await call("POST","/v1/nutrition/meals",{scanToken:d.scanToken,takenAt:new Date().toISOString(),mealType:"breakfast",items:good});
      expect(confirmed.statusCode,confirmed.body).toBe(201);
      expect(confirmed.json<{meal:{mealType:string|null}}>().meal.mealType).toBe("breakfast");
      // 3) the draft IS single-use: a replay of the now-consumed token 400s.
      expect((await call("POST","/v1/nutrition/meals",{scanToken:d.scanToken,takenAt:new Date().toISOString(),items:good})).statusCode).toBe(400);
    }finally{await a.close();}
  },30_000);

  it("Redis down: meal_scan fails CLOSED with 503 and the provider is never called (quotas.py doctrine)",async()=>{const downRedis=createMemoryRedis();const vision2=fakeVision();const app2=await buildApp(loadConfig(env),{redis:downRedis,nutrition:{visionProvider:vision2,foodSearchProvider:noExternal}});try{const login=await app2.inject({method:"POST",url:"/v1/auth/login",headers:{"content-type":"application/json"},payload:JSON.stringify({email:"p26a-alice@example.com",password:PASSWORD})});await allowAiPhotosByEmail(sql,"p26a-alice@example.com");const access=login.cookies.find((c)=>c.name==="accessToken")?.value??"";downRedis.down=true;const res=await app2.inject({method:"POST",url:"/v1/nutrition/analyze-photo",headers:{"content-type":"application/json"},cookies:{accessToken:access},payload:JSON.stringify({imageBase64:jpeg,mimeType:"image/jpeg"})});expect(res.statusCode).toBe(503);expect(vision2.calls).toBe(0);}finally{await app2.close();}},30_000);

  it("cross-user: B cannot DELETE A's meal, confirm a foreign scanToken, or spend a foreign retake token (T3 R9 gap)",async()=>{
    // Fresh scanner C so this test never leans on A's quota budget.
    const c=await session("p26a-scanner@example.com");await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'user', ${c.userId}, id, 'active', 'pilot' FROM plans WHERE code='pro_us_m'`;
    // B tries to delete A's meal.
    expect((await inject("DELETE",`/v1/nutrition/meals/${mealId}`,cookieB)).statusCode).toBe(404);
    // C scans; B tries to confirm C's scanToken → invalid (drafts are user-bound).
    const scan=await inject("POST","/v1/nutrition/analyze-photo",c.access,{imageBase64:jpeg,mimeType:"image/jpeg"});
    expect(scan.statusCode,scan.body).toBe(200);
    const foreignConfirm=await inject("POST","/v1/nutrition/meals",cookieB,{scanToken:scan.json<{scanToken:string}>().scanToken,takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",grams:100}]});
    expect(foreignConfirm.statusCode).toBe(400);
    // C earns a retake; B tries to spend it → invalid (token keys are user-bound).
    vision.queue.push({...goodEvidence,photo_quality:"poor"});
    const poor=await inject("POST","/v1/nutrition/analyze-photo",c.access,{imageBase64:jpeg,mimeType:"image/jpeg"});
    expect(poor.statusCode,poor.body).toBe(422);
    const stolen=await inject("POST","/v1/nutrition/analyze-photo",cookieB,{imageBase64:jpeg,mimeType:"image/jpeg",retakeToken:poor.json<{retakeToken:string}>().retakeToken});
    expect(stolen.statusCode).toBe(400);
  },60_000);

  it("corrections written for items and taken_at edits too; confirm-time originalItems diff recorded (T3 R9 gap)",async()=>{
    // Fresh user E: scan → confirm (meal 1, changed grams → confirm-time
    // correction), then PATCH items+taken_at (edit-time corrections). 2 scans
    // total — inside the free 3/month budget.
    const e=await session("p26a-corrections@example.com");
    const scan1=await inject("POST","/v1/nutrition/analyze-photo",e.access,{imageBase64:jpeg,mimeType:"image/jpeg"});
    expect(scan1.statusCode,scan1.body).toBe(200);
    const body1=scan1.json<{scanToken:string;items:{canonical:string;gramsPoint:number}[]}>();
    const confirmed=await inject("POST","/v1/nutrition/meals",e.access,{scanToken:body1.scanToken,takenAt:new Date().toISOString(),items:body1.items.map((i)=>({canonical:i.canonical,grams:i.gramsPoint+37}))});
    expect(confirmed.statusCode,confirmed.body).toBe(201);
    const eMealId=confirmed.json<{meal:{id:string}}>().meal.id;
    const eReadAt=confirmed.json<{meal:{itemsVersion:string}}>().meal.itemsVersion;
    // Confirm-time originalItems diff, stamped with the ORIGINAL rung ('default' for every scanned row since ROADMAP 7a-iv-b).
    const conf=await sql<{field:string;portion_source:string|null}[]>`SELECT field,portion_source FROM meal_log_corrections WHERE meal_log_id=${eMealId}`;
    expect(conf.some((r)=>r.field==="items"&&r.portion_source==="default")).toBe(true);
    // Edit-time: items + taken_at PATCH each write a correction row.
    const newTime=new Date(Date.now()-60*60*1000).toISOString();
    const patch=await inject("PATCH",`/v1/nutrition/meals/${eMealId}`,e.access,{takenAt:newTime,items:[{canonical:"dal_lentil_curry",grams:250}],itemsVersion:eReadAt});
    expect(patch.statusCode,patch.body).toBe(200);
    const fields=await sql<{field:string}[]>`SELECT field FROM meal_log_corrections WHERE meal_log_id=${eMealId}`;
    const names=fields.map((f)=>f.field);
    expect(names).toContain("taken_at");
    expect(names.filter((n)=>n==="items").length).toBeGreaterThanOrEqual(2);
  },60_000);

  it("kcal display: exact integers (Kd 2026-07-16, supersedes §3.3 round-to-10) and point INSIDE its range",async()=>{
    const m=await session("p26a-round@example.com");
    // chicken breast 165 kcal/100g → exact collapsed range [165,165], point 165.
    const created=await inject("POST","/v1/nutrition/meals",m.access,{mealName:"Chicken",takenAt:new Date().toISOString(),items:[{canonical:"chicken_breast_cooked",grams:100}]});
    expect(created.statusCode,created.body).toBe(201);
    const item=created.json<{meal:{items:{kcalPoint:number;kcalLow:number;kcalHigh:number}[]}}>().meal.items[0];
    expect(item?.kcalLow).toBe(165);
    expect(item?.kcalHigh).toBe(165);
    expect(item?.kcalPoint).toBe(165);
    expect((item?.kcalPoint??0)>=(item?.kcalLow??0)&&(item?.kcalPoint??0)<=(item?.kcalHigh??1)).toBe(true);
  },30_000);

  // The profile's weight IS the newest weight-bearing measurement by date, and a
  // typed weight (PATCH /v1/users/me) is a measurement of its own — so deleting
  // the last weigh-in falls back to what was typed, never to a blank. The
  // weigh-in is dated one second after the TYPED row (read back, not assumed),
  // so it outranks it by date and not by this process's clock. Emptying the
  // number is its own request, made at the end.
  it("dishware and body measurement CRUD are tenant-scoped; a measurement sets current weight",async()=>{const dish=await inject("POST","/v1/nutrition/dishware",cookieA,{label:"My katori",containerClass:"standard_katori",volumeMl:180});dishId=dish.json<{dishware:{id:string}}>().dishware.id;expect((await inject("PATCH",`/v1/nutrition/dishware/${dishId}`,cookieB,{volumeMl:999})).statusCode).toBe(404);const weightOf=async()=>(await inject("GET","/v1/users/me",cookieA)).json<{user:{weightKg:number|null}}>().user.weightKg;expect((await inject("PATCH","/v1/users/me",cookieA,{weightKg:70})).statusCode).toBe(200);expect(await weightOf()).toBe(70);const typedAt=(await sql<{measured_at:Date}[]>`SELECT measured_at FROM body_measurements WHERE user_id=${userA} AND source='self_reported' ORDER BY measured_at DESC LIMIT 1`)[0]?.measured_at;if(typedAt===undefined)throw new Error("the typed weight wrote no row");const measurement=await inject("POST","/v1/nutrition/body-measurements",cookieA,{measuredAt:new Date(typedAt.getTime()+1000).toISOString(),weightKg:72.5,metrics:{waist_cm:80}});measurementId=measurement.json<{measurement:{id:string}}>().measurement.id;expect(await weightOf()).toBe(72.5);expect((await inject("DELETE",`/v1/nutrition/body-measurements/${measurementId}`,cookieB)).statusCode).toBe(404);expect((await inject("DELETE",`/v1/nutrition/body-measurements/${measurementId}`,cookieA)).statusCode).toBe(204);expect(await weightOf()).toBe(70);expect((await inject("PATCH","/v1/users/me",cookieA,{weightKg:null})).statusCode).toBe(200);expect(await weightOf()).toBeNull();},30_000);

  // A typed row must stay a typed row: the PATCH refuses `source` (and any
  // other key it does not know) as a 400 at the boundary, never as a silent drop.
  // A stranger's edit is a 404 that changes nothing, and every row the routes
  // send matches the shared contract — createdAt included, which the web
  // needs to date a typed row.
  it("PATCH body-measurement: source and stray keys are 400, a stranger's edit is 404, a real edit is 200",async()=>{
    const created=await inject("POST","/v1/nutrition/body-measurements",cookieA,{measuredAt:new Date().toISOString(),weightKg:75,metrics:{waist_cm:82,hip_cm:95}});
    expect(created.statusCode,created.body).toBe(201);
    const id=bodyMeasurementSchema.parse(created.json<{measurement:unknown}>().measurement).id;
    expect((await inject("PATCH",`/v1/nutrition/body-measurements/${id}`,cookieA,{source:"manual"})).statusCode).toBe(400);
    expect((await inject("PATCH",`/v1/nutrition/body-measurements/${id}`,cookieA,{weightKg:76,source:"self_reported"})).statusCode).toBe(400);
    expect((await inject("PATCH",`/v1/nutrition/body-measurements/${id}`,cookieA,{weightKg:76,smuggled:true})).statusCode).toBe(400);
    const edited=await inject("PATCH",`/v1/nutrition/body-measurements/${id}`,cookieA,{weightKg:76});
    expect(edited.statusCode,edited.body).toBe(200);
    expect(bodyMeasurementSchema.parse(edited.json<{measurement:unknown}>().measurement)).toMatchObject({weightKg:76,source:"manual"});
    expect((await inject("PATCH",`/v1/nutrition/body-measurements/${id}`,cookieB,{weightKg:99})).statusCode).toBe(404);
    const [still]=await sql<{weight_kg:string|null;metrics:unknown}[]>`SELECT weight_kg, metrics FROM body_measurements WHERE id=${id}`;
    expect(still?.weight_kg).toBe("76.00");
    // A change to the weight alone keeps the other measurements (zod 4 would fill metrics with {}).
    expect(still?.metrics).toEqual({waist_cm:82,hip_cm:95});
    const list=await inject("GET","/v1/nutrition/body-measurements?limit=100",cookieA);
    expect(list.statusCode).toBe(200);
    expect(bodyMeasurementListResponseSchema.parse(list.json()).items.find((m)=>m.id===id)).toMatchObject({weightKg:76,source:"manual"});
    const theirs=await inject("GET","/v1/nutrition/body-measurements?limit=100",cookieB);
    expect(bodyMeasurementListResponseSchema.parse(theirs.json()).items.some((m)=>m.id===id)).toBe(false);
    expect((await inject("DELETE",`/v1/nutrition/body-measurements/${id}`,cookieA)).statusCode).toBe(204);
  },30_000);

  // Card 5c2 — dishware portions: an item's amount can be "my dish, this full"
  // instead of grams; the SERVER computes grams (volume × fill × what a ml of the
  // food weighs, by its own cup: ROADMAP 7a-iv-a) at rung 'user_dishware'.
  it("a manual/preview item measured with saved dishware is server-priced at rung user_dishware",async()=>{
    const {app:a,call}=await freshApp("p26a-dish1@example.com");
    try{
      // dal: a cup of it weighs 240 g, 1 g a ml, as Appendix B's medium density is; 180 ml × 0.75 full × 1.0 = 135 g.
      const dish=await call("POST","/v1/nutrition/dishware",{label:"My dal katori",containerClass:"standard_katori",volumeMl:180});
      const dishwareId=dish.json<{dishware:{id:string}}>().dishware.id;
      const item={canonical:"dal_lentil_curry",dishwareId,fillLevel:0.75};
      // preview must equal what save writes (the standing trust rule).
      const preview=await call("POST","/v1/nutrition/meals/preview",{items:[item]});
      expect(preview.statusCode,preview.body).toBe(200);
      const pv=preview.json<{items:{gramsPoint:number;portionSource:string;kcalPoint:number}[]}>().items[0];
      expect(pv?.gramsPoint).toBe(135);
      expect(pv?.portionSource).toBe("user_dishware");
      expect(pv?.kcalPoint).toBe(Math.round(145*135/100)); // dal 145 kcal/100g
      const created=await call("POST","/v1/nutrition/meals",{mealName:"Dal",takenAt:new Date().toISOString(),items:[item]});
      expect(created.statusCode,created.body).toBe(201);
      const saved=created.json<{meal:{items:{gramsPoint:number;portionSource:string;kcalPoint:number}[]}}>().meal.items[0];
      expect(saved).toEqual(pv);
    }finally{await a.close();}
  },30_000);

  it("dishware arm: foreign dishwareId 400s (tenancy); a hybrid grams+dishware item is rejected",async()=>{
    const owner=await freshApp("p26a-dish2@example.com");
    const stranger=await freshApp("p26a-dish3@example.com");
    try{
      const dish=await owner.call("POST","/v1/nutrition/dishware",{label:"mine",containerClass:"standard_katori",volumeMl:200});
      const dishwareId=dish.json<{dishware:{id:string}}>().dishware.id;
      // the STRANGER cannot resolve the owner's dishware → 400, not someone else's grams.
      const foreign=await stranger.call("POST","/v1/nutrition/meals",{mealName:"x",takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",dishwareId,fillLevel:0.5}]});
      expect(foreign.statusCode).toBe(400);
      // a hybrid item ({canonical,grams,dishwareId}) matches NEITHER strict arm → 400.
      const hybrid=await owner.call("POST","/v1/nutrition/meals",{mealName:"x",takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",grams:100,dishwareId,fillLevel:0.5}]});
      expect(hybrid.statusCode).toBe(400);
      // fillLevel out of (0,1] → 400.
      const badFill=await owner.call("POST","/v1/nutrition/meals",{mealName:"x",takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",dishwareId,fillLevel:1.5}]});
      expect(badFill.statusCode).toBe(400);
    }finally{await owner.app.close();await stranger.app.close();}
  },30_000);

  it("dishware arm is bounds-symmetric with the grams arm: a round-to-0 and an >10000g result both 400 (T3 F1)",async()=>{
    const {app:a,call}=await freshApp("p26a-dish5@example.com");
    try{
      const refusal=async(canonical:string,dishwareId:string,fillLevel:number)=>{
        const res=await call("POST","/v1/nutrition/meals",{mealName:"z",takenAt:new Date().toISOString(),items:[{canonical,dishwareId,fillLevel}]});
        return [res.statusCode,res.json<{error:string}>().error];
      };
      // 1 ml dish × 0.25 fill of dal (a cup of it weighs 240 g, 1 g a ml) → rounds to 0 g → would breach mealItemSchema.positive.
      const tiny=await call("POST","/v1/nutrition/dishware",{label:"thimble",containerClass:"x",volumeMl:1});
      const tinyId=tiny.json<{dishware:{id:string}}>().dishware.id;
      expect(await refusal("dal_lentil_curry",tinyId,0.25)).toEqual([400,"portion_out_of_range"]);
      // 10000 ml × full of beef stew, whose cup weighs 255 g (255 / 240 g a ml) = 10625 g → over the grams arm's 10000 cap.
      const huge=await call("POST","/v1/nutrition/dishware",{label:"vat",containerClass:"x",volumeMl:10000});
      const hugeId=huge.json<{dishware:{id:string}}>().dishware.id;
      expect(await refusal("beef_stew",hugeId,1)).toEqual([400,"portion_out_of_range"]);
      // At the cap exactly it is a portion: dal, 1 g a ml, full.
      const created=await call("POST","/v1/nutrition/meals",{mealName:"z",takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",dishwareId:hugeId,fillLevel:1}]});
      expect(created.statusCode,created.body).toBe(201);
      expect(created.json<{meal:{items:{gramsPoint:number}[]}}>().meal.items[0]?.gramsPoint).toBe(10000);
    }finally{await a.close();}
  },30_000);

  it("PATCH re-measures a saved meal's item with dishware → grams recomputed, rung user_dishware (T3 F2)",async()=>{
    const {app:a,call}=await freshApp("p26a-dish6@example.com");
    try{
      const dish=await call("POST","/v1/nutrition/dishware",{label:"My katori",containerClass:"standard_katori",volumeMl:200});
      const dishwareId=dish.json<{dishware:{id:string}}>().dishware.id;
      // start with a grams-based manual meal, then PATCH the item to a dishware measure.
      const created=await call("POST","/v1/nutrition/meals",{mealName:"Dal",takenAt:new Date().toISOString(),items:[{canonical:"dal_lentil_curry",grams:150}]});
      const mealId=created.json<{meal:{id:string}}>().meal.id;
      const readAt=created.json<{meal:{itemsVersion:string}}>().meal.itemsVersion;
      const patched=await call("PATCH",`/v1/nutrition/meals/${mealId}`,{items:[{canonical:"dal_lentil_curry",dishwareId,fillLevel:0.5}],itemsVersion:readAt});
      expect(patched.statusCode,patched.body).toBe(200);
      const afterDish=patched.json<{meal:{itemsVersion:string}}>().meal.itemsVersion;
      const item=patched.json<{meal:{items:{gramsPoint:number;portionSource:string}[]}}>().meal.items[0];
      expect(item?.gramsPoint).toBe(Math.round(200*0.5*1.0)); // 100 g
      expect(item?.portionSource).toBe("user_dishware");
      // a foreign dishwareId on PATCH is denied too (tenancy holds on this path).
      const stranger=await freshApp("p26a-dish7@example.com");
      try{
        const s=await stranger.call("POST","/v1/nutrition/dishware",{label:"theirs",containerClass:"x",volumeMl:300});
        const sId=s.json<{dishware:{id:string}}>().dishware.id;
        const foreign=await call("PATCH",`/v1/nutrition/meals/${mealId}`,{items:[{canonical:"dal_lentil_curry",dishwareId:sId,fillLevel:0.5}],itemsVersion:afterDish});
        expect([foreign.statusCode,foreign.json<{error:string}>().error]).toEqual([400,"unknown_dishware"]);
      }finally{await stranger.app.close();}
    }finally{await a.close();}
  },30_000);

  it("photo confirm accepts a dishware-arm item on a drafted food (in-flow bowl measure)",async()=>{
    const {app:a,call}=await freshApp("p26a-dish4@example.com");
    try{
      const dish=await call("POST","/v1/nutrition/dishware",{label:"My katori",containerClass:"standard_katori",volumeMl:200});
      const dishwareId=dish.json<{dishware:{id:string}}>().dishware.id;
      const scan=await call("POST","/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg"});
      const draft=scan.json<{scanToken:string;items:{canonical:string}[]}>();
      // measure the drafted "dal" with the katori, keep the roti in grams.
      const items=draft.items.map((i)=>i.canonical==="dal_lentil_curry"
        ? {canonical:i.canonical,dishwareId,fillLevel:0.5}
        : {canonical:i.canonical,grams:80});
      const confirmed=await call("POST","/v1/nutrition/meals",{scanToken:draft.scanToken,takenAt:new Date().toISOString(),items});
      expect(confirmed.statusCode,confirmed.body).toBe(201);
      const dal=confirmed.json<{meal:{items:{canonical:string;gramsPoint:number;portionSource:string}[]}}>().meal.items.find((i)=>i.canonical==="dal_lentil_curry");
      expect(dal?.gramsPoint).toBe(Math.round(200*0.5*1.0)); // 100 g
      expect(dal?.portionSource).toBe("user_dishware");
    }finally{await a.close();}
  },30_000);

  // The macro rings (ROADMAP 4a-iii): the person's own PLAN — the number the
  // onboarding screens show, from the same stored answers — or the plan's own
  // list of the questions still open. Never a number built from a default.
  it("serves the plan's own numbers, names the questions still open, and never crosses users",async()=>{
    const t=await session("p26a-targets@example.com");
    expect((await inject("GET","/v1/nutrition/targets","")).statusCode).toBe(401);

    // A brand-new user: no number, and every core answer of the plan missing.
    const empty=await inject("GET","/v1/nutrition/targets",t.access);
    expect(empty.statusCode,empty.body).toBe(200);
    const noPick={source:"app",own:null,ownHeld:null}; // nobody has touched 7a-iv-e's switch
    expect(empty.json()).toEqual({targets:null,appTargets:null,missing:["goal","age","gender","heightCm","weightKg","dayActivity","trainingDays","sessionMinutes"],targetWrongSide:false,...noPick});

    // Someone who finished the OLD form: it never asked the weight choice or
    // "your day", so the rings name exactly those two, however complete the
    // rest is. The weight lives in the weigh-in history, so this read spans
    // both tables.
    expect((await inject("PUT","/v1/users/me/fitness-profile",t.access,(await setAge(sql,t.userId,30),{gender:"female",heightCm:165,exerciseFrequency:3,sessionDurationMin:45,fitnessGoals:["flexibility"]}))).statusCode).toBe(200);
    // The old form finished setup before today's questions existed. The route
    // refuses that finish now (4b-ii), so the row is stamped the way it left it.
    await sql`UPDATE user_fitness_profiles SET onboarding_completed = true WHERE user_id = ${t.userId}`;
    expect((await inject("PATCH","/v1/users/me",t.access,{weightKg:70})).statusCode).toBe(200);
    const old=await inject("GET","/v1/nutrition/targets",t.access);
    expect(old.json()).toEqual({targets:null,appTargets:null,missing:["goal","dayActivity"],targetWrongSide:false,...noPick});

    // Answered on the onboarding screens, the rings carry the plan: the golden
    // of users.onboarding.routes.test.ts, and field by field what that route says.
    for(const answers of [{weightGoal:"lose"},{targetWeightKg:65,pace:"steady"},{dayActivity:"sitting"}])
      expect((await inject("PATCH","/v1/users/me/onboarding",t.access,answers)).statusCode).toBe(200);
    type Plan={restingBurnKcal:number;dailyBurnKcal:number;targetKcal:number;proteinG:number;carbsG:number;fatG:number};
    const planOf=async(access:string)=>(await inject("GET","/v1/users/me/onboarding",access)).json<{plan:Plan}>().plan;
    const ringsOf=(p:Plan)=>({bmr:p.restingBurnKcal,tdee:p.dailyBurnKcal,kcal:p.targetKcal,proteinG:p.proteinG,carbsG:p.carbsG,fatG:p.fatG,noCalorieCut:false});
    const done=await inject("GET","/v1/nutrition/targets",t.access);
    const goldenRings={bmr:1420,tdee:1817,kcal:1267,proteinG:140,carbsG:98,fatG:35,noCalorieCut:false};
    expect(done.json()).toEqual({targets:goldenRings,appTargets:goldenRings,missing:[],targetWrongSide:false,...noPick});
    expect(done.json<{targets:unknown}>().targets).toEqual(ringsOf(await planOf(t.access)));

    // R7.2 (T3 finding): every arm is parsed through the SHARED contract, so
    // the route's shape and the client's types cannot drift apart silently.
    // .strict() means an extra key here would fail, not be quietly carried.
    for(const res of [done,old,empty])expect(nutritionTargetsResponseSchema.safeParse(res.json()).success).toBe(true);

    // Tenancy: this route takes no id, so the proof is that a second person gets
    // THEIR plan and neither leaks into the other. Their body is heavy (120 kg
    // at 175 cm), so their protein is counted on the BMI-30 weight, 91.88 kg.
    const u=await session("p26a-targets2@example.com");
    expect((await inject("PATCH","/v1/users/me/onboarding",u.access,await ageFirst(sql,u.userId,{weightGoal:"lose",age:35,gender:"male",heightCm:175,weightKg:120,targetWeightKg:90,pace:"steady",dayActivity:"sitting",trainingDays:3,sessionMinutes:45}))).statusCode).toBe(200);
    const theirs=await inject("GET","/v1/nutrition/targets",u.access);
    const theirRings={bmr:2124,tdee:2742,kcal:2192,proteinG:184,carbsG:227,fatG:61,noCalorieCut:false};
    expect(theirs.json()).toEqual({targets:theirRings,appTargets:theirRings,missing:[],targetWrongSide:false,...noPick});
    expect(theirs.json<{targets:unknown}>().targets).toEqual(ringsOf(await planOf(u.access)));
    expect((await inject("GET","/v1/nutrition/targets",t.access)).json<{targets:{kcal:number}}>().targets.kcal).toBe(1267);
  },30_000);

  // The switch over the rings (ROADMAP 7a-iv-e; RULINGS 2026-09-17): App's plan
  // · My own. The health rules are the SERVER's, on the way in AND on every read
  // after, because the answers under a stored number move.
  it("stores the person's own ring numbers, holds them to the health rules on every read, and never crosses users",async()=>{
    // An app of its own, with its own Redis: two more sign-ups on the shared one
    // pass the per-address limit this file already sits against (the eight test
    // plates hit it first, 2026-09-17).
    ringApp=await buildApp(loadConfig(env),{redis:createMemoryRedis(),nutrition:{visionProvider:fakeVision(),foodSearchProvider:noExternal}});
    const ring=ringApp;
    const call=(method:"GET"|"POST"|"PUT"|"PATCH",path:string,access:string,body?:unknown)=>ring.inject({method,url:path,cookies:access===""?{}:{accessToken:access},headers:body===undefined?{}:{"content-type":"application/json"},...(body===undefined?{}:{payload:JSON.stringify(body)})});
    const person=async(email:string)=>{const reg=await call("POST","/v1/auth/register","",{email,password:PASSWORD,displayName:"P26a Own"});if(reg.statusCode!==201)throw new Error(reg.body);const login=await call("POST","/v1/auth/login","",{email,password:PASSWORD});await allowAiPhotosByEmail(sql,email);return{userId:reg.json<{userId:string}>().userId,access:login.cookies.find((c)=>c.name==="accessToken")?.value??""};};
    const t=await person("p26a-own@example.com");
    // One's own numbers are KWAZO Pro's (21e-iii).
    await givePro(sql,t.userId);
    const own={source:"own",kcal:1500,proteinG:150,carbsG:120,fatG:45};
    const get=(access:string)=>call("GET","/v1/nutrition/targets",access);
    const put=(access:string,body:unknown)=>call("PUT","/v1/nutrition/targets",access,body);
    expect((await put("",{source:"app"})).statusCode).toBe(401);

    // Before the questions are answered there is no plan to check a number
    // against, so nothing is stored and the refusal says which way out.
    const early=await put(t.access,own);
    expect(early.statusCode,early.body).toBe(400);
    expect(early.json<{error:string}>().error).toBe("own_targets_plan_incomplete");
    expect((await sql<{n:string}[]>`SELECT count(*) AS n FROM user_nutrition_targets WHERE user_id=${t.userId}`)[0]?.n).toBe("0");

    // The golden person of the plan tests: burn 1817, the plan's own 1267.
    expect((await call("PATCH","/v1/users/me/onboarding",t.access,await ageFirst(sql,t.userId,{weightGoal:"lose",age:30,gender:"female",heightCm:165,weightKg:70,targetWeightKg:65,pace:"steady",dayActivity:"sitting",trainingDays:3,sessionMinutes:45}))).statusCode).toBe(200);
    const plan={bmr:1420,tdee:1817,kcal:1267,proteinG:140,carbsG:98,fatG:35,noCalorieCut:false};
    expect((await get(t.access)).json()).toEqual({targets:plan,missing:[],targetWrongSide:false,source:"app",appTargets:plan,own:null,ownHeld:null});

    // "My own": the rings take the four typed numbers, the burn figures stay the
    // plan's, and the app's own numbers are still there to switch back to.
    const saved=await put(t.access,own);
    expect(saved.statusCode,saved.body).toBe(200);
    const mine={bmr:1420,tdee:1817,kcal:1500,proteinG:150,carbsG:120,fatG:45,noCalorieCut:false};
    const asOwn={targets:mine,missing:[],targetWrongSide:false,source:"own",appTargets:plan,own:{kcal:1500,proteinG:150,carbsG:120,fatG:45},ownHeld:null};
    expect(saved.json()).toEqual(asOwn);
    // The reply and the next read are the same answer — the screen never has to
    // fetch again to learn what was stored.
    expect((await get(t.access)).json()).toEqual(asOwn);

    // The floor is the server's: a number under it is refused, by name, and the
    // stored set is untouched.
    const low=await put(t.access,{...own,kcal:1199});
    expect(low.statusCode,low.body).toBe(400);
    const lowSaid=low.json<{error:string;message:string}>();
    expect(lowSaid.error).toBe("own_targets_below_floor");
    // …written as the screen beside it writes a four-digit figure.
    expect(lowSaid.message,"the number that would be a yes is in the words").toContain("1,200 kcal");
    expect((await get(t.access)).json()).toEqual(asOwn);

    // Back to the app's plan: the typed numbers are KEPT, not cleared
    // (RULINGS 2026-09-17), and nothing is held.
    expect((await put(t.access,{source:"app"})).json()).toEqual({...asOwn,targets:plan,source:"app"});
    // …and picking "My own" again needs no retyping.
    expect((await put(t.access,own)).json()).toEqual(asOwn);

    // THE CASE THE SAVE COULD NOT CATCH: a health yes arrives after the number
    // was stored, and 1500 is now below what keeps the weight. The numbers are
    // neither rewritten nor dropped — the app's plan shows, and the reason is
    // named with the figure that would let them back in.
    expect((await call("PUT","/v1/users/me/health-screening",t.access,{hasCondition:true,checkFirst:"cleared"})).statusCode).toBe(200);
    const held=await get(t.access);
    expect(held.json()).toEqual({
      targets:{bmr:1420,tdee:1817,kcal:1817,proteinG:140,carbsG:201,fatG:50,noCalorieCut:true},
      missing:[],targetWrongSide:false,source:"app",
      appTargets:{bmr:1420,tdee:1817,kcal:1817,proteinG:140,carbsG:201,fatG:50,noCalorieCut:true},
      own:{kcal:1500,proteinG:150,carbsG:120,fatG:45},
      ownHeld:{code:"no_cut_below_maintenance",maintenanceKcal:1817,reasons:["health_answer"]},
    });
    // Parked behind "App's plan", the same set is STILL held: the screen must
    // not offer as one tap a set the server would refuse. The row really is
    // parked (source 'app'), so this is the parked path and not the picked one.
    expect((await put(t.access,{source:"app"})).json()).toEqual(held.json());
    expect((await sql<{source:string}[]>`SELECT source FROM user_nutrition_targets WHERE user_id=${t.userId}`)[0]?.source).toBe("app");
    expect((await get(t.access)).json()).toEqual(held.json());
    // The same rule refuses it on the way in now, with the same figure.
    const refused=await put(t.access,own);
    expect(refused.statusCode).toBe(400);
    const refusedSaid=refused.json<{error:string;message:string}>();
    expect(refusedSaid.error).toBe("own_targets_below_maintenance");
    expect(refusedSaid.message).toContain("1,817 kcal");
    // A number at what keeps the weight is taken, and the plan's "no cut" fact
    // is still told truly under the person's own numbers.
    const atBurn=await put(t.access,{...own,kcal:1817});
    expect(atBurn.statusCode,atBurn.body).toBe(200);
    expect(atBurn.json()).toMatchObject({source:"own",targets:{kcal:1817,noCalorieCut:true}});

    // The contract at the door: "own" without its numbers, a number that is not
    // one, a source the app has no set behind, and an extra key.
    for(const body of [{source:"own"},{source:"own",kcal:2000,proteinG:150,carbsG:120},{source:"own",kcal:1817.5,proteinG:150,carbsG:120,fatG:45},{source:"gym"},{source:"app",kcal:2000},{source:"own",kcal:20001,proteinG:150,carbsG:120,fatG:45},{source:"own",kcal:2000,proteinG:-1,carbsG:120,fatG:45}])
      expect((await put(t.access,body)).statusCode,JSON.stringify(body)).toBe(400);
    // …and none of that moved what is stored.
    expect((await get(t.access)).json<{own:unknown}>().own).toEqual({kcal:1817,proteinG:150,carbsG:120,fatG:45});

    // THE RULE IS NOT THE PLAN'S FLAG. A 17-year-old who picked "keep my
    // weight" has no cut to refuse, so the plan raises no `no_deficit` flag at
    // all — and may still not type one. Read off the flag this passes; read off
    // the reasons, as the server does, it is refused at the same figure.
    const teen=await person("p26a-own3@example.com");
    await givePro(sql,teen.userId);
    expect((await call("PATCH","/v1/users/me/onboarding",teen.access,await ageFirst(sql,teen.userId,{weightGoal:"maintain",age:40,gender:"female",heightCm:165,weightKg:60,dayActivity:"sitting",trainingDays:3,sessionMinutes:45}))).statusCode).toBe(200);
    // A 17-year-old's date of birth (14e-i).
    await setAge(sql, teen.userId, 17);
    const teenRings=(await get(teen.access)).json<{targets:{tdee:number;kcal:number;noCalorieCut:boolean}}>().targets;
    expect(teenRings.kcal,"eating what they burn").toBe(teenRings.tdee);
    expect(teenRings.noCalorieCut,"no cut was asked for, so none was held back").toBe(false);
    const teenCut=await put(teen.access,{source:"own",kcal:teenRings.tdee-1,proteinG:120,carbsG:150,fatG:50});
    expect(teenCut.statusCode,teenCut.body).toBe(400);
    const teenSaid=teenCut.json<{error:string;message:string}>();
    expect(teenSaid.error).toBe("own_targets_below_maintenance");
    expect(teenSaid.message).toContain(`${teenRings.tdee.toLocaleString("en-US")} kcal`);
    expect((await put(teen.access,{source:"own",kcal:teenRings.tdee,proteinG:120,carbsG:150,fatG:50})).statusCode).toBe(200);

    // Tenancy: this route takes no id either, so the proof is that a second
    // person's numbers are their own and neither set reaches the other. Their
    // body is heavy (120 kg at 175 cm), the plan tests' second golden.
    const u=await person("p26a-own2@example.com");
    await givePro(sql,u.userId);
    expect((await call("PATCH","/v1/users/me/onboarding",u.access,await ageFirst(sql,u.userId,{weightGoal:"lose",age:35,gender:"male",heightCm:175,weightKg:120,targetWeightKg:90,pace:"steady",dayActivity:"sitting",trainingDays:3,sessionMinutes:45}))).statusCode).toBe(200);
    expect((await get(u.access)).json()).toMatchObject({source:"app",own:null,ownHeld:null,targets:{kcal:2192}});
    expect((await put(u.access,{source:"own",kcal:2400,proteinG:190,carbsG:230,fatG:70})).json()).toMatchObject({source:"own",targets:{kcal:2400,bmr:2124,tdee:2742}});
    expect((await get(t.access)).json<{own:{kcal:number}}>().own.kcal).toBe(1817);
    expect((await get(u.access)).json<{own:{kcal:number}}>().own.kcal).toBe(2400);
    // One row each, and each keyed to its owner.
    const rows=await sql<{user_id:string;kcal:number}[]>`SELECT user_id, kcal FROM user_nutrition_targets WHERE user_id IN (${t.userId},${u.userId}) ORDER BY kcal`;
    expect(rows).toEqual([{user_id:t.userId,kcal:1817},{user_id:u.userId,kcal:2400}]);

    // R7.2: every arm parsed through the SHARED contract, so the route's shape
    // and the client's types cannot drift apart silently.
    for(const res of [saved,held,atBurn])expect(nutritionTargetsResponseSchema.safeParse(res.json()).success,res.body).toBe(true);
  },60_000);

  // ── What a failed scan costs the person, and what they are told ─────────────
  /** A scanner that plays its steps in order: evidence, or a failure it throws. It counts the calls it is sent. */
  const scripted=(...steps:(VisionEvidence|Error)[]):VisionProvider&{calls:number}=>({calls:0,analyze(){this.calls++;const step=steps.shift()??goodEvidence;return step instanceof Error?Promise.reject(step):Promise.resolve({evidence:step,tokensIn:100,tokensOut:200} satisfies VisionResult);}});
  /** An app of its own on this database, signed in as a new person. `fetchForScanner`
   *  is the global fetch while the app is built, which is when the real scanner takes it. */
  async function scanApp(email:string,options:{env?:Record<string,string>;vision?:VisionProvider;foods?:FoodSearchProvider;fetchForScanner?:typeof fetch;clock?:()=>number}={}){
    const scanRedis=createMemoryRedis(options.clock);
    if(options.fetchForScanner!==undefined)vi.stubGlobal("fetch",options.fetchForScanner);
    let built:App;
    try{built=await buildApp(loadConfig({...env,...options.env}),{redis:scanRedis,nutrition:{...(options.vision===undefined?{}:{visionProvider:options.vision}),foodSearchProvider:options.foods??noExternal}});}
    finally{vi.unstubAllGlobals();}
    const post=(url:string,body:unknown,access?:string)=>built.inject({method:"POST",url,headers:{"content-type":"application/json"},...(access===undefined?{}:{cookies:{accessToken:access}}),payload:JSON.stringify(body)});
    /** A new person signed in on this app, sharing its scanner and its Redis. */
    const person=async(personEmail:string)=>{
      const reg=await post("/v1/auth/register",{email:personEmail,password:PASSWORD,displayName:"P26a Scan"});
      if(reg.statusCode!==201)throw new Error(reg.body);
      const userId=reg.json<{userId:string}>().userId;
      const access=(await post("/v1/auth/login",{email:personEmail,password:PASSWORD})).cookies.find((c)=>c.name==="accessToken")?.value??"";
      await allowAiPhotosByEmail(sql, personEmail);
      return{
        userId,
        scan:(retakeToken?:string)=>post("/v1/nutrition/analyze-photo",{imageBase64:jpeg,mimeType:"image/jpeg",...(retakeToken===undefined?{}:{retakeToken})},access),
        scansUsed:()=>scanRedis.get(quotaKey("meal_scan",userId,"month",new Date())),
        useScans:async(n:number)=>{for(let i=0;i<n;i++)await scanRedis.incrWithTtl(quotaKey("meal_scan",userId,"month",new Date()),3600);},
        costRows:async()=>(await sql<{provider:string;units:string|number;cost_micro:string|number}[]>`SELECT provider, units, cost_micro FROM api_cost_events WHERE user_id=${userId} AND feature='meal_scan' ORDER BY at`).map((r)=>({provider:r.provider,units:Number(r.units),costMicro:String(r.cost_micro)})),
      };
    };
    return{app:built,person,...(await person(email))};
  }
  type Failed={error:string;message:string;retakeToken?:string;requestId:string};
  type Scanned=Awaited<ReturnType<Awaited<ReturnType<typeof scanApp>>["scan"]>>;
  const loggedFailures=(calls:unknown[][])=>calls.map((c)=>c[0]).filter((o)=>typeof o==="object"&&o!==null&&"event" in o&&o.event==="nutrition.scan_failed");
  /** The free retry a failed scan came back with; a test that expects one fails here without it. */
  const freeRetryOf=(res:Scanned):string=>{const t=res.json<Failed>().retakeToken;if(t===undefined)throw new Error(`no free retry: ${res.body}`);return t;};
  const BUSY="Meal scanning is busy right now. Please try again in a minute.";
  const UNAVAILABLE={error:"nutrition_unavailable",message:"Meal scanning is temporarily unavailable."};
  /** A person's scans paused after three failures: said as a pause, never as the scanner switched off. */
  const PAUSED={error:"scanner_paused",message:"Meal scanning is paused for a few minutes.",retryAfterSeconds:SCANNER_PAUSE_SECONDS};
  /** A failed scan's body without its request id, which is checked to be there. */
  const bodyOf=(res:Scanned)=>{const{requestId,...body}=res.json<Failed>();expect(typeof requestId).toBe("string");return body;};
  const providerReply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});

  it("a scanner outage is never blamed on the photo and costs no scan: busy twice, then unavailable, then paused and not called for five minutes; per person; nothing ledgered; a log line each",async()=>{
    let now=Date.now();
    const scanner=scripted(
      new VisionProviderError("vision HTTP 429","unavailable"),
      new VisionProviderError("vision network failure","unavailable"),
      new VisionProviderError("vision malformed completion","unavailable"),
      new VisionProviderError("vision HTTP 503","unavailable"),
      goodEvidence,
    );
    const s=await scanApp("p26a-outage@example.com",{clock:()=>now,vision:scanner});
    try{
      const logged=vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      const first=await s.scan();
      const second=await s.scan();
      const third=await s.scan();
      expect([first,second,third].map((r)=>r.statusCode)).toEqual([503,503,503]);
      // A counted scan's failure hands out no free retry: the scan itself is given back.
      expect(bodyOf(first)).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(bodyOf(second)).toEqual({error:"scanner_unavailable",message:BUSY});
      // The third failure pauses this person's scans, so it no longer says "in a minute".
      expect(bodyOf(third)).toEqual(UNAVAILABLE);
      expect(await s.scansUsed()).toBe("0");
      // Each scan given back is taken off the admin page's count too (14a-ii).
      expect((await sql<{n:number}[]>`SELECT count(*)::int AS n FROM metered_uses WHERE user_id=${s.userId} AND feature='meal_scan'`)[0]?.n).toBe(0);
      expect(scanner.calls).toBe(3);
      // Paused: refused before it takes anything, said as a pause, and the scanner is not called.
      expect(bodyOf(await s.scan())).toEqual(PAUSED);
      expect([scanner.calls,await s.scansUsed()]).toEqual([3,"0"]);
      // The pause is this person's: someone else meeting the same outage reaches the scanner, and is told it is busy.
      const other=await s.person("p26a-outage-other@example.com");
      const theirs=await other.scan();
      expect(bodyOf(theirs)).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(scanner.calls).toBe(4);
      // A moment before five minutes from the first failure, still paused; at five minutes, the scan goes through and is counted.
      now+=5*60_000-1;
      expect(bodyOf(await s.scan())).toEqual(PAUSED);
      expect(scanner.calls).toBe(4);
      now+=1;
      const good=await s.scan();
      expect(good.statusCode,good.body).toBe(200);
      expect([scanner.calls,await s.scansUsed()]).toEqual([5,"1"]);
      expect((await sql<{n:number}[]>`SELECT count(*)::int AS n FROM metered_uses WHERE user_id=${s.userId} AND feature='meal_scan'`)[0]?.n).toBe(1);
      const line=(res:Scanned,reason:string,userId=s.userId)=>({event:"nutrition.scan_failed",userId,model:"gpt-6-luna",kind:"unavailable",reason,requestId:res.json<Failed>().requestId});
      expect(loggedFailures(logged.mock.calls)).toEqual([line(first,"vision HTTP 429"),line(second,"vision network failure"),line(third,"vision malformed completion"),line(theirs,"vision HTTP 503",other.userId)]);
      // An outage brings back no usage, so the one row is the good scan's.
      expect((await s.costRows()).map((r)=>r.units)).toEqual([300]);
    }finally{await s.app.close();}
  },30_000);

  it("a scan that rode a free retry gets a new one back from any scanner failure, and one held through the pause still works after it",async()=>{
    let now=Date.now();
    const scanner=scripted({...goodEvidence,photo_quality:"poor"},new VisionProviderError("vision HTTP 429","unavailable"),new VisionProviderError("vision HTTP 403","refused"),new TypeError("a fault"),goodEvidence);
    const s=await scanApp("p26a-retry-back@example.com",{clock:()=>now,vision:scanner});
    try{
      vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      // The photo's own failure is counted, with its one free retake (§3.5).
      const poor=await s.scan();
      expect(poor.statusCode,poor.body).toBe(422);
      expect(await s.scansUsed()).toBe("1");
      const busy=await s.scan(freeRetryOf(poor));
      expect(bodyOf(busy)).toEqual({error:"scanner_unavailable",message:BUSY,retakeToken:freeRetryOf(busy)});
      // The free retry it rode is spent; the one it got back is new.
      expect(freeRetryOf(busy)).not.toBe(freeRetryOf(poor));
      expect((await s.scan(freeRetryOf(poor))).json<Failed>()).toMatchObject({error:"invalid_retake"});
      now+=60_000;
      const refused=await s.scan(freeRetryOf(busy));
      expect(bodyOf(refused)).toEqual({...UNAVAILABLE,retakeToken:freeRetryOf(refused)});
      const fault=await s.scan(freeRetryOf(refused));
      expect(bodyOf(fault)).toEqual({...UNAVAILABLE,retakeToken:freeRetryOf(fault)});
      // Three failures: paused. The free retry held is not spent by the refusal, and no scan is counted.
      // A refusal and a fault were among them, so the pause promises no time (round one, H2).
      const held=freeRetryOf(fault);
      expect(bodyOf(await s.scan(held))).toEqual(UNAVAILABLE);
      expect([scanner.calls,await s.scansUsed()]).toEqual([4,"1"]);
      // Five minutes after the first failure the pause is over, and the free retry held still works.
      now+=5*60_000-60_000;
      const good=await s.scan(held);
      expect(good.statusCode,good.body).toBe(200);
      expect(await s.scansUsed()).toBe("1");
      // The poor photo's scan stays counted, on the admin page as in the limit; the free retries add none.
      expect((await sql<{n:number}[]>`SELECT count(*)::int AS n FROM metered_uses WHERE user_id=${s.userId} AND feature='meal_scan'`)[0]?.n).toBe(1);
      // A free retry outlives the pause, so one given back as the pause begins is never lost to it.
      expect(SCANNER_PAUSE_SECONDS).toBeLessThan(RETAKE_TTL_SECONDS);
    }finally{await s.app.close();}
  },30_000);

  it("a try refused over the limit takes no scan, so the last scan given back after an outage can still be used",async()=>{
    // A free person has 3 scans a month, 2 of them used here. It waits at the scanner while they try again, then fails.
    const hung={fail:(err:Error):void=>{throw err;}};
    let reached=():void=>undefined;
    const atScanner=new Promise<void>((resolve)=>{reached=resolve;});
    const answers:(()=>Promise<VisionResult>)[]=[
      ()=>new Promise<VisionResult>((_resolve,reject)=>{hung.fail=reject;reached();}),
      ()=>Promise.resolve({evidence:goodEvidence,tokensIn:100,tokensOut:200}),
    ];
    const scanner:VisionProvider={analyze:()=>answers.shift()?.()??Promise.reject(new Error("no answer left"))};
    const s=await scanApp("p26a-over-limit@example.com",{vision:scanner});
    try{
      vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      await s.useScans(2);
      const last=s.scan();
      await atScanner;
      const refused=await s.scan();
      expect(refused.statusCode,refused.body).toBe(429);
      expect(await s.scansUsed()).toBe("3");
      hung.fail(new VisionProviderError("vision network failure","unavailable"));
      expect(bodyOf(await last)).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(await s.scansUsed()).toBe("2");
      const again=await s.scan();
      expect(again.statusCode,again.body).toBe(200);
      expect([answers.length,await s.scansUsed()]).toEqual([0,"3"]);
      // Three a month: the next try is refused.
      const over=await s.scan();
      expect(over.statusCode,over.body).toBe(429);
    }finally{await s.app.close();}
  },30_000);

  it("a photo OpenAI refuses costs no scan: unavailable with nothing to retry, and after three refusals in five minutes OpenAI is not called again, still said as unavailable, never paused",async()=>{
    // A file that starts with JPEG bytes and is no picture, which OpenAI answers 400.
    let calls=0;
    const refuses:typeof fetch=()=>{calls++;return Promise.resolve(providerReply(400,{error:{message:"You uploaded an unsupported image.",type:"invalid_request_error",param:null,code:"invalid_image_format"}}));};
    const s=await scanApp("p26a-refused@example.com",{env:{OPENAI_API_KEY:"p26a-openai-test-key"},fetchForScanner:refuses}); // gitleaks:allow
    try{
      const logged=vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      const tries:Scanned[]=[];
      for(let i=0;i<5;i++)tries.push(await s.scan());
      expect(tries.map((r)=>r.statusCode)).toEqual([503,503,503,503,503]);
      for(const res of tries)expect(bodyOf(res)).toEqual(UNAVAILABLE);
      expect([calls,await s.scansUsed()]).toEqual([3,"0"]);
      expect(loggedFailures(logged.mock.calls)).toEqual(tries.slice(0,3).map((res)=>({event:"nutrition.scan_failed",userId:s.userId,model:"gpt-6-luna",kind:"refused",reason:"vision HTTP 400",requestId:res.json<Failed>().requestId})));
      expect(await s.costRows()).toEqual([]);
    }finally{await s.app.close();}
  },30_000);

  it("through the real scanner, OpenAI's 429 and a reply that is not OpenAI's are busy and cost no scan, and neither is ledgered",async()=>{
    const answers=[
      providerReply(429,{error:{message:"Rate limit reached",type:"requests",code:"rate_limit_exceeded"}}),
      providerReply(200,{choices:"not OpenAI's"}),
      providerReply(200,{choices:[{message:{content:JSON.stringify(wire(goodEvidence)),refusal:null},finish_reason:"stop"}],usage:{prompt_tokens:400,completion_tokens:100}}),
    ];
    const openai:typeof fetch=()=>{const next=answers.shift();return next===undefined?Promise.reject(new Error("no answer left")):Promise.resolve(next);};
    const s=await scanApp("p26a-openai-busy@example.com",{env:{OPENAI_API_KEY:"p26a-openai-test-key"},fetchForScanner:openai}); // gitleaks:allow
    try{
      vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(await s.scansUsed()).toBe("0");
      const good=await s.scan();
      expect(good.statusCode,good.body).toBe(200);
      expect(answers).toEqual([]);
      expect(await s.scansUsed()).toBe("1");
      // 400 in at $0.10 and 100 out at $0.50 per 1M: 40 + 50 micro-USD.
      expect(await s.costRows()).toEqual([{provider:"openai:gpt-6-luna",units:500,costMicro:"90"}]);
    }finally{await s.app.close();}
  },30_000);

  it("a fault in the scanner is never called busy: temporarily unavailable, costing no scan, logged with its error and sent to Sentry with the request id; a refusal is sent by its reason alone (33d)",async()=>{
    const fault=new TypeError("Cannot read properties of undefined (reading 'parts')");
    const s=await scanApp("p26a-fault@example.com",{env:{SENTRY_DSN:"https://public@sentry.example.com/1"},vision:scripted(fault,new VisionProviderError("vision HTTP 403","refused"))});
    try{
      sentry.captureException.mockClear();
      const logged=vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      const res=await s.scan();
      expect(res.statusCode,res.body).toBe(503);
      expect(bodyOf(res)).toEqual(UNAVAILABLE);
      const body=res.json<Failed>();
      expect(sentry.captureException.mock.calls).toEqual([[fault,{extra:{requestId:body.requestId}}]]);
      const refused=await s.scan();
      expect(bodyOf(refused)).toEqual(UNAVAILABLE);
      expect(sentry.captureException.mock.calls.slice(1)).toEqual([[new Error("meal scanner refused: vision HTTP 403"),{extra:{requestId:refused.json<Failed>().requestId}}]]);
      expect(await s.scansUsed()).toBe("0");
      expect(loggedFailures(logged.mock.calls)).toEqual([
        {event:"nutrition.scan_failed",userId:s.userId,model:"gpt-6-luna",kind:"fault",reason:"TypeError",requestId:body.requestId,err:fault},
        {event:"nutrition.scan_failed",userId:s.userId,model:"gpt-6-luna",kind:"refused",reason:"vision HTTP 403",requestId:refused.json<Failed>().requestId},
      ]);
      expect(await s.costRows()).toEqual([]);
    }finally{await s.app.close();}
  },30_000);

  // 33d's worst thing: a member told "try again later" for days by a scanner that will never come back, and Kd never told.
  it("the worst thing (33d): OpenAI refusing the key or the model is sent to Sentry once a scan, with the reason only, never the key, and costs no scan",async()=>{
    for(const [status,code] of [[401,"invalid_api_key"],[404,"model_not_found"]] as const){
      let calls=0;
      const openai:typeof fetch=()=>{calls++;return Promise.resolve(providerReply(status,{error:{message:"Incorrect API key provided: p26a-ope***-key.",type:"invalid_request_error",param:null,code}}));};
      const s=await scanApp(`p26a-key-${String(status)}@example.com`,{env:{OPENAI_API_KEY:"p26a-openai-test-key",SENTRY_DSN:"https://public@sentry.example.com/1"},fetchForScanner:openai}); // gitleaks:allow
      try{
        sentry.captureException.mockClear();
        vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
        const res=await s.scan();
        expect(res.statusCode,res.body).toBe(503);
        expect(bodyOf(res)).toEqual(UNAVAILABLE);
        expect(sentry.captureException.mock.calls).toEqual([[new Error(`meal scanner refused: vision HTTP ${String(status)}`),{extra:{requestId:res.json<Failed>().requestId}}]]);
        expect(JSON.stringify(sentry.captureException.mock.calls)).not.toContain("p26a-openai-test-key");
        expect([calls,await s.scansUsed()]).toEqual([1,"0"]);
      }finally{await s.app.close();}
    }
  },30_000);

  it("the worst thing (33d, round one H2 and L4): a dead key never promises a time, however long it stays dead, and reaches Sentry once an hour",async()=>{
    let now=Date.now();
    let calls=0;
    const openai:typeof fetch=()=>{calls++;return Promise.resolve(providerReply(401,{error:{message:"Incorrect API key provided.",type:"invalid_request_error",param:null,code:"invalid_api_key"}}));};
    const s=await scanApp("p26a-dead-key@example.com",{clock:()=>now,env:{OPENAI_API_KEY:"p26a-openai-test-key",SENTRY_DSN:"https://public@sentry.example.com/1"},fetchForScanner:openai}); // gitleaks:allow
    try{
      sentry.captureException.mockClear();
      vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      const other=await s.person("p26a-dead-key-other@example.com");
      // Two pauses in a row, and somebody else meeting the same key: never "paused", never a time.
      for(let round=0;round<2;round++){
        for(let i=0;i<5;i++)expect(bodyOf(await s.scan())).toEqual(UNAVAILABLE);
        now+=SCANNER_PAUSE_SECONDS*1000;
      }
      for(let i=0;i<4;i++)expect(bodyOf(await other.scan())).toEqual(UNAVAILABLE);
      // Three tries reached OpenAI in each of the person's pauses, and three of the other's.
      expect(calls).toBe(9);
      // One report in the hour, from the first refusal; past the hour, the next refusal is reported again.
      expect(sentry.captureException.mock.calls.map((c)=>String(c[0]))).toEqual(["Error: meal scanner refused: vision HTTP 401"]);
      now+=REFUSAL_REPORT_SECONDS*1000;
      expect(bodyOf(await s.scan())).toEqual(UNAVAILABLE);
      expect(sentry.captureException).toHaveBeenCalledTimes(2);
    }finally{await s.app.close();}
  },30_000);

  it("an outage is not sent to Sentry: OpenAI's 429 and 500 are busy and logged only",async()=>{
    const answers=[providerReply(429,{error:{message:"Rate limit reached",type:"requests",code:"rate_limit_exceeded"}}),providerReply(500,{error:{message:"The server had an error",type:"server_error"}})];
    const openai:typeof fetch=()=>{const next=answers.shift();return next===undefined?Promise.reject(new Error("no answer left")):Promise.resolve(next);};
    const s=await scanApp("p26a-outage-quiet@example.com",{env:{OPENAI_API_KEY:"p26a-openai-test-key",SENTRY_DSN:"https://public@sentry.example.com/1"},fetchForScanner:openai}); // gitleaks:allow
    try{
      sentry.captureException.mockClear();
      vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(answers).toEqual([]);
      expect(sentry.captureException).not.toHaveBeenCalled();
    }finally{await s.app.close();}
  },30_000);

  it("a scan that answers clears the count: two failures, a good scan, two more, and the person is not paused",async()=>{
    const busy=()=>new VisionProviderError("vision HTTP 429","unavailable");
    const scanner=scripted(busy(),busy(),goodEvidence,busy(),busy(),goodEvidence);
    const s=await scanApp("p26a-cleared@example.com",{vision:scanner});
    try{
      vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      const good=await s.scan();
      expect(good.statusCode,good.body).toBe(200);
      // Counted afresh: these are the first and second failures, so each is busy, never the third's "unavailable".
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      expect(bodyOf(await s.scan())).toEqual({error:"scanner_unavailable",message:BUSY});
      const again=await s.scan();
      expect(again.statusCode,again.body).toBe(200);
      expect(scanner.calls).toBe(6);
    }finally{await s.app.close();}
  },30_000);

  it("a fault after the model answered costs no scan either: unavailable, sent to Sentry with the request id, and the model's spend ledgered",async()=>{
    const searchDown=new Error("food search down");
    const unlisted=seen({name:"Qwzx vlorp",canonical_hint:"qwzx vlorp"});
    const s=await scanApp("p26a-late-fault@example.com",{env:{SENTRY_DSN:"https://public@sentry.example.com/1"},vision:scripted({...goodEvidence,items:[unlisted]}),foods:{search:()=>Promise.reject(searchDown)}});
    try{
      sentry.captureException.mockClear();
      vi.spyOn(s.app.log,"error").mockImplementation(()=>undefined);
      const res=await s.scan();
      expect(res.statusCode,res.body).toBe(503);
      expect(bodyOf(res)).toEqual(UNAVAILABLE);
      expect(sentry.captureException.mock.calls).toEqual([[searchDown,{extra:{requestId:res.json<Failed>().requestId}}]]);
      expect(await s.scansUsed()).toBe("0");
      expect((await s.costRows()).map((r)=>r.units)).toEqual([300]);
    }finally{await s.app.close();}
  },30_000);

  it("a food left out of the total is never named by a word that says there is none; an item named so reads as its hint",async()=>{
    const unlisted=(name:string,canonical_hint:string)=>seen({name,canonical_hint});
    const s=await scanApp("p26a-no-name@example.com",{vision:scripted({...goodEvidence,unknown_items:["none"," N/A ","NULL","Unknown","","Mystery sauce"],items:[unlisted("N/A","qwzx vlorp"),unlisted("none","unknown"),...goodEvidence.items]})});
    try{
      const res=await s.scan();
      expect(res.statusCode,res.body).toBe(200);
      expect(res.json<{unknownItems:string[]}>().unknownItems).toEqual(["Mystery sauce","qwzx vlorp"]);
    }finally{await s.app.close();}
  },30_000);

  it("a reply the model sent that cannot be used keeps the photo's wording and ONE free retake, ledgers its spend, and logs a warning",async()=>{
    const unusable=()=>new VisionProviderError("vision malformed evidence shape","unreadable",{tokensIn:10,tokensOut:20});
    const s=await scanApp("p26a-unusable@example.com",{vision:scripted(unusable(),unusable())});
    try{
      const warned=vi.spyOn(s.app.log,"warn").mockImplementation(()=>undefined);
      const photo="We could not read that photo. Please retake it with the full plate in frame.";
      const first=await s.scan();
      expect(first.statusCode,first.body).toBe(422);
      expect(first.json<Failed>()).toMatchObject({error:"retake_required",message:photo});expect(typeof first.json<Failed>().retakeToken).toBe("string");
      const second=await s.scan(first.json<Failed>().retakeToken);
      expect(second.statusCode,second.body).toBe(422);
      expect(second.json<Failed>()).toMatchObject({error:"retake_required",message:photo});
      expect(second.json<Failed>()).not.toHaveProperty("retakeToken");
      expect(await s.scansUsed()).toBe("1");
      const warning=(res:Scanned)=>({event:"nutrition.scan_failed",userId:s.userId,model:"gpt-6-luna",kind:"unreadable",reason:"vision malformed evidence shape",requestId:res.json<Failed>().requestId});
      expect(loggedFailures(warned.mock.calls)).toEqual([warning(first),warning(second)]);
      expect((await s.costRows()).map((r)=>r.units)).toEqual([30,30]);
    }finally{await s.app.close();}
  },30_000);

  it("a reply that identifies no food is a poor photo: a free retake, never a charged draft with nothing on it",async()=>{
    const s=await scanApp("p26a-nofood@example.com",{vision:scripted(
      {meal_name:null,items:[],unknown_items:[],photo_quality:"good"},
      {meal_name:"Plate",items:[],unknown_items:["something green"],photo_quality:"good"},
    )});
    try{
      const first=await s.scan();
      expect(first.statusCode,first.body).toBe(422);
      expect(first.json<Failed>()).toMatchObject({error:"retake_required",message:"Please retake the photo in better light with the full plate visible."});expect(typeof first.json<Failed>().retakeToken).toBe("string");
      const second=await s.scan(first.json<Failed>().retakeToken);
      expect(second.statusCode,second.body).toBe(422);
      expect(second.json<Failed>()).not.toHaveProperty("retakeToken");
      expect(await s.scansUsed()).toBe("1");
    }finally{await s.app.close();}
  },30_000);

  it("a good photo the model did not name is the meal \"Meal\"",async()=>{
    const s=await scanApp("p26a-unnamed@example.com",{vision:scripted({...goodEvidence,meal_name:null})});
    try{
      const res=await s.scan();
      expect(res.statusCode,res.body).toBe(200);
      expect(res.json<{mealName:string;items:unknown[]}>()).toMatchObject({mealName:"Meal",items:[expect.anything(),expect.anything()]});
    }finally{await s.app.close();}
  },30_000);

  it("the real scanner is wired in: with no key the scan answers 503 before a scan is counted; with a key it calls OpenAI",async()=>{
    // The test config sets no OPENAI_API_KEY.
    const off=await scanApp("p26a-nokey@example.com");
    try{
      const res=await off.scan();
      expect(res.statusCode,res.body).toBe(503);
      expect(res.json<Failed>()).toMatchObject({error:"nutrition_unavailable",message:"Meal scanning is temporarily unavailable."});
      expect(await off.scansUsed()).toBeNull();
    }finally{await off.app.close();}

    const calls:{url:string;key:string|null;body:unknown}[]=[];
    const openai:typeof fetch=(input,init)=>{
      calls.push({url:typeof input==="string"?input:input instanceof URL?input.href:input.url,key:new Headers(init?.headers).get("authorization"),body:typeof init?.body==="string"?JSON.parse(init.body):null});
      const reply={choices:[{message:{content:JSON.stringify(wire(goodEvidence)),refusal:null},finish_reason:"stop"}],usage:{prompt_tokens:400,completion_tokens:100}};
      return Promise.resolve(new Response(JSON.stringify(reply),{status:200,headers:{"content-type":"application/json"}}));
    };
    const on=await scanApp("p26a-realkey@example.com",{env:{OPENAI_API_KEY:"p26a-openai-test-key"},fetchForScanner:openai}); // gitleaks:allow
    try{
      const res=await on.scan();
      expect(res.statusCode,res.body).toBe(200);
      expect(calls.map(({url,key})=>({url,key}))).toEqual([{url:"https://api.openai.com/v1/chat/completions",key:"Bearer p26a-openai-test-key"}]); // gitleaks:allow
      // The worst thing (33a), through the real route: the person's id, email and name never leave with the photo.
      const sent=JSON.stringify(calls[0]?.body);
      for(const who of [on.userId,"p26a-realkey@example.com","P26a Scan"])expect(sent).not.toContain(who);
      // The worst thing (33b-i): the photo goes on rebuilt, with none of the phone's tags (the place and time it
      // was taken) that the photo sent here carries. Read off the bytes OpenAI got, not off the cleaner.
      const sentPhoto=Buffer.from(/data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/.exec(sent)?.[1]??"","base64");
      expect(MEAL_PHOTO_BYTES.includes("Exif\0\0")).toBe(true);
      expect(sentPhoto.length).toBeGreaterThan(1000);
      expect(sentPhoto.subarray(0,3)).toEqual(Buffer.from([0xff,0xd8,0xff]));
      for(const tag of ["Exif\0\0","http://ns.adobe.com/xap"])expect(sentPhoto.includes(tag),tag).toBe(false);
      expect(calls[0]?.body).toMatchObject({model:"gpt-6-luna",store:false});
      expect(Object.keys(calls[0]?.body??{}).sort()).toEqual(["max_completion_tokens","messages","model","reasoning_effort","response_format","store"]);
      expect(await on.scansUsed()).toBe("1");
      // 400 in at $0.10 and 100 out at $0.50 per 1M: 40 + 50 micro-USD.
      expect(await on.costRows()).toEqual([{provider:"openai:gpt-6-luna",units:500,costMicro:"90"}]);
    }finally{await on.app.close();}
  },30_000);

  it("the real match check is wired in (33a-ii): a food words found is asked about in a second call, text only, with no photo and no person, and ledgered",async()=>{
    // "roasted potatoes" hinted "potatoes": words find our baked potato, so it is checked.
    const evidence:VisionEvidence={meal_name:"Potatoes",items:[seen({name:"roasted potatoes",canonical_hint:"potatoes",grams:200,kcal:300,protein_g:5,carbs_g:40,fat_g:13})],unknown_items:[],photo_quality:"good"};
    const sentSchema=z.object({messages:z.array(z.object({content:z.array(z.object({type:z.string()}).loose())}))}).loose();
    const calls:{body:z.infer<typeof sentSchema>}[]=[];
    const openai:typeof fetch=(_input,init)=>{
      const body=sentSchema.parse(JSON.parse(typeof init?.body==="string"?init.body:"{}"));
      calls.push({body});
      const photo=body.messages[0]?.content.some((c)=>c.type==="image_url")===true;
      const content=photo?JSON.stringify(wire(evidence)):'{"picks":[{"food":1,"entry":null}]}';
      const reply={choices:[{message:{content,refusal:null},finish_reason:"stop"}],usage:photo?{prompt_tokens:400,completion_tokens:100}:{prompt_tokens:1000,completion_tokens:40}};
      return Promise.resolve(new Response(JSON.stringify(reply),{status:200,headers:{"content-type":"application/json"}}));
    };
    const on=await scanApp("p26a-matchcheck@example.com",{env:{OPENAI_API_KEY:"p26a-openai-test-key"},fetchForScanner:openai}); // gitleaks:allow
    try{
      const res=await on.scan();
      expect(res.statusCode,res.body).toBe(200);
      expect(res.json<{items:{name:string;nutritionSource:string}[]}>().items.map((i)=>[i.name,i.nutritionSource])).toEqual([["Roasted potatoes","estimate"]]);
      expect(calls).toHaveLength(2);
      const check=calls[1]?.body;
      expect(Object.keys(check??{}).sort()).toEqual(["max_completion_tokens","messages","model","reasoning_effort","response_format","store"]);
      expect(check).toMatchObject({model:"gpt-6-luna",store:false});
      expect(check?.messages[0]?.content.map((c)=>c.type)).toEqual(["text"]);
      const sent=JSON.stringify(check);
      for(const who of [on.userId,"p26a-matchcheck@example.com","P26a Scan"])expect(sent).not.toContain(who);
      expect(sent).toContain("Potato (baked)");
      // The scan, then the check: 1000 in at $0.10 and 40 out at $0.50 per 1M is 100 + 20 micro-USD.
      expect((await on.costRows()).sort((a,b)=>a.units-b.units)).toEqual([{provider:"openai:gpt-6-luna",units:500,costMicro:"90"},{provider:"openai:gpt-6-luna",units:1040,costMicro:"120"}]);
    }finally{await on.app.close();}
  },30_000);
});
