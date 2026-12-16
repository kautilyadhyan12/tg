import { Dimensions, Modal as PhoneModal, useWindowDimensions, View, type ModalProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colours } from "./colours";
import { Sides } from "./Sides";
import { modalHeight } from "./sizing";

/** A page or a box over the app. Android keeps one at the size it opened at when a folding phone opens, so what is in it
 *  is given the current size; nothing in it is drawn afresh, so nothing a person is doing is lost. What is in it stays clear
 *  of what the phone keeps at its sides (`Sides`, 41j-i); a page's strip there is the page's colour, never the white an
 *  iPhone puts behind a page that is not see-through, and a box that dims the page dims the strip too (its `ground`). */
export function Modal({ children, ground, ...props }: ModalProps & { ground?: string }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return (
    <PhoneModal {...props}>
      <View testID="modal-body" style={{ width, height: modalHeight(Dimensions.get("screen").height, height, insets.top + insets.bottom) }}>
        <Sides {...(ground !== undefined ? { ground } : props.transparent === true ? {} : { ground: colours.page })}>{children}</Sides>
      </View>
    </PhoneModal>
  );
}
