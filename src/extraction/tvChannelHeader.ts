import {getChannelDescription} from "./channelDescription.ts";

interface ImageSource {
  url: string;
  width?: number;
}

interface TextSource {
  toString(): string;
  runs?: {
    text: string;
    attachment?: {
      startIndex?: number;
      length?: number;
      element?: {
        type?: {
          imageType?: {
            image?: {
              sources?: {
                customImageSource?: {
                  youtubeIconSource?: {clientResource?: {icon?: string}};
                };
              }[];
            };
          };
        };
      };
    };
  }[];
}

interface ChannelHeaderSource {
  metadata: {
    title?: string;
    description?: string;
    thumbnail?: ImageSource[];
    avatar?: ImageSource[];
  };
  page?: {
    metadata?: {is_node: boolean; item(): unknown};
  };
  header?: {
    type?: string;
    banner?: ImageSource[];
    tv_banner?: ImageSource[];
    channel_handle?: TextSource;
    subscribers?: TextSource;
    videos_count?: TextSource;
    metadata?: TextSource;
    content?: {
      banner?: {image: ImageSource[]} | null;
      metadata?: {
        delimiter: string;
        metadata_rows: {
          metadata_parts?: {
            text: TextSource | null;
            leading_icon_name?: string;
          }[];
        }[];
      } | null;
    } | null;
  };
}

function largestImage(images?: ImageSource[]) {
  return images?.reduce<ImageSource | undefined>(
    (best, image) =>
      !best || (image.width ?? 0) > (best.width ?? 0) ? image : best,
    undefined,
  )?.url;
}

export type ChannelMetadataIcon = "subscribers" | "videos";

export interface ChannelMetadataItem {
  text: string;
  /** Drawn before the text in place of a unit, as on YouTube. */
  icon?: ChannelMetadataIcon;
}

type InlineAttachment = NonNullable<
  NonNullable<TextSource["runs"]>[number]["attachment"]
>;

function iconFromName(name = ""): ChannelMetadataIcon | undefined {
  if (name.includes("VIDEO")) {
    return "videos";
  }
  if (name.includes("PERSON")) {
    return "subscribers";
  }
  return undefined;
}

function iconOf(attachment: InlineAttachment): ChannelMetadataIcon | undefined {
  return iconFromName(
    attachment.element?.type?.imageType?.image?.sources?.[0]?.customImageSource
      ?.youtubeIconSource?.clientResource?.icon,
  );
}

/**
 * Splits a text where YouTube draws inline icons between values.
 *
 * The compact channel header sends e.g. "1.44M907": a person icon in front of
 * the text and a zero-length video icon at index 5 are the only separators.
 * youtubei.js keeps the inline icon on its run without cutting the text, so
 * the cut happens here.
 *
 * The leading icon is named only in some responses (`leading_icon_name`);
 * others send it as `{name: ""}`. Without a name, a text that holds a video
 * icon is still that count line, so its first value is the subscriber count.
 */
function splitAtInlineIcons(
  text: TextSource,
  leadingIconName?: string,
): ChannelMetadataItem[] {
  const runs = text.runs ?? [];
  const content = runs.map(run => run.text).join("");
  const cuts = runs
    .flatMap(run => (run.attachment ? [run.attachment] : []))
    .filter(attachment => attachment.length === 0)
    .map(attachment => ({
      index: attachment.startIndex ?? 0,
      icon: iconOf(attachment),
    }))
    .filter(cut => cut.index > 0 && cut.index < content.length)
    .sort((a, b) => a.index - b.index);

  const leadingIcon =
    iconFromName(leadingIconName) ??
    (cuts.some(cut => cut.icon === "videos") ? "subscribers" : undefined);

  return [{index: 0, icon: leadingIcon}, ...cuts]
    .map((cut, i) => ({
      text:
        cuts.length === 0
          ? text.toString()
          : content.slice(cut.index, cuts[i]?.index).trim(),
      ...(cut.icon ? {icon: cut.icon} : {}),
    }))
    .filter(item => item.text.length > 0);
}

/** Supports both the classic channel header and YouTube's page-header view. */
export function getTVChannelHeader(channel: ChannelHeaderSource) {
  const {metadata, header} = channel;
  const pageMetadata = header?.content?.metadata;
  const metadataItems: ChannelMetadataItem[] = pageMetadata
    ? pageMetadata.metadata_rows.flatMap(row =>
        (row.metadata_parts ?? []).flatMap(part =>
          part.text
            ? splitAtInlineIcons(part.text, part.leading_icon_name)
            : [],
        ),
      )
    : [header?.channel_handle, header?.subscribers, header?.videos_count]
        .map(part => part?.toString())
        .filter((text): text is string => Boolean(text))
        .map(text => ({text}));
  const fallback = header?.metadata?.toString();
  const wideBanner =
    largestImage(header?.banner) ??
    largestImage(header?.content?.banner?.image);
  return {
    title: metadata.title,
    description: getChannelDescription(channel),
    avatar: largestImage(metadata.avatar ?? metadata.thumbnail),
    banner: largestImage(header?.tv_banner) ?? wideBanner,
    // Phones show the banner as a wide strip, which the web artwork is cut for.
    wideBanner: wideBanner ?? largestImage(header?.tv_banner),
    metadataItems:
      metadataItems.length > 0
        ? metadataItems
        : fallback
          ? [{text: fallback}]
          : [],
    // YouTube sends the page-header delimiter without surrounding spaces.
    metadataDelimiter: pageMetadata?.delimiter?.trim() || "·",
  };
}
