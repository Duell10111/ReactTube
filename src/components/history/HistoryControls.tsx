import React from "react";
import {StyleSheet, View} from "react-native";

import useHistoryControls from "@/hooks/tv/useHistoryControls";
import {useTranslation} from "@/localization";
import {AppButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

interface HistoryControlsProps {
  /** Reloads the list once the history was cleared. */
  onCleared: () => void;
  horizontalPadding: number;
}

/** Buttons that pause and clear the account's watch history. */
export function HistoryControls({
  onCleared,
  horizontalPadding,
}: HistoryControlsProps) {
  const {available, paused, busy, togglePaused, confirmClear} =
    useHistoryControls(onCleared);
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  if (!available) {
    return null;
  }

  return (
    <View style={{gap: theme.spacing.sm, paddingHorizontal: horizontalPadding}}>
      {paused ? (
        <AppText color={"textSecondary"} variant={"bodySmall"}>
          {t("history.pausedHint")}
        </AppText>
      ) : null}
      <View style={[styles.buttons, {gap: theme.spacing.sm}]}>
        <AppButton
          disabled={busy}
          label={t(paused ? "history.resume" : "history.pause")}
          onPress={togglePaused}
          testID={"history-toggle-paused"}
          variant={"secondary"}
        />
        <AppButton
          disabled={busy}
          label={t("history.clear.action")}
          onPress={confirmClear}
          testID={"history-clear"}
          variant={"secondary"}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
});
