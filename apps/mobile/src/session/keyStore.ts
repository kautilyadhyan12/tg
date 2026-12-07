import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { deviceKeyFrom } from "./deviceKey";
import type { KeyStore } from "./session";

const KEY = "session";

/** Android's Keystore and the iPhone's Keychain, never plain storage (CLAUDE.md §4). */
export const phoneKeyStore: KeyStore = {
  read: () => SecureStore.getItemAsync(KEY),
  write: (value) =>
    SecureStore.setItemAsync(KEY, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync(KEY),
};

/** A Sign out the server has not heard yet, under its own key (18b-i): a sign-in never writes over it. */
export const phoneOwedStore: KeyStore = {
  read: () => SecureStore.getItemAsync("sign-out-owed"),
  write: (value) =>
    SecureStore.setItemAsync("sign-out-owed", value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync("sign-out-owed"),
};

/** The code step a person left to fetch their code (12e): their address and when it went, never the code. */
export const phoneWaitingStore: KeyStore = {
  read: () => SecureStore.getItemAsync("sign-in-waiting"),
  write: (value) =>
    SecureStore.setItemAsync("sign-in-waiting", value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync("sign-in-waiting"),
};

/** Until when this phone shows only Before you start's sorry (14e-i): an instant, and nothing about the
 *  person who was turned away. Under its own key, so no sign-in or sign-out writes over it. */
export const phoneTurnedAwayStore: KeyStore = {
  read: () => SecureStore.getItemAsync("turned-away"),
  write: (value) =>
    SecureStore.setItemAsync("turned-away", value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync("turned-away"),
};

/** The phone's own key (12f), under its own key: no sign-in, sign-out or deleted account ever writes over it or clears
 *  it, so the same phone stays the same phone. Gone with the app on Android (the app keeps nothing in Android's backups). */
export const phoneDeviceKeyStore: KeyStore = {
  read: () => SecureStore.getItemAsync("device-key"),
  write: (value) =>
    SecureStore.setItemAsync("device-key", value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync("device-key"),
};

/** The phone's own key, made once from the phone's own secure random numbers. */
export const phoneDeviceKey = deviceKeyFrom(phoneDeviceKeyStore, (count) => Crypto.getRandomBytesAsync(count));
