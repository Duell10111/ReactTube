import {createNativeStackNavigator} from "@react-navigation/native-stack";
import {Platform} from "react-native";

import LanguageSelectorScreen from "../components/settings/screens/LanguageSelector";
import PlaybackDiagnosticsScreen from "../components/settings/screens/PlaybackDiagnostics";
import PlayerResolutionSelectorScreen from "../components/settings/screens/PlayerResolutionSelector";
import PlayerTypeSelectorScreen from "../components/settings/screens/PlayerSelector";
import SettingsScreen from "../screens/SettingsScreen";

import ChannelSelectorScreen from "@/components/settings/screens/ChannelSelector";
import DownloadSettingsScreen from "@/components/settings/screens/DownloadSettings";
import LaunchAccountSelectorScreen from "@/components/settings/screens/LaunchAccountSelector";
import LoudnessNormalizationSelectorScreen from "@/components/settings/screens/LoudnessNormalizationSelector";
import NewVideoNotificationSettingsScreen from "@/components/settings/screens/NewVideoNotificationSettings";
import SiriSettingsScreen from "@/components/settings/screens/SiriSettings";
import SponsorBlockSettingsScreen from "@/components/settings/screens/SponsorBlockSettings";
import TrackingSelector from "@/components/settings/screens/TrackingSelector";
import UILanguageSelectorScreen from "@/components/settings/screens/UILanguageSelector";
import VideoQualitySelectorScreen from "@/components/settings/screens/VideoQualitySelector";
import {siriSupported} from "@/hooks/siri/useSiriSettings";
import {useTranslation} from "@/localization";
import {newVideoNotificationsSupported} from "@/notifications/newVideoNotifications";
import {AppIconButton} from "@/ui/components";

export type SettingsStackParamList = {
  Root: undefined;
  LanguageSelector: undefined;
  UILanguageSelector: undefined;
  PlayerSelector: undefined;
  PlayerResolutionSelector: undefined;
  VideoQualitySelector: undefined;
  TrackingSelector: undefined;
  SponsorBlockSettings: undefined;
  LoudnessNormalizationSelector: undefined;
  PlaybackDiagnostics: undefined;
  ChannelSelector: undefined;
  LaunchAccountSelector: undefined;
  SiriSettings: undefined;
  DownloadSettings: undefined;
  NewVideoNotificationSettings: undefined;
};

const Stack = createNativeStackNavigator<SettingsStackParamList>();

export default function SettingsNavigator() {
  const {t} = useTranslation();

  return (
    // Touch devices get the header from this nested stack, so its back button
    // pops a sub-setting instead of closing the whole settings stack. TV has
    // no headers and goes back with the remote.
    <Stack.Navigator screenOptions={{headerShown: !Platform.isTV}}>
      <Stack.Screen
        name={"Root"}
        component={SettingsScreen}
        options={({navigation}) => ({
          title: t("navigation.settings"),
          // The first screen of this nested stack has nothing to pop, so
          // the header needs its own button to leave the settings.
          headerLeft: () => (
            <AppIconButton
              accessibilityLabel={t("common.back")}
              icon={Platform.OS === "ios" ? "arrow-back-ios-new" : "arrow-back"}
              onPress={() => navigation.getParent()?.goBack()}
            />
          ),
        })}
      />
      <Stack.Screen
        name={"LanguageSelector"}
        component={LanguageSelectorScreen}
        options={{title: t("settings.contentLanguage")}}
      />
      <Stack.Screen
        name={"UILanguageSelector"}
        component={UILanguageSelectorScreen}
        options={{title: t("settings.uiLanguage")}}
      />
      <Stack.Screen
        name={"PlayerSelector"}
        component={PlayerTypeSelectorScreen}
        options={{title: t("settings.videoPlayer")}}
      />
      <Stack.Screen
        name={"PlayerResolutionSelector"}
        component={PlayerResolutionSelectorScreen}
        options={{title: t("settings.playbackSource")}}
      />
      <Stack.Screen
        name={"VideoQualitySelector"}
        component={VideoQualitySelectorScreen}
        options={{title: t("settings.videoQuality")}}
      />
      <Stack.Screen
        name={"TrackingSelector"}
        component={TrackingSelector}
        options={{title: t("settings.historyEnabled")}}
      />
      <Stack.Screen
        name={"SponsorBlockSettings"}
        component={SponsorBlockSettingsScreen}
        options={{title: t("settings.sponsorBlock")}}
      />
      <Stack.Screen
        name={"LoudnessNormalizationSelector"}
        component={LoudnessNormalizationSelectorScreen}
        options={{title: t("settings.loudnessNormalization")}}
      />
      <Stack.Screen
        name={"ChannelSelector"}
        component={ChannelSelectorScreen}
        options={{title: t("settings.channel")}}
      />
      {Platform.isTV ? (
        <Stack.Screen
          name={"LaunchAccountSelector"}
          component={LaunchAccountSelectorScreen}
          options={{title: t("settings.launchAccount")}}
        />
      ) : null}
      {!Platform.isTV ? (
        <Stack.Screen
          name={"DownloadSettings"}
          component={DownloadSettingsScreen}
          options={{title: t("settings.downloads")}}
        />
      ) : null}
      {newVideoNotificationsSupported ? (
        <Stack.Screen
          name={"NewVideoNotificationSettings"}
          component={NewVideoNotificationSettingsScreen}
          options={{title: t("settings.newVideos")}}
        />
      ) : null}
      {siriSupported ? (
        <Stack.Screen
          name={"SiriSettings"}
          component={SiriSettingsScreen}
          options={{title: t("settings.siri")}}
        />
      ) : null}
      <Stack.Screen
        name={"PlaybackDiagnostics"}
        component={PlaybackDiagnosticsScreen}
        options={{title: t("settings.playbackDiagnostics")}}
      />
    </Stack.Navigator>
  );
}
