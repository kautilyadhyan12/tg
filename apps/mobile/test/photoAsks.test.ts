import { describe, expect, it } from "vitest";
import { photoAsks } from "../src/screens/share/photoAsks";

// Which photo asked for goes on a share card (39e, the integrity pass's H1), over every order two answers can come in.
describe("photos asked for, and the order they come in", () => {
  it("one asked for lands, and nothing is waited for once it has", () => {
    const asks = photoAsks();
    const one = asks.begin();
    asks.wait(one);
    expect(asks.waiting()).toBe(true);
    expect(asks.lands(one)).toBe(true);
    asks.end(one);
    expect(asks.waiting()).toBe(false);
  });

  it("the later choice wins, whichever comes first", () => {
    const late = photoAsks();
    const [slow, chosen] = [late.begin(), late.begin()];
    late.wait(slow);
    late.wait(chosen);
    expect(late.lands(chosen)).toBe(true);
    late.end(chosen);
    // The slow one is still on its way, and is waited for no longer.
    expect(late.waiting()).toBe(false);
    expect(late.counts(slow)).toBe(false);
    expect(late.lands(slow)).toBe(false);

    const inOrder = photoAsks();
    const [first, second] = [inOrder.begin(), inOrder.begin()];
    inOrder.wait(first);
    inOrder.wait(second);
    expect(inOrder.lands(first)).toBe(true);
    inOrder.end(first);
    expect(inOrder.waiting()).toBe(true);
    expect(inOrder.lands(second)).toBe(true);
  });

  it("a second ask given up on leaves the first one's photo to land", () => {
    const asks = photoAsks();
    const [slow, closed] = [asks.begin(), asks.begin()];
    asks.wait(slow);
    asks.wait(closed);
    asks.end(closed);
    expect(asks.waiting()).toBe(true);
    expect(asks.lands(slow)).toBe(true);
  });

  it("one given up on never lands, though nothing was asked for since", () => {
    const asks = photoAsks();
    const closed = asks.begin();
    asks.drop(closed);
    expect(asks.counts(closed)).toBe(false);
    expect(asks.lands(closed)).toBe(false);
    expect(asks.lands(asks.begin())).toBe(true);
  });

  it("nothing asked for before the page closed counts after it", () => {
    const asks = photoAsks();
    const before = asks.begin();
    asks.wait(before);
    asks.forgetAll();
    expect(asks.waiting()).toBe(false);
    expect(asks.lands(before)).toBe(false);
    const after = asks.begin();
    asks.end(before);
    expect(asks.lands(after)).toBe(true);
  });
});
