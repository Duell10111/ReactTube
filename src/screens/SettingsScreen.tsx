import {CompositeScreenProps} from "@react-navigation/native";
import {NativeStackScreenProps} from "@react-navigation/native-stack";
import * as Linking from "expo-linking";
import React, {useCallback} from "react";
import {Alert, Platform, ScrollView, StyleSheet} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import SettingsItem, {
  SettingsButton,
} from "../components/settings/SettingsItem";
import SettingsSection from "../components/settings/SettingsSection";
import {useLaunchAccountLabel} from "../components/settings/screens/LaunchAccountSelector";
import {getLoudnessNormalizationLabel} from "../components/settings/screens/LoudnessNormalizationSelector";
import {getPlayerResolutionLabel} from "../components/settings/screens/PlayerResolutionSelector";
import {getPlayerTypeLabel} from "../components/settings/screens/PlayerSelector";
import {useAppData} from "../context/AppDataContext";
import {RootStackParamList} from "../navigation/RootStackNavigator";
import {SettingsStackParamList} from "../navigation/SettingsNavigator";
import {parseLanguage} from "../utils/YTLanguages";

import {useAccountContext} from "@/context/AccountContext";
import {siriSupported} from "@/hooks/siri/useSiriSettings";
import {useTranslation} from "@/localization";
import {newVideoNotificationsSupported} from "@/notifications/newVideoNotifications";
import {useAppTheme} from "@/ui/theme";
import {parseVideoQuality, videoQualityLabel} from "@/utils/VideoQuality";
import {activeSponsorBlockCategories} from "@/utils/sponsorBlockModel";

type Props = CompositeScreenProps<
  NativeStackScreenProps<SettingsStackParamList, "Root">,
  NativeStackScreenProps<RootStackParamList, "SettingsScreen">
>;

