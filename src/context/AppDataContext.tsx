import React, {createContext, useCallback, useContext, useState} from "react";
import {createMMKV} from "react-native-mmkv";

import type {UILanguage} from "@/localization/types";
import type {PlayerResolutionType} from "@/utils/PlayerResolution";
import type {VideoQuality} from "@/utils/VideoQuality";
import type {LaunchAccount} from "@/utils/accountStore";
import type {LoudnessNormalizationMode} from "@/utils/music/LoudnessNormalization";
import type {SponsorBlockCategoryModes} from "@/utils/sponsorBlockModel";

const storage = createMMKV({id: "settings"});

const settingsKey = "appSettings";

export interface AppSettings {
  vlcEnabled?: boolean;
  ownOverlayEnabled?: boolean;
  playerResolutionType?: PlayerResolutionType;
  /**
   * Pinned video quality tier (e.g. 1080), or "auto" / unset for adaptive
   * quality. Independent of `playerResolutionType`, which picks the playback
   * source. See `src/utils/VideoQuality.ts`.
   */
  videoQuality?: VideoQuality;
  /**
   * Quality tier video downloads start with right away, or "ask" / unset to
   * show the quality sheet each time.
   */
  downloadQuality?: number | "ask";
  hlsEnabled?: boolean;
  localHlsEnabled?: boolean;
  /**
   * Offers AV1 in the custom manifest (plan phase 2c).
   *
   * YouTube only supplies avc1 up to 1080p, so AV1 is needed for 1440p/2160p.
   * Hardware decoding starts with Apple TV 4K (3rd generation). On devices
   * without a decoder, playback stalls silently instead of reporting an error.
   * Keep this disabled until the user explicitly enables it.
   */
  av1Enabled?: boolean;
  /**
   * Fetches segments over SABR (plan phase 6).
   *
   * Experimental, and only `VISIONOS` and `IOS` are served by the SABR endpoint
   * at all. Playing the segments needs the local segment server from phase 6.5;
   * until that exists, playback falls back to the generated manifest on its own.
   */
  sabrEnabled?: boolean;
  languageSelected?: string;
  uiLanguage?: UILanguage;
  trackingEnabled?: boolean;
  /**
   * Whether the phone/tablet overlay player starts the next video on its own
   * once a video ends. Unset means on, as in the YouTube app.
   */
  autoplayEnabled?: boolean;
  /** Whether SponsorBlock skips segments. Unset means on. */
  sponsorBlockEnabled?: boolean;
  /**
   * What happens to each SponsorBlock category. Unset categories use the
   * defaults in `src/utils/sponsorBlockModel.ts`.
   */
  sponsorBlockCategories?: SponsorBlockCategoryModes;
  /** Whether subtitles are shown, remembered across videos. */
  subtitlesEnabled?: boolean;
  /**
   * The subtitle language last chosen in the player. Separate from both the
   * YouTube content language and the UI language.
   */
  subtitleLanguage?: string;
  /**
   * Music loudness normalization from YouTube loudness metadata, see
   * `LoudnessNormalizationMode`. Unset means the default mode.
   */
  musicLoudnessNormalization?: LoudnessNormalizationMode;
  /**
   * Siri media playback ("Hey Siri, play … in ReactTube"), iOS only. Opt-in;
   * mirrored into the app group for the intents extension.
   */
  siriPlaybackEnabled?: boolean;
  /** Donates played tracks to Siri. Opt-in; donations stay on the device. */
  siriDonationsEnabled?: boolean;
  /**
   * Notifies about new videos of subscribed channels (phone and tablet).
   * Opt-in, because it needs a permission and checks in the background.
   */
  newVideoNotificationsEnabled?: boolean;
  /**
   * Which account a TV starts with when several are stored. Unset means
   * asking; otherwise "last" or an account id, see `LaunchAccount`.
   */
  launchAccount?: LaunchAccount;
  /** Sort order of the download list in the Apple Watch screen. */
  watchLibraryDownloadSort?: "added" | "name" | "size";
}

interface AppDataContext {
  appSettings: AppSettings;
  updateSettings: (settings: Partial<AppSettings>) => void;
}

// @ts-ignore
const defaultContext: AppDataContext = {
  appSettings: {},
  updateSettings: () => {},
};

const context = createContext<AppDataContext>(defaultContext);

// TODO: Add concrete implementation for Android

/** The stored settings, for code that runs without the React tree. */
export function getSettings() {
  // if (Platform.OS === "android") {
  //   return undefined;
  // }

  const value = storage.getString(settingsKey);
  if (value && typeof value === "string") {
    return JSON.parse(value) as AppSettings;
  }
  return undefined;
}

function setSettings(settings: Partial<AppSettings>) {
  // if (Platform.OS === "android") {
  //   return;
  // }

  const curSettings = getSettings();
  const newValue: AppSettings = {
    ...curSettings,
    ...settings,
  };
  storage.set(settingsKey, JSON.stringify(newValue));
}

interface Props {
  children: React.ReactNode;
}

export default function AppDataContextProvider({children}: Props) {
  const [settings, setSettingState] = useState<AppSettings>(
    getSettings() ?? {},
  );

  const updateSettings = useCallback((data: Partial<AppSettings>) => {
    setSettings(data);
    const update = getSettings();
    if (update) {
      setSettingState(update);
    }
  }, []);

  const value: AppDataContext = {
    appSettings: settings,
    updateSettings,
  };

  console.log("App Data rerender!");

  return <context.Provider children={children} value={value} />;
}

export function useAppData() {
  return useContext(context);
}
