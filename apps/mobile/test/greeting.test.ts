import { describe, expect, it } from "vitest";
import { greetingAt, typedName } from "../src/screens/greeting";

describe("the Dashboard's greeting, by the hour on the person's clock", () => {
  it.each([
    [0, "Good morning"],
    [5, "Good morning"],
    [11, "Good morning"],
    [12, "Good afternoon"],
    [16, "Good afternoon"],
    [17, "Good evening"],
    [23, "Good evening"],
  ])("at %i it says %s", (hour, words) => {
    expect(greetingAt(hour)).toBe(words);
  });
});

describe("the name under the greeting (43a)", () => {
  it.each([
    ["the server's own start, the email's front", "ravi", "ravi@gmail.com", null],
    ["the same with a dot and a number", "omar.haddad91", "omar.haddad91@gmail.com", null],
    ["typed, and the same word as the email", "Ravi", "ravi@gmail.com", "Ravi"],
    ["typed", "Omar Haddad", "omar@gmail.com", "Omar Haddad"],
    ["typed with spaces round it", "  Omar ", "o@gmail.com", "Omar"],
    ["Apple or Google gave no name: the server's own words", "New User", "xk2@privaterelay.appleid.com", null],
    ["none", " ", "o@gmail.com", null],
    ["an account with no email", "Omar", null, "Omar"],
  ])("%s", (_name, displayName, email, shown) => {
    expect(typedName({ displayName, email })).toBe(shown);
  });
});
