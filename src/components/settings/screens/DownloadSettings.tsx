import {Alert, ScrollView, StyleSheet} from "react-native";

import {SettingsButton, SettingsSelectorItem} from "../SettingsItem";
import SettingsSection from "../SettingsSection";

import {useAppData} from "@/context/AppDataContext";
import {deleteAllVideoDownloads} from "@/downloader/DBData";
import {rememberedDownloadQuality} from "@/downloader/videoDownloadModel";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {VIDEO_QUALITY_HEIGHTS} from "@/utils/VideoQuality";

/** Video download settings (phone and tablet; TV has no downloads). */
export default function DownloadSettingsScreen() {
  const {appSettings, updateSettings} = useAppData();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const selected = rememberedDownloadQuality(appSettings.downloadQuality);

  const confirmDeleteAll = () =>
    Alert.alert(
      t("settings.downloads.deleteAll.title"),
      t("settings.downloads.deleteAll.message"),
      [
        {text: t("common.cancel"), style: "cancel"},
        {
          text: t("settings.downloads.deleteAll.confirm"),
          style: "destructive",
          onPress: () => {
            deleteAllVideoDownloads()
              .then(() =>
                showMessage({
                  type: "success",
                  message: t("settings.downloads.deleteAll.done"),
                }),
              )
              .catch(error =>
                showMessage({
                  type: "warning",
                  message: String(error?.message ?? error),
                }),
              );
          },
        },
      ],
    );

  return (
    <ScrollView
      style={[styles.container, {backgroundColor: theme.colors.background}]}>
      <SettingsSection sectionTitle={t("settings.downloadQuality")}>
        <SettingsSelectorItem
          label={t("settings.downloadQuality.ask")}
          selected={selected === undefined}
          onPress={() => updateSettings({downloadQuality: "ask"})}
        />
        {VIDEO_QUALITY_HEIGHTS.map(tier => (
          <SettingsSelectorItem
            key={tier}
            label={t("downloads.sheet.quality", {tier})}
            selected={selected === tier}
            onPress={() => updateSettings({downloadQuality: tier})}
          />
        ))}
        <AppText color={"textSecondary"} style={{margin: theme.spacing.xl}}>
          {t("settings.downloadQuality.hint")}
        </AppText>
      </SettingsSection>
      <SettingsSection sectionTitle={t("settings.downloads")}>
        <SettingsButton
          label={t("settings.downloads.deleteAll")}
          onPress={confirmDeleteAll}
        />
        <AppText color={"textSecondary"} style={{margin: theme.spacing.xl}}>
          {t("downloads.foregroundOnly")}
        </AppText>
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 20,
  },
});
