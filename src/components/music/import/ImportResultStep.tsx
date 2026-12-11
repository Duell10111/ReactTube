import React from "react";
import {StyleSheet, View} from "react-native";

import {AppButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

export interface ImportResultAction {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger";
  testID?: string;
}

interface ImportResultStepProps {
  title: string;
  message?: string;
  tone?: "success" | "error" | "neutral";
  actions: ImportResultAction[];
}

/** End of an import or sync: saved, nothing to do, or failed. */
export function ImportResultStep({
  title,
  message,
  tone = "neutral",
  actions,
}: ImportResultStepProps) {
  const {theme} = useAppTheme();
  return (
    <View
      style={[
        styles.container,
        {gap: theme.spacing.md, padding: theme.spacing.xl},
      ]}>
      <AppText
        align={"center"}
        color={
          tone === "error"
            ? "error"
            : tone === "success"
              ? "success"
              : "textPrimary"
        }
        variant={"titleMedium"}>
        {title}
      </AppText>
      {message ? (
        <AppText align={"center"} color={"textSecondary"} variant={"body"}>
          {message}
        </AppText>
      ) : null}
      <View style={{gap: theme.spacing.sm, paddingTop: theme.spacing.md}}>
        {actions.map(action => (
          <AppButton
            key={action.label}
            fullWidth
            label={action.label}
            testID={action.testID}
            variant={action.variant ?? "primary"}
            onPress={action.onPress}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "stretch",
    flex: 1,
    justifyContent: "center",
  },
});
