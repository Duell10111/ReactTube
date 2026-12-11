import React from "react";
import {ActivityIndicator, StyleSheet, View} from "react-native";

import {useTranslation} from "@/localization";
import {AppButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

interface ImportProgressStepProps {
  title: string;
  /** Without a total only a spinner is shown. */
  done?: number;
  total?: number;
  progressLabel?: string;
  onCancel?: () => void;
}

export function ImportProgressStep({
  title,
  done,
  total,
  progressLabel,
  onCancel,
}: ImportProgressStepProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const fraction = total ? Math.min(1, (done ?? 0) / total) : undefined;

  return (
    <View
      style={[
        styles.container,
        {gap: theme.spacing.lg, padding: theme.spacing.xl},
      ]}>
      <ActivityIndicator color={theme.colors.brand} size={"large"} />
      <AppText align={"center"} variant={"titleMedium"}>
        {title}
      </AppText>
      {fraction !== undefined ? (
        <View
          accessibilityRole={"progressbar"}
          accessibilityValue={{min: 0, max: total, now: done}}
          style={[
            styles.track,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderRadius: theme.radii.round,
            },
          ]}>
          <View
            style={[
              styles.fill,
              {
                backgroundColor: theme.colors.brand,
                borderRadius: theme.radii.round,
                width: `${Math.round(fraction * 100)}%`,
              },
            ]}
          />
        </View>
      ) : null}
      {progressLabel ? (
        <AppText align={"center"} color={"textSecondary"} variant={"bodySmall"}>
          {progressLabel}
        </AppText>
      ) : null}
      {onCancel ? (
        <AppButton
          label={t("common.cancel")}
          variant={"secondary"}
          onPress={onCancel}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
  },
  fill: {
    height: "100%",
  },
  track: {
    height: 6,
    overflow: "hidden",
    width: "80%",
  },
});
