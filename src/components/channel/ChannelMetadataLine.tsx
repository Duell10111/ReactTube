import {MaterialIcons} from "@expo/vector-icons";
import React, {Fragment, useCallback} from "react";

import {channelMetadataText} from "./channelMetadata";

import type {
  ChannelMetadataIcon,
  ChannelMetadataItem,
} from "@/extraction/tvChannelHeader";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {type TypographyRole, useAppTheme} from "@/ui/theme";

const iconNames: Record<
  ChannelMetadataIcon,
  React.ComponentProps<typeof MaterialIcons>["name"]
> = {
  subscribers: "person-outline",
  videos: "smart-display",
};

/** Plain-text form of the channel header line, with units spelled out. */
export function useChannelMetadataText(
  items: ChannelMetadataItem[],
  delimiter: string,
): string | undefined {
  const {t} = useTranslation();
  const unitLabel = useCallback(
    (icon: ChannelMetadataIcon, count: string) =>
      icon === "subscribers"
        ? t("channel.subscriberCount", {count})
        : t("channel.videoCount", {count}),
    [t],
  );
  return channelMetadataText(items, delimiter, unitLabel);
}

interface ChannelMetadataLineProps {
  items: ChannelMetadataItem[];
  delimiter: string;
  numberOfLines?: number;
  variant?: TypographyRole;
}

/**
 * The handle and counts under a channel name. Counts that YouTube labels only
 * with an icon keep that icon, as on youtube.com.
 */
export function ChannelMetadataLine({
  items,
  delimiter,
  numberOfLines,
  variant = "bodySmall",
}: ChannelMetadataLineProps) {
  const {theme} = useAppTheme();
  const label = useChannelMetadataText(items, delimiter);

  if (!label) {
    return null;
  }

  const fontSize = theme.typography[variant].fontSize;

  return (
    <AppText
      accessibilityLabel={label}
      color={"textSecondary"}
      numberOfLines={numberOfLines}
      variant={variant}>
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 ? ` ${delimiter} ` : null}
          {item.icon ? (
            <>
              <MaterialIcons
                color={theme.colors.textSecondary}
                name={iconNames[item.icon]}
                size={fontSize}
              />{" "}
            </>
          ) : null}
          {item.text}
        </Fragment>
      ))}
    </AppText>
  );
}
