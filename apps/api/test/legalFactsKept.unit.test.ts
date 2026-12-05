// THE WORST THING A REWRITE OF THE THREE DOCUMENTS EVERYBODY ACCEPTS COULD DO TO A REAL PERSON (ROADMAP Stage 4 item
// 15b): drop or bend a promise, so that a person is told we do not collect, share or keep something we do, or loses a
// right the page gave them. Each line below is a fact the published pages stated on 2026-12-03, before the rewrite, read
// from those pages and not from the code; the rewrite may say it in other words, never leave it out. The facts that the
// code itself holds (the outside services, the kept tables, Google Health Connect's permissions, the Join screen's lists)
// are held by legal.unit.test.ts.
import { describe, expect, it } from "vitest";
import { ACCOUNT_UNDO_DAYS, privacyPolicy, termsOfUse, washingtonHealthDataPolicy, type LegalDocument } from "@app/shared";

/** Every word a document shows, headings, lists and tables included, in one string. */
const plain = (d: LegalDocument): string => {
  const out: string[] = [d.title, ...d.lead];
  for (const s of d.sections) {
    out.push(s.heading);
    for (const b of s.blocks) {
      if (b.kind === "list") out.push(...b.items);
      else if (b.kind === "table") out.push(...b.head, ...b.rows.flat());
      else if (b.kind === "links") out.push(...b.items.map((i) => i.label));
      else out.push(b.text);
    }
  }
  return out.join("\n");
};

type Fact = readonly [said: string, shows: RegExp];

