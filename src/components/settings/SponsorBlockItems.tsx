import {StyleSheet, View} from "react-native";

import {SettingsToggleItem} from "./SettingsItem";

import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {
  cycleSponsorBlockCategory,
  isSponsorBlockEnabled,
  SPONSOR_BLOCK_CATEGORIES,
  SPONSOR_BLOCK_COLORS,
  sponsorBlockMode,
  type SponsorBlockMode,
} from "@/utils/sponsorBlockModel";

const modeIcons = {
  off: "square",
  auto: "check-square",
  ask: "help-circle",
} as const satisfies Record<SponsorBlockMode, string>;

/** The main SponsorBlock switch, for the settings and the player menus. */
export function SponsorBlockSwitch() {
  const {appSettings, updateSettings} = useAppData();
  const {t} = useTranslation();
  const enabled = isSponsorBlockEnabled(appSettings);

  return (
    <SettingsToggleItem
      label={t("settings.sponsorBlock.enabled")}
      selected={enabled}
      onPress={() => updateSettings({sponsorBlockEnabled: !enabled})}
    />
  );
}

/**
 * One row per segment type; a press moves it on to its next mode. The dot has
 * the colour of the type on the seek bar.
 */
export function SponsorBlockCategories({
  descriptions,
}: {
  /** Explain the types; the narrow player menus leave that out. */
  descriptions?: boolean;
}) {
  const {appSettings, updateSettings} = useAppData();
  const {t} = useTranslation();

  if (!isSponsorBlockEnabled(appSettings)) {
    return null;
  }
  return SPONSOR_BLOCK_CATEGORIES.map(category => {
    const mode = sponsorBlockMode(appSettings, category);
    return (
      <SettingsToggleItem
        key={category}
        label={t(`sponsorBlock.category.${category}`)}
        subtitle={
          descriptions
            ? t(`sponsorBlock.category.${category}.description`)
            : undefined
        }
        leading={
          <View
            style={[
              styles.dot,
              {backgroundColor: SPONSOR_BLOCK_COLORS[category]},
            ]}
          />
        }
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
  });
}

const styles = StyleSheet.create({
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
});
