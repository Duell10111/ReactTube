import {BottomSheetTextInput} from "@gorhom/bottom-sheet";
import {Image} from "expo-image";
import React, {useCallback, useState} from "react";
import {ActivityIndicator, StyleSheet, TextInput, View} from "react-native";

import {useTranslation} from "@/localization";
import {AppIconButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

interface MessageComposerProps {
  placeholder: string;
  sendLabel: string;
  /** Resolves once the message is accepted; the field clears then. */
  onSubmit: (text: string) => Promise<void>;
  /** Shown above the field, such as whom a reply goes to. */
  context?: string;
  onCancelContext?: () => void;
  avatarUrl?: string;
  /** Inside a bottom sheet the field has to tell the sheet about the keyboard. */
  inSheet?: boolean;
  maxLength?: number;
  /** Focuses the field, for a reply that was just started. */
  autoFocus?: boolean;
}

/**
 * The text field under comments and live chat. It keeps the draft while a
 * request runs and after one fails, so a failed post never costs the text.
 */
export function MessageComposer({
  placeholder,
  sendLabel,
  onSubmit,
  context,
  onCancelContext,
  avatarUrl,
  inSheet = false,
  maxLength,
  autoFocus,
}: MessageComposerProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const Input = inSheet ? BottomSheetTextInput : TextInput;
  const canSend = text.trim().length > 0 && !sending;

  const submit = useCallback(() => {
    if (!canSend) {
      return;
    }

    setSending(true);
    onSubmit(text)
      .then(() => setText(""))
      .catch(() => {
        // The caller reports the failure; the draft stays for another try.
      })
      .finally(() => setSending(false));
  }, [canSend, onSubmit, text]);

  return (
    <View
      style={[
        styles.container,
        {
          borderTopColor: theme.colors.divider,
          paddingHorizontal: theme.spacing.lg,
          paddingVertical: theme.spacing.sm,
          gap: theme.spacing.xs,
        },
      ]}
      testID={"message-composer"}>
      {context ? (
        <View style={[styles.row, {gap: theme.spacing.sm}]}>
          <AppText
            color={"textSecondary"}
            style={styles.flex}
            variant={"labelSmall"}>
            {context}
          </AppText>
          {onCancelContext ? (
            <AppIconButton
              accessibilityLabel={t("video.comments.cancelReply")}
              icon={"close"}
              onPress={onCancelContext}
            />
          ) : null}
        </View>
      ) : null}
      <View style={[styles.row, {gap: theme.spacing.sm}]}>
        {avatarUrl ? (
          <Image
            accessibilityIgnoresInvertColors
            source={{uri: avatarUrl}}
            style={styles.avatar}
          />
        ) : null}
        <Input
          accessibilityLabel={placeholder}
          autoFocus={autoFocus}
          editable={!sending}
          maxLength={maxLength}
          multiline
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.textSecondary}
          style={[
            styles.input,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderRadius: theme.radii.control,
              color: theme.colors.textPrimary,
              paddingHorizontal: theme.spacing.md,
              paddingVertical: theme.spacing.sm,
            },
          ]}
          testID={"message-composer-input"}
          value={text}
        />
        {sending ? (
          <ActivityIndicator
            color={theme.colors.textSecondary}
            style={styles.sending}
          />
        ) : (
          <AppIconButton
            accessibilityLabel={sendLabel}
            disabled={!canSend}
            icon={"send"}
            onPress={submit}
            testID={"message-composer-send"}
          />
        )}
      </View>
    </View>
  );
}

const avatarSize = 28;

const styles = StyleSheet.create({
  container: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  flex: {
    flex: 1,
  },
  avatar: {
    width: avatarSize,
    height: avatarSize,
    borderRadius: avatarSize / 2,
  },
  input: {
    flex: 1,
    fontSize: 15,
    maxHeight: 120,
    minHeight: 40,
  },
  sending: {
    width: 44,
  },
});
