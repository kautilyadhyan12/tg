import { useEffect, useRef, useState } from "react";
import { Dimensions } from "react-native";
import { PhoneWay, type Way } from "../../camera/phoneWay";
import { screenTurnNative } from "../../camera/screenTurnNative";
import { useWholeScreen } from "../../look/Sides";
import { SIDE_TALLEST } from "../../look/sizing";

/** The camera waits this long, ms, for the phone to say how it is held and the screen to have turned, then starts whichever way it
 *  is: a sensor that says nothing never keeps a set from being counted. The first reading comes within a tenth of a second. */
export const TURN_WAIT_MS = 900;

/** The way the app is shown now, and how many camera screens are up: a set begun with no rest puts its own screen in the place of the
 *  one before, and the phone is not turned back and forth between the two. */
const shown: { way: Way; screens: number } = { way: "upright", screens: 0 };

function turn(way: Way): void {
  if (shown.way === way) return;
  shown.way = way;
  void screenTurnNative?.turnTo(way).catch(() => undefined);
}

/** May turn at any moment: a screen the camera counts nothing on. */
const always = () => true;

/** A screen read from where the person stands, with the camera off, turned with the phone as the camera's own is (53q-ii): Follow along,
 *  and the rest between two sets, so that a phone on its side stays so from one set to the next. */
export function useTurnsWithPhone(): void {
  useCameraWay(always);
}

/**
 * The camera screen turned with the phone (ROADMAP Stage 5 53q-i), as a phone's own camera turns: upright, or on its side whichever
 * way it is laid, by the phone's own sensor (`PhoneWay`), and upright again once the camera screen leaves. `mayTurn`: whether it may
 * turn now (`LiveSet.mayTurn`). Answers whether the camera may start: once the phone has said how it is held and the screen is shown
 * so, so that it is not set up once upright and at once again on its side; at once on a big screen, which turns by itself, and on a
 * copy of the app without the phone's own code for it.
 */
export function useCameraWay(mayTurn: () => boolean): boolean {
  const shownAs = useWholeScreen();
  // The phone's whole screen, never the app's share of it: a tablet in split screen is still a tablet.
  const phoneSize = Dimensions.get("screen");
  const follows = screenTurnNative !== null && Math.min(phoneSize.width, phoneSize.height) < SIDE_TALLEST;
  const [way, setWay] = useState<Way | null>(null);
  const [waited, setWaited] = useState(false);
  const may = useRef(mayTurn);
  may.current = mayTurn;
  useEffect(() => {
    if (!follows || screenTurnNative === null) return undefined;
    shown.screens += 1;
    const phone = new PhoneWay(shown.way);
    const heard = screenTurnNative.addListener("onTilt", (tilt) => {
      const now = phone.read(tilt.gravity, Date.now(), may.current());
      turn(now);
      setWay(now);
    });
    const timer = setTimeout(() => {
      setWaited(true);
    }, TURN_WAIT_MS);
    return () => {
      heard.remove();
      clearTimeout(timer);
      shown.screens -= 1;
      setTimeout(() => {
        if (shown.screens === 0) turn("upright");
      }, 0);
    };
  }, [follows]);
  return !follows || waited || (way !== null && (way !== "upright") === shownAs.width > shownAs.height);
}
