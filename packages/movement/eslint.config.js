// The movement engine (spec Part 2 §12) is held to the old engine's purity rules
// (§1.3 I1): they bind src/**, its runtime code. test/ and scripts/ are the laptop's
// measuring line (files, Python, the console) and get the base preset; the CI grep
// covers packages/movement/src the same way.
import base from "@app/config/eslint-base";
import engine from "@app/config/eslint-engine";

const restrictions = engine[engine.length - 1];

// The shared package is reached by its small door alone (@app/shared/movement): through the whole one, every shared
// file would run with the movement's tests, and GitHub would have to run the proof for every website job.
const whole = { name: "@app/shared", message: "Import from @app/shared/movement (packages/shared/src/movementEntry.ts)." };
const [, engineImports] = restrictions.rules["no-restricted-imports"];
const door = [
  { files: ["src/**/*.ts"], rules: { "no-restricted-imports": ["error", { ...engineImports, paths: [whole] }] } },
  {
    files: ["test/**/*.ts", "scripts/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { paths: [whole] }],
      // The ways into a package that the rule above and the import follower (scripts/keptReadings.ts) cannot see.
      "no-restricted-syntax": [
        "error",
        { selector: "CallExpression[callee.object.name='vi'][callee.property.name=/^(mock|doMock|importActual|importMock)$/]", message: "No vi.mock or vi.import* here: the import follower cannot see what it loads." },
        { selector: "ImportExpression:not([source.type='Literal'])", message: "import() takes a plain string here: the import follower cannot see a name built from pieces." },
      ],
    },
  },
];

export default [...base, { ...restrictions, files: ["src/**/*.ts"] }, ...door];