const PRIVACY: readonly Fact[] = [
  // Who is responsible, and for what.
  ["KWAZO decides how individual accounts' information is used", /determines the purposes and means/i],
  ["a business decides how its own records are used, and KWAZO processes them on its behalf", /on (?:the|its|that) (?:respective |relevant )?business'?s? behalf/i],
  // What is collected.
  ["name and email address", /name and email address/i],
  ["the device's time zone", /device's time zone/i],
  ["measurement units", /measurement units/i],
  ["Google gives KWAZO the Google identifier, email address and name", /Google[^.]*identifier, email address, and name/i],
  ["sign-in date and time, IP address, browser or device", /date and time of (?:each )?sign-in/i],
  ["sign-in IP address", /Internet Protocol \(IP\) address/i],
  ["the browser or device used to sign in", /browser or (?:mobile )?device/i],
  ["the server's logs record each request's IP address", /logs[^.]*IP address of each request|IP address of each request[^.]*logs/i],
  ["sex, and the age from the date of birth", /Sex\. Your age is worked out from your date of birth/],
  ["height", /\bheight\b/i],
  ["target body weight", /target body weight/i],
  ["fitness level and goals", /fitness level and (?:fitness )?goals/i],
  ["training days", /training days/i],
  ["training locations and equipment", /training locations and (?:available )?(?:exercise )?equipment/i],
  ["dietary preferences", /dietary preferences/i],
  ["meals per day", /meals per day/i],
  ["pace, activity level, session length, workout time, push-up and plank results", /training pace[^.]*daily activity level[^.]*session length[^.]*workout time[^.]*push-up and plank/i],
  ["the answer about sex picks the body figure, kept on the device", /(?:male or (?:a )?female body figure)[^.]*\.[^.]*(?:stored|kept) on your device/i],
  ["the screening question is yes or no", /yes-or-no question/i],
  ["no name or details of a condition are asked", /does not (?:request|ask for) or collect the name or details of any (?:particular )?medical condition/i],
  ["a yes answer makes the guidance more careful", /additional caution/i],
  ["workouts, sets, reps and times", /exercise sets and repetition counts/i],
  ["a workout's name, each set's weight, rest between sets", /name[^.]*workout[^.]*weight used in each set[^.]*rest/i],
  ["the effort given a workout", /The effort you (?:give|report for) a workout/],
  ["the body weight a workout's calories used", /body weight[^.]*calories/i],
  ["saved workouts", /workouts you save to (?:do|repeat) again|saved workouts/i],
  ["an exercise's own numbers set on its page", /on (?:its|the exercise's) page/i],
  ["form scores, streaks, badges, challenges", /form scores[\s\S]*streaks[\s\S]*badges[\s\S]*challenges/i],
  ["My Workout is kept on the device", /My Workout/],
  ["a workout in progress is kept on the device until it reaches the servers", /workout you are doing[^.]*device|workout in progress[^.]*device/i],
  ["camera analysis happens on the device", /performed locally on your device/i],
  ["no video or photographs from the camera are recorded, stored or transmitted", /does not record, store, or transmit video footage or photographs/i],
  ["camera footage is discarded when the session ends", /discarded when the exercise session ends/i],
  ["what each set keeps: how long the camera saw you, pace and depth, facing or side-on", /how long the camera could (?:see|detect) you|duration for which the camera could (?:see|detect) you/i],
  ["each set's camera count beside the saved count", /count the camera made/i],
  ["meals, quantities, calories, custom foods, meal plans", /custom foods and dishes/i],
  ["meal photos are sent to the server and discarded after processing", /discarded after processing/i],
  ["identified food stays up to 24 hours", /up to 24 hours/i],
  ["body weight and measurements", /body measurements/i],
  ["routes, distances, times, pace and elevation", /elevation gain/i],
  ["standing still is worked out on the device and its readings are not sent", /motion sensor's readings (?:stay|remain) on your device|readings remain on your device and are not (?:sent|transmitted)/i],
  ["the time zone when a run starts", /time zone when a run starts/i],
  ["location only while recording or the Running page is open; no background location otherwise", /does not otherwise collect your location in the background/i],
  ["the Running page's GPS strength reading is not kept", /GPS signal/i],
  ["an indoor run uses no location, keeps steps, the distance from them, the height and the treadmill's distance", /indoor run[\s\S]*does not use your location[\s\S]*steps[\s\S]*treadmill/i],
  ["Bluetooth is not used to work out where you are", /Bluetooth is not used to (?:work out|determine) (?:where you are|your location)/i],
  ["a run keeps average and highest heart rate, up to 150 places, five zones", /average and highest heart rate[\s\S]*150[\s\S]*five heart rate zones/i],
  ["heart rate readings are not kept after saving", /readings themselves are not kept/i],
  ["maximum heart rate is 220 less your age, or your own", /220 less your age, worked out from your date of birth/i],
  ["the connected monitor is remembered on the device only", /(?:Which monitor you connected|monitor you connect(?:ed)?)[^.]*(?:kept|stored) on your device only/i],
  ["the run voice is spoken by the device and nothing it says is sent", /spoken by your device/i],
  ["Health Connect: only the last 30 days, only while the app is open", /last 30 days/i],
  ["Health Connect: no sleep or other kinds are read, nothing is written", /does not read sleep[\s\S]*writes nothing/i],
  ["Health Connect: a run is kept with the name of the app it came from", /name of the app/i],
  ["Health Connect: a run with no distance or moving time, or a duplicate, is not kept", /no distance or no moving time/i],
  ["Health Connect: Limited Use requirements", /Limited Use requirements/],
  ["Health Connect: Disconnect on the Running page", /Disconnect on the Running page/i],
  ["Health Connect: a route not yet sent waits on the device", /no connection, the route is (?:kept|stored) on your device until it is sent/i],
  ["run plan answers are kept, the plan itself is worked out and not kept", /run plan[\s\S]*is not kept/i],
  ["the date a business's run plan is first shown is kept, and the business does not see it", /business does not see this date/i],
  ["posts, photos, comments, reactions, reports and blocks on a business's page", /comments and reactions[\s\S]*reports[\s\S]*block/i],
  ["notification token and preferences", /notification token/i],
  ["acknowledged text, its version, the app version and the time", /version of the Application/i],
  ["minutes the app is open each day, meal scans, route planning", /minutes the Application (?:remains|is) open each day/i],
  ["what people send KWAZO", /contacting or communicating with KWAZO/i],
  // Why.
  ["screening, weight and measurements are processed with consent, which can be withdrawn", /withdraw (?:this|your) consent/i],
  ["no sale of personal information", /does not sell (?:users'|your) personal information/i],
  ["no advertising or analytics tools", /does not display advertisements and does not use advertising or analytics tools/i],
  ["no tracking across other apps or websites", /does not track (?:users|you) across/i],
  ["not used to train artificial intelligence models", /not used to train artificial intelligence models/i],
  // Who else.
  ["each service provider receives only what it needs", /only the information (?:required|necessary)/i],
  ["providers in the United States, Australia and Japan", /United States, Australia,? and Japan/],
  ["disclosed to the police or courts only where the law requires", /only where (?:such disclosure is )?required by (?:applicable )?law/i],
  // Members and businesses.
  ["a person on their own: no business sees their information because they use KWAZO", /No (?:participating )?(?:fitness )?business is (?:granted|given) access/i],
  ["a business sees only what the Join screen disclosed", /disclosed to you when (?:you join|joining)/i],
  ["business records belong to the business: memberships, cancellations, visits, bookings, payments, notes, waivers", /Attendance and visit histor[\s\S]*Bookings[\s\S]*Notes maintained by the business[\s\S]*Waivers and agreements/i],
  ["leaving or deleting the account leaves the business its own records", /business retains its own records/i],
  ["other members see name, place, day counts and posts; Hide me", /Me → Settings → Hide me/],
  ["the business confirms it has permission when importing or inviting", /confirm that such permission has been obtained/i],
  ["staff's changes are in the change logs", /change logs/i],
  ["an inactive business's member list and leads are deleted after notices", /member list[^.]*(?:prospective|leads?|enquir)[\s\S]*(?:deleted|deletion)/i],
  ["KWAZO's administrator sees name, email, sign-up, last visit, plan, minutes, scans, businesses, time zone", /sign-up date[\s\S]*Most recent visit[\s\S]*Time spent using the Application[\s\S]*businesses they belong to/i],
  ["the administrator never sees screening answers, weight, meals, photos, runs", /does not include[\s\S]*health-related screening[\s\S]*Body weight[\s\S]*Meal information[\s\S]*Photographs[\s\S]*Running information/i],
  ["a business may keep phone, date of birth, custom columns for people not in the app", /Date of birth[\s\S]*custom fields/i],
  ["a business may email an invitation", /email invitation/i],
  ["an enquiry form sends name, email, phone and message to the business", /enquiry form[\s\S]*Phone number[\s\S]*message/i],
  ["people added by a business ask the business, or KWAZO", /direct (?:their|such) request(?:s)? to the relevant business/i],
  // How long.
  ["deletion in the app, or on the website with an emailed code", /confirming a code sent to the account's email address/i],
  ["signed out at once on deletion", /signed out of the Application immediately/i],
  ["deletion ends every business membership", /association with all participating businesses is terminated/i],
  [`a ${String(ACCOUNT_UNDO_DAYS)}-day deletion period with a restore link`, new RegExp(`${String(ACCOUNT_UNDO_DAYS)}-day (?:deletion )?period[\\s\\S]*restore the account`, "i")],
  ["codes are deleted once more than two days old", /more than two days old/i],
  ["six years for acknowledgments and signed papers", /six years/i],
  ["tax records for the period tax laws require", /applicable tax laws/i],
  ["backup copies each night, in a separate place, for the backup period", /each night[\s\S]*separate storage location/i],
  ["backups are used only to restore the Services", /used only to restore the Services/i],
  // Rights.
  ["download: Me → Settings → Download my data", /Me → Settings → Download my data/],
  ["correct: Me → Settings", /Me → Settings(?! →)/],
  ["delete: Me → Settings → Delete account", /Me → Settings → Delete account/],
  // The website refuses an owner as the app does: an owner first hands each business on.
  ["a business's owner first makes someone else the owner, then deletes their account", /owns a business[^.]*first makes someone else the owner/],
  ["object to processing", /[Oo]bject to/],
  ["an answer within one month", /within one month/i],
  ["a complaint to the privacy authority", /data protection or privacy authority/i],
  // Age, security, laws, changes.
  // 14e-i (Kd, 2026-12-05): 16 and over, 18 in India and where a law says so or is unread; under the age, deleted at once.
  ["16 or older, and 18 in India and where the law is unread", /aged 16 or older[\s\S]*India[\s\S]*not yet reviewed[^.]*18 or older/i],
  ["somebody under the age that applies: account deleted at once, nothing kept", /under the age that applies[^.]*deleted at once[^.]*keeps none/i],
  ["16 or 17: a parent or guardian agrees, and the limits are named", /16 or 17, a parent or guardian must agree[\s\S]*calorie deficit[\s\S]*leaderboards[\s\S]*photos[\s\S]*marketing/i],
  ["a parent can write to have a child's account deleted", /parent or guardian who believes[\s\S]*can write to[\s\S]*will delete the account/i],
  ["the date of birth is kept, and the agreement with its version", /date of birth[\s\S]*which version you agreed to and when/i],
  ["codes are kept only hashed", /non-reversible/i],
  ["no full card numbers", /[Ff]ull payment card numbers are not received or stored/],
  ["the phone keeps the sign-in in its secure storage", /secure storage/i],
  ["India's DPDP Act, GDPR, UK GDPR, PIPEDA, California", /Digital Personal Data Protection Act[\s\S]*GDPR[\s\S]*UK GDPR[\s\S]*PIPEDA[\s\S]*California/],
  ["controller or fiduciary for its own accounts, processor for a business's records", /Data Fiduciary or Data Controller[\s\S]*Data Processor/],
  ["Do Not Track", /Do Not Track/],
  ["Washington's own page", /Washington Consumer Health Data Privacy Policy/],
  ["a material change is notified before it takes effect", /notify (?:users|you) by email or through the Application before/i],
];

const TERMS: readonly Fact[] = [
  ["16 or older, 18 where the Privacy Policy says; under 18 a parent agrees", /at least 16 years of age[^.]*at least 18[\s\S]*parent or guardian has read and agreed/i],
  ["one person per account; you keep your sign-in safe", /single person|one person/i],
  ["accurate information", /accurate/i],
  ["not a substitute for professional medical advice, diagnosis, or treatment", /substitute for professional medical advice, diagnosis, or treatment/i],
  ["consult a qualified healthcare professional", /consult a qualified healthcare professional/i],
  ["not a medical device", /not a medical device/i],
  ["figures are estimates", /estimates/i],
  ["check food labels for allergies", /food allergy[\s\S]*labels/i],
  ["stop on pain, dizziness or shortness of breath", /pain, dizziness, or shortness of breath/i],
  ["stay aware of traffic outdoors", /traffic/i],
  ["a price is shown before paying", /price[^.]*displayed[^.]*before the purchase/i],
  ["app store purchases follow the store's terms", /Google Play or the Apple App Store/],
  ["a business provides its own services; KWAZO is not responsible for them", /provided by that business and not by KWAZO/i],
  ["a business must be allowed to add people's information", /authori[sz]ation or lawful basis/i],
  ["a business emails only people it may lawfully contact", /legally authori[sz]ed to contact/i],
  ["staff act for their business, which sets their permissions", /act on behalf of the (?:respective )?business/i],
  ["businesses agree to the Business Terms and the Data Processing Agreement", /Business Terms and the Data Processing Agreement/],
  ["you keep ownership of your content", /retain ownership/i],
  ["content is shown only to those it is meant for", /intended to be visible/i],
  ["prohibited content: unlawful, hateful, private details, spam, impersonation", /hateful[\s\S]*spam[\s\S]*[Ii]mpersonat/],
  ["report and block", /report[\s\S]*block/i],
  ["acceptable use: no disruption, bulk copying, getting round limits, reverse engineering, others' accounts", /excessive load[\s\S]*bulk[\s\S]*[Cc]ircumvent[\s\S]*[Rr]everse engineer[\s\S]*another individual's account/],
  ["delete at any time: Me → Settings → Delete account", /Me → Settings → Delete account/],
  ["a suspension comes with its reason", /explanation of the reason/i],
  ["a material change is notified before it takes effect", /notify (?:users|you) by email or through the Application before/i],
  ["provided as is", /"as is"/i],
  ["no liability for indirect losses", /indirect/i],
  ["liability capped at the greater of 12 months' payments or USD 100", /12 months[\s\S]*USD 100/],
  ["no limit on what cannot lawfully be limited: death, injury, fraud", /death or personal injury[\s\S]*fraud/i],
  ["consumer rights of a person's own country stay", /mandatory rights or protections/i],
  ["the laws and courts of India", /laws of India[\s\S]*courts of India/],
  ["a person may still go to their own courts where their law allows", /courts of their own (?:jurisdiction|country)/i],
];

const WASHINGTON: readonly Fact[] = [
  ["supplements the Privacy Policy", /supplements the KWAZO Privacy Policy/i],
  ["only people in Washington State, on their own", /individuals in Washington State/i],
  ["the screening answer and the clearance", /clearance/i],
  ["body weight and measurements", /body measurements/i],
  ["meals and nutrition", /calori/i],
  ["workouts, form scores, runs, indoor steps, treadmill distance, heart rate, maximum heart rate, Health Connect runs", /steps[\s\S]*treadmill[\s\S]*heart rate zone[\s\S]*maximum heart rate[\s\S]*Google Health Connect/i],
  ["calorie and protein targets worked out", /calorie and protein targets/i],
  ["camera processing on the device; no video recorded or sent", /No video footage is recorded/i],
  ["location while recording a run", /while you (?:actively )?record a running session/i],
  ["no sale of consumer health data", /does not sell consumer health data/i],
  ["the host is named", /Amazon Web Services \(AWS\)/],
  ["OpenAI: meal photos", /OpenAI: [Pp]rocesses submitted meal/],
  ["Firebase: notifications", /Google Firebase/],
  ["OpenFreeMap: maps in the app", /OpenFreeMap/],
  ["OpenStreetMap and LocationIQ: maps on the website", /OpenStreetMap and LocationIQ/],
  ["a business sees workouts and form scores", /Exercise form scores/i],
  ["meals, weight and measurements only with permission", /only with your permission/i],
  ["leaderboards and Hide me", /Me → Settings → Hide me/],
  ["right to confirm", /Right to Confirm/],
  ["right to access, and Download my data", /Me → Settings → Download my data/],
  ["right to deletion, and Delete account", /Me → Settings → Delete account/],
  ["right to withdraw consent", /You may withdraw (?:previously provided )?consent/],
  ["requests by email", /contact email address is/i],
  ["an appeal of a refusal", /you may appeal the decision/i],
  ["then the Washington State Attorney General", /Washington State Attorney General/],
];

const missing = (d: LegalDocument, facts: readonly Fact[]): string[] => {
  const text = plain(d);
  return facts.filter(([, shows]) => !shows.test(text)).map(([said]) => said);
};

describe("every fact the three pages stated before the rewrite is still stated", () => {
  it("the Privacy Policy", () => {
    expect(missing(privacyPolicy(), PRIVACY)).toEqual([]);
  });

  it("the Terms of Use", () => {
    expect(missing(termsOfUse(), TERMS)).toEqual([]);
  });

  it("Washington's page", () => {
    expect(missing(washingtonHealthDataPolicy(), WASHINGTON)).toEqual([]);
  });
});
