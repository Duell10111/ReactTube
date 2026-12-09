import {BottomSheetScrollView} from "@gorhom/bottom-sheet";
import React, {useMemo, useState} from "react";
import {Platform, ScrollView, StyleSheet, Text, View} from "react-native";

import {splitDescriptionBlocks} from "./descriptionBlocks";
import {
  type DescriptionSegment,
  splitDescriptionLinks,
} from "./descriptionLinks";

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
  /** Makes `#tags` tappable; receives the tag without `#`. Not on TV. */
  onHashtagPress?: (tag: string) => void;
  /** Timestamps past this point stay plain text. */
  durationSeconds?: number;
}

/** The full description, which no surface shows inline any more. */
export function VideoDescriptionPanel({
  description,
  inSheet = false,
  onLinkPress,
  onTimestampPress,
  onHashtagPress,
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
      description &&
      (onLinkPress || onTimestampPress || onHashtagPress) &&
      !Platform.isTV
        ? splitDescriptionLinks(description, {
            timestamps: Boolean(onTimestampPress),
            hashtags: Boolean(onHashtagPress),
            maxSeconds: durationSeconds,
          })
        : undefined,
    [
      description,
      durationSeconds,
      onHashtagPress,
      onLinkPress,
      onTimestampPress,
    ],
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
                const onPress = pressHandler(segment, {
                  onLinkPress,
                  onTimestampPress,
                  onHashtagPress,
                });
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

type SegmentHandlers = Pick<
  VideoDescriptionPanelProps,
  "onLinkPress" | "onTimestampPress" | "onHashtagPress"
>;

function pressHandler(
  segment: Exclude<DescriptionSegment, {kind: "text"}>,
  {onLinkPress, onTimestampPress, onHashtagPress}: SegmentHandlers,
): (() => void) | undefined {
  switch (segment.kind) {
    case "link":
      return onLinkPress && (() => onLinkPress(segment.url));
    case "timestamp":
      return onTimestampPress && (() => onTimestampPress(segment.seconds));
    case "hashtag":
      return onHashtagPress && (() => onHashtagPress(segment.tag));
  }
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
