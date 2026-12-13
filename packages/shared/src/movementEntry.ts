// @app/shared/movement — the only door packages/movement comes in by (Kd, 2026-12-12). It holds the files the
// movement's code and tests take names from and nothing else, so a change anywhere else in this package cannot
// change a count, and GitHub leaves the movement's tests and proof out of a pull request that changed only such a
// file (.github/workflows/ci.yml, MOVEMENT_READS). A file added here, or imported by one of these, is added to that
// list in the same pull request: packages/movement/test/whatChanged.test.ts is red until it is.
export * from "./pose.js";
export * from "./movement.js";
export * from "./movementDefinition.js";
export * from "./voice.js";
export * from "./events.js";
export * from "./library/exerciseFile.js";
