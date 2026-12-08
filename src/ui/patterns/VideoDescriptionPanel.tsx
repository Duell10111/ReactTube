import {BottomSheetScrollView} from "@gorhom/bottom-sheet";
import React, {useMemo, useState} from "react";
import {Platform, ScrollView, StyleSheet, Text, View} from "react-native";

import {splitDescriptionBlocks} from "./descriptionBlocks";
import {splitDescriptionLinks} from "./descriptionLinks";

import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

interface VideoDescriptionPanelProps {
  description?: string;
  /** Inside a bottom sheet the view has to be the sheet's own scrollable. */
  inSheet?: boolean;
  /** Makes web addresses in the text tappable. Not offered on TV. */
  onLinkPress?: (url: string) => void;
  /** Makes timestamps such as `1:23` tappable. Not offered on TV. */
  onTimestampPress?: (seconds: number) => void;
  /** Timestamps past this point stay plain text. */
  durationSeconds?: number;
}

/** The full description, which no surface shows inline any more. */
export function VideoDescriptionPanel({
  description,
  inSheet = false,
  onLinkPress,
  onTimestampPress,
  durationSeconds,
}: VideoDescriptionPanelProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const Container = inSheet ? BottomSheetScrollView : ScrollView;
  const blocks = useMemo(
    () => (description ? splitDescriptionBlocks(description) : []),
    [description],
  );
  // A remote scrolls by moving focus, so on TV the text is handed out in
  // focusable pieces instead of as one block nothing can focus.
  const stepped = Platform.isTV && !inSheet && blocks.length > 0;
  const segments = useMemo(
    () =>
      description && (onLinkPress || onTimestampPress) && !Platform.isTV
        ? splitDescriptionLinks(description, {
            timestamps: Boolean(onTimestampPress),
            maxSeconds: durationSeconds,
          })
        : undefined,
    [description, durationSeconds, onLinkPress, onTimestampPress],
  );

  return (
    <Container
      contentContainerStyle={{
        padding: theme.spacing.lg,
        gap: stepped ? theme.spacing.sm : undefined,
      }}
      style={styles.container}
      testID={"video-description"}>
      {stepped ? (
        blocks.map((block, index) => (
          <DescriptionBlock key={index} text={block} />
        ))
      ) : (
        <AppText
          color={description ? "textPrimary" : "textSecondary"}
          numberOfLines={0}
          variant={"body"}>
          {segments
            ? segments.map((segment, index) => {
                if (segment.kind === "text") {
                  return segment.text;
                }
                const timestamp = segment.kind === "timestamp";
                const onPress = timestamp
                  ? onTimestampPress &&
                    (() => onTimestampPress(segment.seconds))
                  : onLinkPress && (() => onLinkPress(segment.url));
                if (!onPress) {
                  return segment.text;
                }
                return (
                  <Text
                    accessibilityLabel={
                      timestamp
                        ? t("video.description.jumpTo", {time: segment.text})
                        : undefined
                    }
                    accessibilityRole={timestamp ? "button" : "link"}
                    key={index}
                    onPress={onPress}
                    style={{color: theme.colors.brand}}
                    suppressHighlighting={false}>
                    {segment.text}
                  </Text>
                );
              })
            : (description ?? t("video.description.empty"))}
        </AppText>
      )}
    </Container>
  );
}

interface DescriptionBlockProps {
  text: string;
}

function DescriptionBlock({text}: DescriptionBlockProps) {
  const {theme} = useAppTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View
      accessibilityRole={"text"}
      collapsable={false}
      focusable
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      style={{
        backgroundColor: focused
          ? theme.colors.surfacePressed
          : theme.colors.focusResting,
        borderColor: focused ? theme.colors.focus : theme.colors.focusResting,
        borderRadius: theme.radii.card,
        borderWidth: 3,
        padding: theme.spacing.sm,
      }}>
      <AppText numberOfLines={0} variant={"body"}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
