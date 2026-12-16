import * as AppleAuthentication from "expo-apple-authentication";
import { StyleSheet, View } from "react-native";

// Apple's own "Continue with Apple" button (41k-i), as Apple's design rules ask of an app that offers Sign in with Apple:
// Apple draws it, white on the sign-in box, the same height as the app's own buttons and round at its ends like them.
// While another way in is away it is dimmed and takes no press.

const HEIGHT = 52;

export function AppleButton({ waiting, onPress }: { waiting: boolean; onPress: () => void }) {
  return (
    <View style={[styles.holder, waiting ? styles.waiting : null]} pointerEvents={waiting ? "none" : "auto"}>
      <AppleAuthentication.AppleAuthenticationButton
        testID="continue-with-apple"
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={HEIGHT / 2}
        style={styles.button}
        onPress={onPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  holder: { alignSelf: "stretch" },
  waiting: { opacity: 0.5 },
  button: { height: HEIGHT, alignSelf: "stretch" },
});
