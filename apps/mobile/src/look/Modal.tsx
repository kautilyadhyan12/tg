import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Dimensions, Modal as PhoneModal, Platform, useWindowDimensions, View, type ModalProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours } from "./colours";
import { Sides } from "./Sides";
import { modalHeight } from "./sizing";

/** A page or a box over the app. Android keeps one at the size it opened at when a folding phone opens, so what is in it
 *  is given the current size; nothing in it is drawn afresh, so nothing a person is doing is lost. What is in it stays clear
 *  of what the phone keeps at its sides (`Sides`, 41j-i); a page's strip there is the page's colour, never the white an
 *  iPhone puts behind a page that is not see-through, and a box that dims the page dims the strip too (its `ground`).
 *  `onGone`: once it has left the screen, for what must wait for that. An iPhone asked to close a page while a box it opened is
 *  still on its way out closes only the box, and the page stays, empty, with no way on (41p: End workout): `useOneByOne`. */
export function Modal({ children, ground, onGone, ...props }: ModalProps & { ground?: string; onGone?: (() => void) | undefined }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { visible, gone, place } = useOneByOne(props.visible !== false, onGone);
  return (
    // An iPhone shows a page over the app only the ways up it says it may be shown: on its side too, for the camera screen's
    // (53q-i). The app itself allows that only while the camera screen asks (modules/screen-turn), so every other page stays upright.
    <PhoneModal {...props} visible={visible} onDismiss={gone} supportedOrientations={BOTH_WAYS}>
      <View testID="modal-body" style={{ width, height: modalHeight(Dimensions.get("screen").height, height, insets.top + insets.bottom) }}>
        <Sides {...(ground !== undefined ? { ground } : props.transparent === true ? {} : { ground: colours.page })}>
          <OpenedFrom.Provider value={place}>{children}</OpenedFrom.Provider>
        </Sides>
      </View>
    </PhoneModal>
  );
}

/** The page or box a window was opened from: it hears when the window is up and when it has left, and says that it is closing
 *  itself. Null: the app itself. */
const OpenedFrom = createContext<{ hear: (window: string, up: boolean) => void; closing: boolean } | null>(null);
const NONE_OVER: ReadonlySet<string> = new Set();

/** Closes the windows of an iPhone one after the other: a page's boxes close with it, and it leaves as soon as they have left.
 *  Android's all leave at once. For a window that is not this file's own (setup's) as well: `visible` and `gone` (its
 *  `onDismiss`) are what the phone's window is given. */
export function useOneByOne(open: boolean, onGone?: () => void) {
  const iphone = Platform.OS === "ios";
  const under = useContext(OpenedFrom);
  const wanted = open && !(under?.closing ?? false);
  const [over, setOver] = useState(NONE_OVER);
  const hear = useCallback((window: string, up: boolean) => {
    setOver((was) => {
      if (was.has(window) === up) return was;
      return new Set(up ? [...was, window] : [...was].filter((id) => id !== window));
    });
  }, []);
  const closing = iphone && !wanted;
  const visible = wanted || (closing && over.size > 0);
  const gone = useGone(visible, onGone, iphone ? (under?.hear ?? null) : null);
  const place = useMemo(() => ({ hear, closing }), [hear, closing]);
  return { visible, gone, place };
}

const BOTH_WAYS: NonNullable<ModalProps["supportedOrientations"]> = ["portrait", "landscape"];

/** An iPhone says when a window has left; one that never says so is taken to have left after this long. */
const GONE_AT_MOST_MS = 800;

/** Calls `onGone` once each time the window has left the screen. An iPhone asked to close a window while one it opened is
 *  still up closes only the upper one and leaves the lower on the screen, so two are closed one after the other (44b's round
 *  one, H5). Android's leaves at once. */
function useGone(visible: boolean, onGone: (() => void) | undefined, hear: ((window: string, up: boolean) => void) | null): () => void {
  const id = useId();
  const up = useRef(false);
  const latest = useRef(onGone);
  latest.current = onGone;
  const gone = useCallback(() => {
    if (!up.current) return;
    up.current = false;
    hear?.(id, false);
    latest.current?.();
  }, [hear, id]);
  useEffect(() => {
    if (visible) {
      up.current = true;
      hear?.(id, true);
      return;
    }
    const timer = setTimeout(gone, Platform.OS === "ios" ? GONE_AT_MOST_MS : 0);
    return () => {
      clearTimeout(timer);
    };
  }, [visible, gone, hear, id]);
  // Taken off the page while it was up: an iPhone slides it away and says nothing more.
  useEffect(
    () => () => {
      if (up.current) setTimeout(() => hear?.(id, false), GONE_AT_MOST_MS);
    },
    [hear, id],
  );
  return gone;
}
