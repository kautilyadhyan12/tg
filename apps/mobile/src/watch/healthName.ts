// The phone's own place for health records, by its maker's name (ROADMAP Stage 5 item 41b-ii): Google Health Connect on
// Android, Apple Health on an iPhone, whose reading item 41f builds. An iPhone never names Android's.
import { Platform } from "react-native";
import { HEALTH_CONNECT } from "@app/shared";

/** Apple's own name for the iPhone's health records (its Health app). */
export const APPLE_HEALTH = "Apple Health";

/** What this phone's health records are called. */
export const healthStoreName = (os: string = Platform.OS): string => (os === "ios" ? APPLE_HEALTH : HEALTH_CONNECT);
