import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// The opened iPhone Duo keeps 84 points on its right for its clock and battery (ROADMAP Stage 5 41j-i). The class, not the
// cases: every page lies inside `Sides` (src/look/Sides.tsx), and nothing sizes itself from the window's whole width, so a
// page added later cannot reach under the clock again. test/screens/duoSides.test.tsx draws it.

const src = join(__dirname, "..", "src");
const files = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
const all = files(src).map((path) => ({ name: relative(src, path).replace(/\\/g, "/"), text: readFileSync(path, "utf8").replace(/\r\n/g, "\n") }));

describe("every page lies inside the phone's sides", () => {
  it("wraps the whole app at its root, inside the safe area's own provider", () => {
    const app = all.find((file) => file.name === "App.tsx")?.text ?? "";
    expect(app).toMatch(/<SafeAreaProvider>\n\s+<IpadTop>\n\s+<StatusBar barStyle="light-content" \/>\n\s+\{\/\*[^\n]*\*\/\}\n\s+<Sides ground=\{colours\.page\}>/);
    expect(app).toMatch(/<\/Sides>\n\s+<\/IpadTop>\n\s+<\/SafeAreaProvider>/);
  });

  // Round one's weak test: everything a modal holds is inside Sides, nothing drawn before or after it (a scrim, an overlay),
  // in every modal a file opens, not only the first.
  it("wraps every page or box that opens over the app: all a React Native Modal holds lies inside Sides", () => {
    const opening = all.filter((file) => /import \{[^}]*\bModal\b[^}]*\} from "react-native"/.test(file.text)).map((file) => file.name);
    expect(opening.sort()).toEqual(["look/Modal.tsx", "screens/gym/BankCheck.tsx", "screens/setup/Setup.tsx"]);
    for (const name of opening) {
      const text = all.find((file) => file.name === name)?.text ?? "";
      // By the name it is imported under (look/Modal.tsx calls it PhoneModal).
      const tag = /\bModal as (\w+)/.exec(text)?.[1] ?? "Modal";
      const opens = [...text.matchAll(new RegExp(`<${tag}\\b`, "g"))].map((m) => m.index);
      expect(opens.length, name).toBeGreaterThan(0);
      expect([...text.matchAll(new RegExp(`</${tag}>`, "g"))]).toHaveLength(opens.length);
      for (const at of opens) {
        const close = text.indexOf(`</${tag}>`, at);
        const first = text.indexOf("<Sides", at);
        const last = text.lastIndexOf("</Sides>", close);
        expect(first, name).toBeGreaterThan(at);
        expect(last, name).toBeGreaterThan(first);
        // Before Sides: the modal's own props, a comment, and look/Modal's sizing box alone; after it, that box's end alone.
        const before = text.slice(text.indexOf("\n", at), first).replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
        expect(before.match(/<[A-Za-z][\w.]*/g) ?? [], name).toEqual(name === "look/Modal.tsx" ? ["<View"] : []);
        expect(text.slice(last + "</Sides>".length, close).trim(), name).toBe(name === "look/Modal.tsx" ? "</View>" : "");
      }
    }
  });

  it("sizes nothing from the window's whole width: what reads a width reads the page's (usePageSize)", () => {
    const readers: string[] = [];
    // IpadTop only compares the window with the iPad's screen (41p); it sizes nothing.
    for (const file of all.filter((f) => f.name !== "look/Sides.tsx" && f.name !== "look/Modal.tsx" && f.name !== "look/IpadTop.tsx")) {
      for (const m of file.text.matchAll(/const (\{[^}]*\}|[A-Za-z]+) = useWindowDimensions\(\)/g)) {
        const named = m[1] ?? "";
        const width = named.startsWith("{") ? /\bwidth\b/.test(named) : new RegExp(`\\b${named}\\.width\\b`).test(file.text);
        if (width) readers.push(file.name);
      }
      if (/Dimensions\.get\("window"\)\.width/.test(file.text)) readers.push(file.name);
    }
    expect(readers).toEqual([]);
    // And the page's width is what they read: the 27 that size themselves from it (the camera question's page, 53m-i, the 18th;
    // the pass's badge beside its code, 44a, the 19th; the camera screen's count beside its clip, 53p, the 20th; how many
    // training times stand in a row, and a lane's flames on a small phone, 44c, the 21st and 22nd; a thing for sale on its
    // shelf and alone in its light, 44b, the 23rd and 24th; the form report's picture with its tags, its four counts and
    // its line of last workouts, 65i-c, the 25th to 27th; the top of the pages inside the Gym tab is one line and reads none).
    expect(all.reduce((count, file) => count + (file.text.match(/= usePageSize\(\)/g) ?? []).length, 0)).toBe(27);
  });
});
