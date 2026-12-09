import {MaterialIcons} from "@expo/vector-icons";
import React from "react";
import {StyleSheet, View} from "react-native";

import {AppButton} from "./AppButton";
import {AppText} from "./AppText";

import {useNetworkStatus, useOnReconnect} from "@/context/NetworkContext";
import {useTranslation} from "@/localization";
import {useAppTheme} from "@/ui/theme";
import {isNetworkError} from "@/utils/network/connectivity";

interface ErrorStateProps {
  title?: string;
  message?: string;
  retryLabel?: string;
  onRetry?: () => void;
  /** The failure behind the state; a network failure gets its own message. */
  error?: unknown;
}

export function ErrorState({
  title,
  message,
  retryLabel,
  onRetry,
  error,
}: ErrorStateProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const {offline} = useNetworkStatus();
  // Whatever failed while the device is offline will most likely work once
  // it is back, so the state retries by itself instead of waiting for a tap.
  useOnReconnect(onRetry);

  // Offline, the caller's own text (for example "video unavailable") would
  // blame the content for what is a connection problem.
  const resolvedTitle = offline
    ? t("state.offline.title")
    : (title ?? t("state.error.title"));
  const resolvedMessage = offline
    ? t("state.offline.message")
    : (message ??
      (isNetworkError(error)
        ? t("state.networkError.message")
        : t("state.error.message")));

  return (
    <View
      accessibilityRole={"alert"}
      style={[
        styles.container,
        {gap: theme.spacing.md, padding: theme.spacing.xl},
      ]}>
      <MaterialIcons
        color={offline ? theme.colors.textSecondary : theme.colors.error}
        name={offline ? "wifi-off" : "error-outline"}
        size={48}
      />
      <AppText align={"center"} variant={"titleMedium"}>
        {resolvedTitle}
      </AppText>
      <AppText align={"center"} color={"textSecondary"}>
        {resolvedMessage}
      </AppText>
      {onRetry ? (
        <AppButton
          label={retryLabel ?? t("common.retry")}
          onPress={onRetry}
          variant={"secondary"}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
});
