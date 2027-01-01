import {Platform, Settings} from "react-native";
import {createMMKV} from "react-native-mmkv";

// TODO: Add concrete Android implementation

const storage = createMMKV({
  id: "settings-storage",
});

/** Reads settings that are stored as one JSON value. */
export function readSettings<T>(settingsKey: string) {
  if (Platform.OS === "android") {
    const value = storage.getString(settingsKey);
    if (value && typeof value === "string") {
      return JSON.parse(value) as T;
    }
    return undefined;
  }

  const value = Settings.get(settingsKey);
  if (value && typeof value === "string") {
    return JSON.parse(value) as T;
  }
  return undefined;
}

/** Replaces the stored settings as a whole. */
export function writeSettings<T>(settingsKey: string, value: T) {
  if (Platform.OS === "android") {
    storage.set(settingsKey, JSON.stringify(value));
    return;
  }

  Settings.set({
    [settingsKey]: JSON.stringify(value),
  });
}
