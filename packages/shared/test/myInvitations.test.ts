// A phone already installed reads My invitations from a server that has added a field it does not know (14e-ii round
// one, L3): 14e-ii added `minor`, and a strict answer refused the whole list, everybody's invitations with it.
import { describe, expect, it } from "vitest";
import { myInvitationsResponseSchema } from "../src/index.js";

const invitation = {
  id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  state: "pending",
  gym: { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: "Pune", orgType: "gym", logoId: null },
  canTakeMembers: true,
  notMe: false,
  yourPlan: null,
  waiver: null,
  minor: false,
};

describe("My invitations, as a phone reads it", () => {
  it("reads the answer as this server sends it", () => {
    const read = myInvitationsResponseSchema.parse({ address: "ravi@example.com", addressProved: true, invitations: [invitation] });
    expect(read.invitations[0]).toEqual(invitation);
  });

  it("still reads it when a later server adds a field, to an invitation or to the answer, and drops what it does not know", () => {
    const read = myInvitationsResponseSchema.parse({
      address: "ravi@example.com",
      addressProved: true,
      laterField: 1,
      invitations: [{ ...invitation, laterField: "x" }],
    });
    expect(read.invitations).toEqual([invitation]);
    expect(Object.keys(read)).toEqual(["address", "addressProved", "invitations"]);
  });

  it("still reads it when a later server adds a field to its business, its plan or its waiver (re-check, Low)", () => {
    const waiver = { id: "3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a7b", version: 1, text: "I train at my own risk." };
    const yourPlan = { extras: [], cancelAt: "app_store" };
    const read = myInvitationsResponseSchema.parse({
      address: "ravi@example.com",
      addressProved: true,
      invitations: [{ ...invitation, gym: { ...invitation.gym, laterField: 1 }, yourPlan: { ...yourPlan, laterField: 1 }, waiver: { ...waiver, laterField: 1 } }],
    });
    expect(read.invitations).toEqual([{ ...invitation, yourPlan, waiver }]);
  });

  it("reads an answer from a server before 14e-ii, with no `minor`, as an adult's", () => {
    const before = Object.fromEntries(Object.entries(invitation).filter(([key]) => key !== "minor"));
    const read = myInvitationsResponseSchema.parse({ address: "ravi@example.com", addressProved: true, invitations: [before] });
    expect(read.invitations[0]?.minor).toBe(false);
  });
});
