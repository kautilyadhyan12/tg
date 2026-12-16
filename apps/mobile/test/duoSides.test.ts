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
    expect(app).toMatch(/<SafeAreaProvider>\n\s+<StatusBar barStyle="light-content" \/>\n\s+\{\/\*[^\n]*\*\/\}\n\s+<Sides ground=\{colours\.page\}>/);
    expect(app).toMatch(/<\/Sides>\n\s+<\/SafeAreaProvider>/);
  });

  it("wraps every page or box that opens over the app: React Native's own Modal is opened only where Sides is inside it", () => {
    const opening = all.filter((file) => /import \{[^}]*\bModal\b[^}]*\} from "react-native"/.test(file.text)).map((file) => file.name);
    expect(opening.sort()).toEqual(["look/Modal.tsx", "screens/gym/BankCheck.tsx", "screens/setup/Setup.tsx"]);
    for (const name of opening) {
      const text = all.find((file) => file.name === name)?.text ?? "";
      // By the name it is imported under (look/Modal.tsx calls it PhoneModal).
      const tag = /\bModal as (\w+)/.exec(text)?.[1] ?? "Modal";
      expect(text, name).toContain(`<${tag}`);
      const inside = text.slice(text.indexOf(`<${tag}`), text.indexOf(`</${tag}>`));
      expect(inside, name).toMatch(/<Sides[ >]/);
    }
  });

  it("sizes nothing from the window's whole width: what reads a width reads the page's (usePageSize)", () => {
    const readers: string[] = [];
    for (const file of all.filter((f) => f.name !== "look/Sides.tsx" && f.name !== "look/Modal.tsx")) {
      for (const m of file.text.matchAll(/const (\{[^}]*\}|[A-Za-z]+) = useWindowDimensions\(\)/g)) {
        const named = m[1] ?? "";
        const width = named.startsWith("{") ? /\bwidth\b/.test(named) : new RegExp(`\\b${named}\\.width\\b`).test(file.text);
        if (width) readers.push(file.name);
      }
      if (/Dimensions\.get\("window"\)\.width/.test(file.text)) readers.push(file.name);
    }
    expect(readers).toEqual([]);
    // And the page's width is what they read: the 17 that size themselves from it.
    expect(all.reduce((count, file) => count + (file.text.match(/= usePageSize\(\)/g) ?? []).length, 0)).toBe(17);
  });
});
