import {useCallback, useState} from "react";
import {Platform, Settings} from "react-native";
import {createMMKV} from "react-native-mmkv";

// TODO: Add concrete Android implementation

const storage = createMMKV({
  id: "settings-storage",
});

/** Reads stored settings outside of React; components use `useSettings`. */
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

function setSettings<T>(settingsKey: string, settings: Partial<T>) {
  const curSettings = readSettings<T>(settingsKey);
  const newValue = {
    ...curSettings,
    ...settings,
  };
  if (Platform.OS === "android") {
    storage.set(settingsKey, JSON.stringify(newValue));
    return;
  }

  Settings.set({
    [settingsKey]: JSON.stringify(newValue),
  });
}

export function useSettings<T>(settingsKey: string, defaultValue: T) {
  const [settings, setSettingState] = useState<T>(
    readSettings<T>(settingsKey) ?? defaultValue,
  );

  const updateSettings = useCallback(
    (data: Partial<T>) => {
      setSettings(settingsKey, data);
      const update = readSettings<T>(settingsKey);
      if (update) {
        setSettingState(update);
      }
    },
    [settingsKey],
  );

  const clearAll = useCallback(() => {
    setSettings<T>(settingsKey, defaultValue);
  }, [settingsKey, defaultValue]);

  return {
    settings,
    updateSettings,
    clearAll,
  };
}
