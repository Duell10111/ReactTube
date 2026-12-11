import React from "react";
import {StyleSheet, View} from "react-native";

import {type TranslationKey, useTranslation} from "@/localization";
import type {ImportLink, ImportSource} from "@/musicImport/types";
import {AppButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

const SOURCE_NAMES: Record<ImportSource, TranslationKey> = {
  spotify: "musicImport.source.spotify",
  amazon: "musicImport.source.amazon",
  csv: "musicImport.source.csv",
  text: "musicImport.source.text",
};

interface ImportLinkBannerProps {
  link: ImportLink;
  onSync: () => void;
}

/** Shown on an imported playlist: where it came from and a sync action. */
export function ImportLinkBanner({link, onSync}: ImportLinkBannerProps) {
  const {t, formatDate} = useTranslation();
  const {theme} = useAppTheme();
  const refetchable = link.source === "spotify" && !!link.sourceRef;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surfaceRaised,
          borderRadius: theme.radii.card,
          gap: theme.spacing.sm,
          marginHorizontal: theme.spacing.lg,
          marginBottom: theme.spacing.md,
          padding: theme.spacing.md,
        },
      ]}
      testID={"music-import-link"}>
      <AppText color={"textSecondary"} variant={"bodySmall"}>
        {t("musicImport.sync.lastSynced", {
          source: t(SOURCE_NAMES[link.source]),
          date: formatDate(link.lastSyncedAt),
        })}
      </AppText>
      <AppButton
        label={
          refetchable
            ? t("musicImport.sync.action")
            : t("musicImport.sync.actionFile")
        }
        testID={"music-import-sync"}
        variant={"secondary"}
        onPress={onSync}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "flex-start",
  },
});
