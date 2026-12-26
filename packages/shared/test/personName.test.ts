import { describe, expect, it } from "vitest";
import { isMadeUpName, nameAsTyped } from "../src/personName.js";

describe("a person's name, as it is printed on a receipt", () => {
  it.each(["-", "--", ".", "123", "\u200B", "\u3164", "\u3164\u3164", " \u200B ", "'"])("%j names nobody", (typed) => {
    expect(isMadeUpName(typed, "ravi@gmail.com")).toBe(true);
    expect(nameAsTyped(typed, "ravi@gmail.com")).toBeNull();
  });

  it.each(["Ravi", "O'Neil", "Anne-Marie", "José", "李", "Ravi 2", "X"])("%s is a name", (typed) => {
    expect(nameAsTyped(typed, "someone@gmail.com")).toBe(typed);
  });
});
