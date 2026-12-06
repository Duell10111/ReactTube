import {createNativeStackNavigator} from "@react-navigation/native-stack";

import LanguageSelectorScreen from "../components/settings/screens/LanguageSelector";
import PlaybackDiagnosticsScreen from "../components/settings/screens/PlaybackDiagnostics";
import PlayerResolutionSelectorScreen from "../components/settings/screens/PlayerResolutionSelector";
import PlayerTypeSelectorScreen from "../components/settings/screens/PlayerSelector";
import SettingsScreen from "../screens/SettingsScreen";

import ChannelSelectorScreen from "@/components/settings/screens/ChannelSelector";
import LoudnessNormalizationSelectorScreen from "@/components/settings/screens/LoudnessNormalizationSelector";
import SiriSettingsScreen from "@/components/settings/screens/SiriSettings";
import TrackingSelector from "@/components/settings/screens/TrackingSelector";
import UILanguageSelectorScreen from "@/components/settings/screens/UILanguageSelector";
import VideoQualitySelectorScreen from "@/components/settings/screens/VideoQualitySelector";
import {siriSupported} from "@/hooks/siri/useSiriSettings";

export type SettingsStackParamList = {
  Root: undefined;
  LanguageSelector: undefined;
  UILanguageSelector: undefined;
  PlayerSelector: undefined;
  PlayerResolutionSelector: undefined;
  VideoQualitySelector: undefined;
  TrackingSelector: undefined;
  LoudnessNormalizationSelector: undefined;
  PlaybackDiagnostics: undefined;
  ChannelSelector: undefined;
  SiriSettings: undefined;
};

const Stack = createNativeStackNavigator<SettingsStackParamList>();

export default function SettingsNavigator() {
  return (
    <Stack.Navigator screenOptions={{headerShown: false}}>
      <Stack.Screen name={"Root"} component={SettingsScreen} />
      <Stack.Screen
        name={"LanguageSelector"}
        component={LanguageSelectorScreen}
      />
      <Stack.Screen
        name={"UILanguageSelector"}
        component={UILanguageSelectorScreen}
      />
      <Stack.Screen
        name={"PlayerSelector"}
        component={PlayerTypeSelectorScreen}
      />
      <Stack.Screen
        name={"PlayerResolutionSelector"}
        component={PlayerResolutionSelectorScreen}
      />
      <Stack.Screen
        name={"VideoQualitySelector"}
        component={VideoQualitySelectorScreen}
      />
      <Stack.Screen name={"TrackingSelector"} component={TrackingSelector} />
      <Stack.Screen
        name={"LoudnessNormalizationSelector"}
        component={LoudnessNormalizationSelectorScreen}
      />
      <Stack.Screen
        name={"ChannelSelector"}
        component={ChannelSelectorScreen}
      />
      {siriSupported ? (
        <Stack.Screen name={"SiriSettings"} component={SiriSettingsScreen} />
      ) : null}
      <Stack.Screen
        name={"PlaybackDiagnostics"}
        component={PlaybackDiagnosticsScreen}
      />
    </Stack.Navigator>
  );
}
