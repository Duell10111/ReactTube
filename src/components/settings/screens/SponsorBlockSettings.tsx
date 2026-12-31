import {ScrollView, StyleSheet} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {SettingsToggleItem} from "../SettingsItem";
import SettingsSection from "../SettingsSection";
import {parsePlayerType} from "./PlayerSelector";

import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {
  cycleSponsorBlockCategory,
  isSponsorBlockEnabled,
  SPONSOR_BLOCK_CATEGORIES,
  sponsorBlockMode,
  type SponsorBlockMode,
} from "@/utils/sponsorBlockModel";

const modeIcons = {
  off: "square",
  auto: "check-square",
  ask: "help-circle",
} as const satisfies Record<SponsorBlockMode, string>;

/** Turns SponsorBlock on or off and picks what happens to each segment type. */
export default function SponsorBlockSettingsScreen() {
  const {appSettings, updateSettings} = useAppData();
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
        <SettingsToggleItem
          label={t("settings.sponsorBlock.enabled")}
          selected={enabled}
          onPress={() => updateSettings({sponsorBlockEnabled: !enabled})}
        />
      </SettingsSection>
      {parsePlayerType(appSettings).key === "native"
        ? hint(t("settings.sponsorBlock.nativePlayer"))
        : null}
      {enabled ? (
        <SettingsSection sectionTitle={t("settings.sponsorBlock.categories")}>
          {SPONSOR_BLOCK_CATEGORIES.map(category => {
            const mode = sponsorBlockMode(appSettings, category);
            return (
              <SettingsToggleItem
                key={category}
                label={t(`sponsorBlock.category.${category}`)}
                subtitle={t(`sponsorBlock.category.${category}.description`)}
                selected={mode !== "off"}
                value={t(`sponsorBlock.mode.${mode}`)}
                iconName={modeIcons[mode]}
                onPress={() =>
                  updateSettings({
                    sponsorBlockCategories: cycleSponsorBlockCategory(
                      appSettings,
                      category,
                    ),
                  })
                }
              />
            );
          })}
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