export default function SettingsScreen({navigation}: Props) {
  const {appSettings} = useAppData();
  const {accounts, activeAccount, activeChannelName, clearAllData, signedIn} =
    useAccountContext();
  const launchAccountLabel = useLaunchAccountLabel();
  const {language, t} = useTranslation();
  const {theme} = useAppTheme();
  const insets = useSafeAreaInsets();
  const qualityLabel = videoQualityLabel(parseVideoQuality(appSettings), {
    short: true,
  });

  const sponsorBlockCount = activeSponsorBlockCategories(appSettings).length;

  const navigate = useCallback<(typeof navigation)["navigate"]>(
    (args: any) => {
      if (Platform.isTV) {
        return navigation.navigate(args);
      } else {
        // @ts-ignore
        return navigation.navigate("SettingsScreen", {screen: args});
      }
    },
    [navigation],
  );

  const confirmClearAll = () => {
    Alert.alert(t("settings.clearAll.title"), t("settings.clearAll.message"), [
      {text: t("common.cancel"), style: "cancel"},
      {text: t("common.remove"), style: "destructive", onPress: clearAllData},
    ]);
  };

  return (
    // The list outgrew small phones, so it scrolls; the bottom inset keeps
    // the last buttons clear of the home indicator.
    <ScrollView
      contentContainerStyle={{paddingBottom: insets.bottom + 16}}
      style={styles.containerStyle}>
      <SettingsSection sectionTitle={t("settings.general")}>
        <SettingsItem
          icon={"globe"}
          iconBackground={theme.colors.brand}
          label={t("settings.uiLanguage")}
          value={t(
            language === "en"
              ? "settings.language.english"
              : "settings.language.german",
          )}
          onPress={() => navigate("UILanguageSelector")}
        />
        <SettingsItem
          icon={"globe"}
          iconBackground={theme.colors.warning}
          label={t("settings.contentLanguage")}
          value={parseLanguage(appSettings).label}
          onPress={() => navigate("LanguageSelector")}
        />
        <SettingsItem
          icon={"globe"}
          iconBackground={theme.colors.brand}
          label={t("settings.videoPlayer")}
          value={t(getPlayerTypeLabel(appSettings))}
          onPress={() => navigate("PlayerSelector")}
        />
        <SettingsItem
          icon={"globe"}
          iconBackground={theme.colors.warning}
          label={t("settings.playbackSource")}
          value={t(getPlayerResolutionLabel(appSettings))}
          onPress={() => navigate("PlayerResolutionSelector")}
        />
        <SettingsItem
          icon={"globe"}
          iconBackground={theme.colors.warning}
          label={t("settings.videoQuality")}
          value={t(qualityLabel.key, qualityLabel.values)}
          onPress={() => navigate("VideoQualitySelector")}
        />
        <SettingsItem
          icon={"globe"}
          iconBackground={theme.colors.warning}
          label={t("settings.historyEnabled")}
          value={t(
            appSettings.trackingEnabled
              ? "settings.value.true"
              : "settings.value.false",
          )}
          onPress={() => navigate("TrackingSelector")}
        />
        <SettingsItem
          icon={"skip-forward"}
          iconBackground={theme.colors.success}
          label={t("settings.sponsorBlock")}
          value={
            sponsorBlockCount > 0
              ? t("settings.sponsorBlock.activeCount", {
                  count: sponsorBlockCount,
                })
              : t("settings.value.false")
          }
          onPress={() => navigate("SponsorBlockSettings")}
        />
        {!Platform.isTV ? (
          <SettingsItem
            icon={"download"}
            iconBackground={theme.colors.success}
            label={t("settings.downloads")}
            value={
              typeof appSettings.downloadQuality === "number"
                ? t("downloads.sheet.quality", {
                    tier: appSettings.downloadQuality,
                  })
                : t("settings.downloadQuality.ask")
            }
            onPress={() => navigate("DownloadSettings")}
          />
        ) : null}
        {newVideoNotificationsSupported ? (
          <SettingsItem
            icon={"bell"}
            iconBackground={theme.colors.brand}
            label={t("settings.newVideos")}
            value={t(
              appSettings.newVideoNotificationsEnabled
                ? "settings.value.true"
                : "settings.value.false",
            )}
            onPress={() => navigate("NewVideoNotificationSettings")}
          />
        ) : null}
        <SettingsItem
          icon={"volume-2"}
          iconBackground={theme.colors.success}
          label={t("settings.loudnessNormalization")}
          value={t(getLoudnessNormalizationLabel(appSettings))}
          onPress={() => navigate("LoudnessNormalizationSelector")}
        />
        {siriSupported ? (
          <SettingsItem
            icon={"mic"}
            iconBackground={theme.colors.brand}
            label={t("settings.siri")}
            value={t(
              appSettings.siriPlaybackEnabled
                ? "settings.value.true"
                : "settings.value.false",
            )}
            onPress={() => navigate("SiriSettings")}
          />
        ) : null}
        <SettingsItem
          icon={"users"}
          iconBackground={theme.colors.success}
          label={t("accounts.title")}
          value={
            signedIn
              ? (activeAccount?.name ?? t("accounts.unnamed"))
              : t("you.signedOut.title")
          }
          onPress={() => navigation.getParent()?.navigate("LoginScreen")}
        />
        {Platform.isTV && accounts.length > 1 ? (
          <SettingsItem
            icon={"log-in"}
            iconBackground={theme.colors.warning}
            label={t("settings.launchAccount")}
            value={launchAccountLabel}
            onPress={() => navigate("LaunchAccountSelector")}
          />
        ) : null}
        {/* Android never opens YouTube links in another app on its own: the
         * user has to allow the addresses on the app's system settings page. */}
        {Platform.OS === "android" && !Platform.isTV ? (
          <SettingsItem
            icon={"link"}
            iconBackground={theme.colors.brand}
            label={t("settings.openLinks")}
            value={t("settings.openLinks.value")}
            onPress={() => {
              Linking.openSettings().catch(console.warn);
            }}
          />
        ) : null}
        {signedIn ? (
          <SettingsItem
            icon={"user"}
            iconBackground={theme.colors.brand}
            label={t("settings.channel")}
            value={activeChannelName ?? t("settings.channel.primaryAccount")}
            onPress={() => navigate("ChannelSelector")}
          />
        ) : null}
        <SettingsItem
          icon={"activity"}
          iconBackground={theme.colors.success}
          label={t("settings.playbackDiagnostics")}
          value={""}
          onPress={() => navigate("PlaybackDiagnostics")}
        />
        <SettingsButton
          label={t("settings.clearAll")}
          onPress={confirmClearAll}
        />
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  containerStyle: {
    flex: 1,
  },
  checkBoxStyle: {
    flex: 1,
  },
});
