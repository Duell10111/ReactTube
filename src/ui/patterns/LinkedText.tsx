import React, {useMemo} from "react";
import {Platform, Text, type TextProps} from "react-native";

import {
  type DescriptionSegment,
  splitDescriptionLinks,
} from "./descriptionLinks";

import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import type {TypographyRole} from "@/ui/theme/typography";

export interface LinkHandlers {
  /** Makes web addresses in the text tappable. Not offered on TV. */
  onLinkPress?: (url: string) => void;
  /** Makes timestamps such as `1:23` tappable. Not offered on TV. */
  onTimestampPress?: (seconds: number) => void;
  /** Makes `#tags` tappable; receives the tag without `#`. Not on TV. */
  onHashtagPress?: (tag: string) => void;
}

interface LinkedTextProps extends LinkHandlers {
  text: string;
  variant?: TypographyRole;
  numberOfLines?: number;
  /** Timestamps past this point stay plain text. */
  durationSeconds?: number;
  onTextLayout?: TextProps["onTextLayout"];
}

/**
 * Text whose links, timestamps, and hashtags can be tapped. A remote cannot
 * reach a link inside running text, so on TV everything stays plain text.
 */
export function LinkedText({
  text,
  variant = "body",
  numberOfLines = 0,
  durationSeconds,
  onLinkPress,
  onTimestampPress,
  onHashtagPress,
  onTextLayout,
}: LinkedTextProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const interactive =
    !Platform.isTV &&
    Boolean(onLinkPress || onTimestampPress || onHashtagPress);
  const segments = useMemo(
    () =>
      interactive
        ? splitDescriptionLinks(text, {
            timestamps: Boolean(onTimestampPress),
            hashtags: Boolean(onHashtagPress),
            maxSeconds: durationSeconds,
          })
        : undefined,
    [durationSeconds, interactive, onHashtagPress, onTimestampPress, text],
  );

  return (
    <AppText
      numberOfLines={numberOfLines}
      onTextLayout={onTextLayout}
      variant={variant}>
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
        : text}
    </AppText>
  );
}

function pressHandler(
  segment: Exclude<DescriptionSegment, {kind: "text"}>,
  {onLinkPress, onTimestampPress, onHashtagPress}: LinkHandlers,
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
