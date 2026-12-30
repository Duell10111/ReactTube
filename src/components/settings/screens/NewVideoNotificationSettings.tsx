import * as Linking from "expo-linking";
import {StyleSheet} from "react-native";
import {Switch} from "react-native-paper";

import {SettingsButton} from "../SettingsItem";
import SettingsSection from "../SettingsSection";

import useNewVideoNotificationSettings from "@/hooks/general/useNewVideoNotificationSettings";
import {useTranslation} from "@/localization";
import {AppListItem, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

export default function NewVideoNotificationSettings() {
  const {enabled, busy, setEnabled, problem} =
    useNewVideoNotificationSettings();
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <SettingsSection
      style={[styles.container, {backgroundColor: theme.colors.background}]}
      sectionTitle={t("settings.newVideos")}>
      <AppListItem
        disabled={busy}
        onPress={() => setEnabled(!enabled)}
        title={t("settings.newVideos.enable")}
        trailing={
          <Switch disabled={busy} onValueChange={setEnabled} value={enabled} />
        }
      />
      <AppText
        color={"textSecondary"}
        numberOfLines={0}
        style={styles.hint}
        variant={"bodySmall"}>
        {t("settings.newVideos.hint")}
      </AppText>
      {problem ? (
        <AppText
          color={"error"}
          numberOfLines={0}
          style={styles.hint}
          variant={"bodySmall"}>
          {t(`settings.newVideos.${problem}`)}
        </AppText>
      ) : null}
      {problem === "denied" || problem === "restricted" ? (
        <SettingsButton
          label={t("settings.newVideos.openSettings")}
          onPress={() => Linking.openSettings()}
        />
      ) : null}
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 20,
  },
  hint: {
    marginTop: 6,
    paddingHorizontal: 16,
  },
});
