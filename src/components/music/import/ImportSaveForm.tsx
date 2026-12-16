import React from "react";
import {StyleSheet, TextInput, View} from "react-native";

import {useTranslation} from "@/localization";
import type {ImportTargetKind} from "@/musicImport/types";
import {AppButton, AppText, Chip} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

interface ImportSaveFormProps {
  name: string;
  onNameChange: (name: string) => void;
  target: ImportTargetKind;
  availableTargets: ImportTargetKind[];
  onTargetChange: (target: ImportTargetKind) => void;
  /** A started YouTube save cannot switch target any more. */
  targetLocked?: boolean;
  count: number;
  onSave: () => void;
}

export function ImportSaveForm({
  name,
  onNameChange,
  target,
  availableTargets,
  onTargetChange,
  targetLocked,
  count,
  onSave,
}: ImportSaveFormProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <View style={{gap: theme.spacing.md, paddingVertical: theme.spacing.lg}}>
      <View style={{gap: theme.spacing.sm}}>
        <AppText variant={"label"}>{t("musicImport.save.name")}</AppText>
        <TextInput
          accessibilityLabel={t("musicImport.save.name")}
          style={[
            styles.input,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderRadius: theme.radii.control,
              color: theme.colors.textPrimary,
              paddingHorizontal: theme.spacing.md,
            },
          ]}
          testID={"music-import-name"}
          value={name}
          onChangeText={onNameChange}
        />
      </View>
      <View style={{gap: theme.spacing.sm}}>
        <AppText variant={"label"}>{t("musicImport.save.target")}</AppText>
        <View style={[styles.row, {gap: theme.spacing.sm}]}>
          {availableTargets.map(option => (
            <Chip
              key={option}
              disabled={targetLocked && option !== target}
              label={
                option === "youtube"
                  ? t("musicImport.save.targetYouTube")
                  : t("musicImport.save.targetLocal")
              }
              selected={option === target}
              onPress={() => onTargetChange(option)}
            />
          ))}
        </View>
        <AppText color={"textSecondary"} variant={"bodySmall"}>
          {target === "youtube"
            ? t("musicImport.save.targetYouTubeHint")
            : t("musicImport.save.targetLocalHint")}
        </AppText>
      </View>
      <AppButton
        disabled={count === 0 || !name.trim()}
        fullWidth
        label={
          count === 1
            ? t("musicImport.save.submit.one")
            : t("musicImport.save.submit", {count})
        }
        testID={"music-import-save"}
        onPress={onSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    fontSize: 16,
    height: 44,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
});
