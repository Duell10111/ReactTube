import React, {useState} from "react";
import {Platform, ScrollView, StyleSheet, TextInput, View} from "react-native";

import {useTranslation} from "@/localization";
import type {ImportDraft} from "@/musicImport/importDraftStorage";
import {AppButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

// expo-clipboard has no tvOS module; a static import crashes the TV app at
// launch because this screen is part of the shared navigation bundle.
const Clipboard: typeof import("expo-clipboard") | undefined = !Platform.isTV
  ? require("expo-clipboard")
  : undefined;

interface ImportSourceStepProps {
  title: string;
  message: string;
  onSubmitText: (text: string) => void;
  onPickFile: () => void;
  /** Hints about Spotify and Amazon; left out when syncing a file. */
  showSourceHints?: boolean;
  draft?: ImportDraft;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
}

/** First step: paste a link or a track list, or choose an exported file. */
export function ImportSourceStep({
  title,
  message,
  onSubmitText,
  onPickFile,
  showSourceHints = true,
  draft,
  onResumeDraft,
  onDiscardDraft,
}: ImportSourceStepProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const [text, setText] = useState("");

  // Read only on request: reading the clipboard unasked shows a system
  // prompt on iOS.
  const paste = async () => {
    const value = await (
      Clipboard?.getStringAsync() ?? Promise.resolve("")
    ).catch(() => "");
    if (value) {
      setText(value);
    }
  };

  const draftDone = draft?.matches.filter(
    match => match && !match.failed,
  ).length;

  return (
    <ScrollView
      contentContainerStyle={{
        gap: theme.spacing.lg,
        padding: theme.spacing.lg,
      }}
      keyboardShouldPersistTaps={"handled"}>
      {draft ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderRadius: theme.radii.card,
              gap: theme.spacing.sm,
              padding: theme.spacing.lg,
            },
          ]}>
          <AppText variant={"titleSmall"}>
            {t("musicImport.draft.title")}
          </AppText>
          <AppText color={"textSecondary"} variant={"bodySmall"}>
            {t("musicImport.draft.message", {
              name: draft.name,
              done: draftDone ?? 0,
              total: draft.playlist.tracks.length,
            })}
          </AppText>
          <View style={[styles.row, {gap: theme.spacing.sm}]}>
            <AppButton
              label={t("musicImport.draft.resume")}
              onPress={onResumeDraft}
            />
            <AppButton
              label={t("musicImport.draft.discard")}
              variant={"secondary"}
              onPress={onDiscardDraft}
            />
          </View>
        </View>
      ) : null}

      <View style={{gap: theme.spacing.sm}}>
        <AppText variant={"titleMedium"}>{title}</AppText>
        <AppText color={"textSecondary"} variant={"bodySmall"}>
          {message}
        </AppText>
      </View>

      <View style={{gap: theme.spacing.sm}}>
        <AppText variant={"label"}>
          {t("musicImport.source.inputLabel")}
        </AppText>
        <TextInput
          accessibilityLabel={t("musicImport.source.inputLabel")}
          autoCapitalize={"none"}
          autoCorrect={false}
          multiline
          placeholder={t("musicImport.source.inputPlaceholder")}
          placeholderTextColor={theme.colors.textDisabled}
          style={[
            styles.input,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderColor: theme.colors.divider,
              borderRadius: theme.radii.control,
              color: theme.colors.textPrimary,
              padding: theme.spacing.md,
            },
          ]}
          testID={"music-import-input"}
          textAlignVertical={"top"}
          value={text}
          onChangeText={setText}
        />
        <View style={[styles.row, {gap: theme.spacing.sm}]}>
          <AppButton
            disabled={!text.trim()}
            label={t("musicImport.source.load")}
            testID={"music-import-load"}
            onPress={() => onSubmitText(text)}
          />
          <AppButton
            label={t("musicImport.source.paste")}
            variant={"secondary"}
            onPress={paste}
          />
        </View>
      </View>

      <AppButton
        label={t("musicImport.source.file")}
        variant={"secondary"}
        onPress={onPickFile}
      />

      {showSourceHints ? (
        <View style={{gap: theme.spacing.sm}}>
          <AppText color={"textSecondary"} variant={"bodySmall"}>
            {t("musicImport.source.hintSpotify")}
          </AppText>
          <AppText color={"textSecondary"} variant={"bodySmall"}>
            {t("musicImport.source.hintAmazon")}
          </AppText>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 16,
    minHeight: 140,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
});
