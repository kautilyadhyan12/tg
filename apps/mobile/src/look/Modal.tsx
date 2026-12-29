import { useCallback, useEffect, useRef } from "react";
import { Dimensions, Modal as PhoneModal, Platform, useWindowDimensions, View, type ModalProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours } from "./colours";
import { Sides } from "./Sides";
import { modalHeight } from "./sizing";

/** A page or a box over the app. Android keeps one at the size it opened at when a folding phone opens, so what is in it
 *  is given the current size; nothing in it is drawn afresh, so nothing a person is doing is lost. What is in it stays clear
 *  of what the phone keeps at its sides (`Sides`, 41j-i); a page's strip there is the page's colour, never the white an
 *  iPhone puts behind a page that is not see-through, and a box that dims the page dims the strip too (its `ground`).
 *  `onGone`: once it has left the screen, for what must wait for that. */
export function Modal({ children, ground, onGone, ...props }: ModalProps & { ground?: string; onGone?: (() => void) | undefined }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const gone = useGone(props.visible !== false, onGone);
  return (
    // An iPhone shows a page over the app only the ways up it says it may be shown: on its side too, for the camera screen's
    // (53q-i). The app itself allows that only while the camera screen asks (modules/screen-turn), so every other page stays upright.
    <PhoneModal {...props} onDismiss={gone} supportedOrientations={BOTH_WAYS}>
      <View testID="modal-body" style={{ width, height: modalHeight(Dimensions.get("screen").height, height, insets.top + insets.bottom) }}>
        <Sides {...(ground !== undefined ? { ground } : props.transparent === true ? {} : { ground: colours.page })}>{children}</Sides>
      </View>
    </PhoneModal>
  );
}

const BOTH_WAYS: NonNullable<ModalProps["supportedOrientations"]> = ["portrait", "landscape"];

/** An iPhone says when a window has left; one that never says so is taken to have left after this long. */
const GONE_AT_MOST_MS = 800;

/** Calls `onGone` once each time the window has left the screen. An iPhone asked to close a window while one it opened is
 *  still up closes only the upper one and leaves the lower on the screen, so two are closed one after the other (44b's round
 *  one, H5). Android's leaves at once. */
function useGone(visible: boolean, onGone: (() => void) | undefined): () => void {
  const up = useRef(false);
  const latest = useRef(onGone);
  latest.current = onGone;
  const gone = useCallback(() => {
    if (!up.current) return;
    up.current = false;
    latest.current?.();
  }, []);
  useEffect(() => {
    if (visible) {
      up.current = true;
      return;
    }
    const timer = setTimeout(gone, Platform.OS === "ios" ? GONE_AT_MOST_MS : 0);
    return () => {
      clearTimeout(timer);
    };
  }, [visible, gone]);
  return gone;
}
