import {ScrollView, StyleSheet} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import SettingsSection from "../SettingsSection";
import {SponsorBlockCategories, SponsorBlockSwitch} from "../SponsorBlockItems";
import {parsePlayerType} from "./PlayerSelector";

import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {isSponsorBlockEnabled} from "@/utils/sponsorBlockModel";

/** Turns SponsorBlock on or off and picks what happens to each segment type. */
export default function SponsorBlockSettingsScreen() {
  const {appSettings} = useAppData();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const insets = useSafeAreaInsets();
  const enabled = isSponsorBlockEnabled(appSettings);

  const hint = (text: string) => (
    <AppText
      color={"textSecondary"}
      numberOfLines={0}
      style={{margin: theme.spacing.xl}}>
      {text}
    </AppText>
  );

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        {paddingBottom: insets.bottom + 20},
      ]}
      style={{backgroundColor: theme.colors.background}}>
      <SettingsSection sectionTitle={t("settings.sponsorBlock")}>
        <SponsorBlockSwitch />
      </SettingsSection>
      {parsePlayerType(appSettings).key === "native"
        ? hint(t("settings.sponsorBlock.nativePlayer"))
        : null}
      {enabled ? (
        <SettingsSection sectionTitle={t("settings.sponsorBlock.categories")}>
          <SponsorBlockCategories descriptions />
        </SettingsSection>
      ) : null}
      {hint(t("settings.sponsorBlock.hint"))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 20,
  },
});
