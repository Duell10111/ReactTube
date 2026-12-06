import {StyleSheet} from "react-native";

import {SettingsSelectorItem} from "../SettingsItem";
import SettingsSection from "../SettingsSection";

import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {
  parseVideoQuality,
  videoQualityLabel,
  videoQualityOptions,
} from "@/utils/VideoQuality";

export default function VideoQualitySelectorScreen() {
  const {appSettings, updateSettings} = useAppData();
  const selected = parseVideoQuality(appSettings);
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <SettingsSection
      style={[styles.container, {backgroundColor: theme.colors.background}]}
      sectionTitle={t("settings.videoQuality")}>
      {videoQualityOptions.map(quality => {
        const label = videoQualityLabel(quality);
        return (
          <SettingsSelectorItem
            key={quality}
            label={t(label.key, label.values)}
            selected={selected === quality}
            onPress={() => updateSettings({videoQuality: quality})}
          />
        );
      })}
      <AppText color={"textSecondary"} style={{margin: theme.spacing.xl}}>
        {t("settings.videoQuality.hint")}
      </AppText>
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 20,
  },
});
