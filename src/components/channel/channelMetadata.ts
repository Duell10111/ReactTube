import type {
  ChannelMetadataIcon,
  ChannelMetadataItem,
} from "@/extraction/tvChannelHeader";

/**
 * The header line as plain text, for places without icons (sheet subtitles,
 * screen readers). A value that YouTube marks only by an icon gets the unit
 * from `unitLabel` instead.
 */
export function channelMetadataText(
  items: ChannelMetadataItem[],
  delimiter: string,
  unitLabel: (icon: ChannelMetadataIcon, count: string) => string,
): string | undefined {
  const text = items
    .map(item => (item.icon ? unitLabel(item.icon, item.text) : item.text))
    .join(` ${delimiter} `);
  return text.length > 0 ? text : undefined;
}
