import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { configFor, copyFor } from "../app.config";
import { colours, sizes } from "../src/look/colours";

const here = join(__dirname, "..");
const design = join(here, "..", "..", "docs", "design", "phone", "shared");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = sources(join(here, "src"));
const read = (path: string) => readFileSync(path, "utf8");
const short = (path: string) => path.slice(here.length + 1).replaceAll("\\", "/");

describe("a chip grows with its words", () => {
  it("is drawn at least 40 tall and never to a fixed height", () => {
    const chip = read(join(here, "src", "look", "Chip.tsx"));
    expect(chip).toMatch(/minHeight: 40/);
    expect(chip).not.toMatch(/[^A-Za-z]height: \d/);
  });
});

describe("the look is drawn once", () => {
  it("no screen writes a colour of its own", () => {
    const written = files
      .filter((path) => short(path) !== "src/look/colours.ts")
      .flatMap((path) =>
        // A hex, rgb or hsl colour anywhere, or a colour's name ("white") given to a colour style.
        [
          ...read(path).matchAll(
            /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\w*[cC]olor\w*\s*[:=]\s*["'`](?!transparent["'`])[a-zA-Z]+["'`]/g,
          ),
        ].map((hit) => `${short(path)}: ${hit[0]}`),
      );
    expect(written).toEqual([]);
  });

  it("the colours are the member web's", () => {
    expect(colours).toMatchObject({
      page: "#0A0908",
      box: "#121110",
      raised: "#1A1815",
      orange: "#FF8A1F",
      orangeLight: "#FFB347",
      good: "#22c55e",
      bad: "#ef4444",
      gold: "#FFD66B",
    });
  });

  it("no size written in the look is under 11, and its two press sizes are 48 and 44", () => {
    // What is DRAWN is measured in test/screens/app.test.tsx; this reads the sizes as written.
    const fontSizes = files.flatMap((path) =>
      [...read(path).matchAll(/fontSize: (\d+)/g)].map((hit) => Number(hit[1])),
    );
    expect(fontSizes.length).toBeGreaterThan(5);
    expect(Math.min(...fontSizes)).toBeGreaterThanOrEqual(11);
    expect(sizes.button).toBe(48);
    expect(sizes.press).toBe(44);
  });

  it("the app is dark only, on the look's own page colour", () => {
    const config = configFor(copyFor("feature1"));
    expect(config.userInterfaceStyle).toBe("dark");
    expect(config.backgroundColor).toBe(colours.page);
  });
});

describe("the icons and the pictures are the design's", () => {
  it("the icons are the drawn ones", () => {
    expect(JSON.parse(read(join(here, "src", "look", "icons.json")))).toEqual(
      JSON.parse(read(join(design, "icons.json"))),
    );
  });

  it("every drawn picture is in the app by its name, small", () => {
    // The setup picture is the browser's own page's, cut for a phone, and the two goals pictures are
    // Kd's own drawing (31b), as are the clock's and the Dashboard top's; none is on the design canvas; nor is the food bowl, cut out of the food picture (34d-iii),
    // nor Progress's chalk drawings from Kd's posters (35c-i), nor Achievements' goddess and painted posters (35c-iii),
    // nor Running's track photo and Greek runner, from his posters (37a), nor Invite a friend's high five, from his poster (20a),
    // nor Your runs' two runners (37c-i), nor sign-in's tall poster (12e), nor Food's bowl, meals and plate (32c-i),
    // nor the four tops from Kd's own pictures, shown whole (31j): the Dashboard's, Achievements', Settings' and the Exercise Library's.
    // nor setup's three paintings, his own (43b).
    // nor the Gym tab's eight stickers, his own (43e).
    // nor the shoe cut from his steps picture (43h).
    // nor the same six stickers made bigger for the black band of the pages inside the Gym tab, and his Buy and Waiver (43f-ii).
    const drawn = [...Object.keys(JSON.parse(read(join(design, "images.json"))) as Record<string, string>), "anatomy", "balance", "cave", "egyptpush", "elder", "etch", "fitnessflow", "foodbowl", "foodfloat", "goals", "goalsbox", "goddess", "greeknight", "greekrun", "greekyoga", "greenwarrior", "gymbuy", "gymchallenges", "gymclasses", "gymevents", "gyminbox", "gymleaderboard", "gymmembership", "gympt", "gymupdates", "gymwaiver", "highfive", "laurel", "mealbreakfast", "mealdinner", "meallunch", "mealsnack", "motivation", "plank", "pushup", "rope", "runner", "runners", "setup", "setupabout", "setuphealth", "setupweek", "signin", "steps", "stepsshoe", "texcarbs", "texfat", "texprotein", "topbuy", "topclasses", "topevents", "topinbox", "topmembership", "toppt", "topupdates", "topwaiver", "track", "vikingbell"].sort();
    const folder = join(here, "assets", "pictures");
    const shipped = readdirSync(folder).sort();
    expect(shipped).toEqual(drawn.map((name) => `${name}.webp`));
    const named = [...read(join(here, "src", "look", "pictures.ts")).matchAll(/^ {2}(\w+),$/gm)].map((hit) => hit[1]);
    expect(named).toEqual(drawn);
    // The web ships these 31 at 47,597 KB; a full-size file here would be megabytes.
    const biggest = Math.max(...shipped.map((name) => statSync(join(folder, name)).size));
    expect(biggest).toBeLessThan(100 * 1024);
  });
});
