/**
 * Live chat actions turned into app data. The functions read youtubei.js
 * nodes by their `type` name and structure only, so they stay free of the
 * library at runtime and can be tested with plain objects.
 */

export type LiveChatMessageKind =
  | "text"
  | "paid"
  | "sticker"
  | "membership"
  | "gift"
  | "system";

export interface LiveChatAuthor {
  id?: string;
  name: string;
  avatarUrl?: string;
  owner: boolean;
  moderator: boolean;
  verified: boolean;
  member: boolean;
  memberBadgeUrl?: string;
}

export interface LiveChatColors {
  background: string;
  text: string;
  /** Header band of a Super Chat, darker than its body. */
  header?: string;
}

export interface LiveChatMessage {
  id: string;
  kind: LiveChatMessageKind;
  text: string;
  author?: LiveChatAuthor;
  timestampText?: string;
  /** Super Chat or Super Sticker amount, formatted by YouTube. */
  amount?: string;
  /** Headline of a membership or gift announcement. */
  headline?: string;
  stickerUrl?: string;
  colors?: LiveChatColors;
  /** Set once a moderator removed the message; YouTube's own wording. */
  deletedText?: string;
}

export type LiveChatEvent =
  | {type: "add"; message: LiveChatMessage}
  | {type: "replace"; id: string; message: LiveChatMessage}
  | {type: "delete"; id: string; text: string}
  | {type: "deleteByAuthor"; authorId: string; text: string}
  | {type: "remove"; id: string}
  | {type: "removeByAuthor"; authorId: string};

interface TextLike {
  text?: string;
}

interface ThumbnailLike {
  url: string;
}

interface BadgeLike {
  icon_type?: string;
  style?: string;
  custom_thumbnail?: readonly ThumbnailLike[];
}

interface AuthorLike {
  id?: string;
  name?: string;
  thumbnails?: readonly ThumbnailLike[];
  badges?: readonly BadgeLike[];
  is_moderator?: boolean;
  is_verified?: boolean;
  is_verified_artist?: boolean;
}

/** A chat item node, read loosely; each message type fills a subset. */
interface ItemLike {
  type: string;
  id?: string;
  message?: TextLike;
  /** Mode changes such as slow mode carry `text` instead of `message`. */
  text?: TextLike;
  subtext?: TextLike;
  author?: AuthorLike;
  timestamp_text?: string | TextLike;
  purchase_amount?: string;
  header_background_color?: number;
  header_text_color?: number;
  body_background_color?: number;
  body_text_color?: number;
  background_color?: number;
  money_chip_text_color?: number;
  sticker?: readonly ThumbnailLike[];
  sticker_accessibility_label?: string;
  header_primary_text?: TextLike;
  header_subtext?: TextLike;
  author_external_channel_id?: string;
  header?: {
    author_name?: TextLike;
    author_photo?: readonly ThumbnailLike[];
    author_badges?: readonly BadgeLike[];
    primary_text?: TextLike;
  } | null;
}

interface ActionLike {
  type: string;
  item?: ItemLike;
  target_item_id?: string;
  external_channel_id?: string;
  deleted_state_message?: TextLike;
  replacement_item?: ItemLike;
  actions?: readonly ActionLike[];
}

function readText(value?: string | TextLike | null): string {
  if (!value) {
    return "";
  }

  return typeof value === "string" ? value : (value.text ?? "");
}

function absoluteUrl(url?: string) {
  if (!url) {
    return undefined;
  }

  return url.startsWith("//") ? `https:${url}` : url;
}

/**
 * Converts YouTube's colors — 32-bit integers in ARGB order — to a CSS color.
 * Integers above 2^31 arrive as plain numbers, so the alpha byte is read
 * arithmetically instead of with a sign-sensitive shift.
 */
export function argbToColor(value?: number): string | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }

  const unsigned = value >>> 0;
  const alpha = Math.floor(unsigned / 0x1000000) & 0xff;
  const red = (unsigned >>> 16) & 0xff;
  const green = (unsigned >>> 8) & 0xff;
  const blue = unsigned & 0xff;

  return `rgba(${red}, ${green}, ${blue}, ${Math.round((alpha / 255) * 100) / 100})`;
}

function readBadges(badges: readonly BadgeLike[] = []) {
  const result = {
    owner: false,
    moderator: false,
    verified: false,
    member: false,
    memberBadgeUrl: undefined as string | undefined,
  };

  for (const badge of badges) {
    const icon = badge.icon_type ?? badge.style ?? "";

    if (icon.includes("OWNER")) {
      result.owner = true;
    } else if (icon.includes("MODERATOR")) {
      result.moderator = true;
    } else if (icon.includes("VERIFIED")) {
      result.verified = true;
    } else if (badge.custom_thumbnail?.length) {
      // Membership badges are the channel's own images and carry no icon.
      result.member = true;
      result.memberBadgeUrl = absoluteUrl(badge.custom_thumbnail[0]?.url);
    }
  }

  return result;
}

function readAuthor(author?: AuthorLike): LiveChatAuthor | undefined {
  if (!author?.name) {
    return undefined;
  }

  const badges = readBadges(author.badges);

  return {
    id: author.id,
    name: author.name,
    avatarUrl: absoluteUrl(author.thumbnails?.[0]?.url),
    ...badges,
    moderator: badges.moderator || Boolean(author.is_moderator),
    verified:
      badges.verified ||
      Boolean(author.is_verified || author.is_verified_artist),
  };
}

/** One chat item as a message, or nothing for items the chat does not show. */
export function parseLiveChatItem(
  item?: ItemLike | null,
): LiveChatMessage | undefined {
  if (!item?.id) {
    return undefined;
  }

  const base = {
    id: item.id,
    author: readAuthor(item.author),
    timestampText: readText(item.timestamp_text) || undefined,
  };

  switch (item.type) {
    case "LiveChatTextMessage":
      return {...base, kind: "text", text: readText(item.message)};
    case "LiveChatPaidMessage":
      return {
        ...base,
        kind: "paid",
        text: readText(item.message),
        amount: item.purchase_amount,
        colors: {
          background:
            argbToColor(item.body_background_color) ?? "rgba(30, 136, 229, 1)",
          header: argbToColor(item.header_background_color),
          text: argbToColor(item.body_text_color) ?? "rgba(255, 255, 255, 1)",
        },
      };
    case "LiveChatPaidSticker":
      return {
        ...base,
        kind: "sticker",
        text: item.sticker_accessibility_label ?? "",
        amount: item.purchase_amount,
        stickerUrl: absoluteUrl(item.sticker?.[0]?.url),
        colors: {
          background:
            argbToColor(item.background_color) ?? "rgba(30, 136, 229, 1)",
          text:
            argbToColor(item.money_chip_text_color) ?? "rgba(255, 255, 255, 1)",
        },
      };
    case "LiveChatMembershipItem":
      return {
        ...base,
        kind: "membership",
        text: readText(item.message),
        headline:
          readText(item.header_primary_text) ||
          readText(item.header_subtext) ||
          undefined,
      };
    case "LiveChatSponsorshipsGiftPurchaseAnnouncement": {
      const header = item.header;
      const name = readText(header?.author_name);

      return {
        ...base,
        kind: "gift",
        text: "",
        headline: readText(header?.primary_text) || undefined,
        author: name
          ? {
              id: item.author_external_channel_id,
              name,
              avatarUrl: absoluteUrl(header?.author_photo?.[0]?.url),
              ...readBadges(header?.author_badges),
            }
          : undefined,
      };
    }
    case "LiveChatSponsorshipsGiftRedemptionAnnouncement":
      return {...base, kind: "membership", text: readText(item.message)};
    case "LiveChatViewerEngagementMessage": {
      const text = readText(item.message);

      return text ? {...base, kind: "system", text} : undefined;
    }
    case "LiveChatModeChangeMessage": {
      const text = [readText(item.text), readText(item.subtext)]
        .filter(Boolean)
        .join(" – ");

      return text ? {...base, kind: "system", text} : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * The chat events an action stands for. Ticker, banner, poll, and tooltip
 * actions have no place in a message list and are left out.
 */
export function parseLiveChatAction(action: ActionLike): LiveChatEvent[] {
  switch (action.type) {
    case "AddChatItemAction": {
      const message = parseLiveChatItem(action.item);

      return message ? [{type: "add", message}] : [];
    }
    case "ReplaceChatItemAction": {
      const message = parseLiveChatItem(action.replacement_item);

      return message && action.target_item_id
        ? [{type: "replace", id: action.target_item_id, message}]
        : [];
    }
    case "MarkChatItemAsDeletedAction":
      return action.target_item_id
        ? [
            {
              type: "delete",
              id: action.target_item_id,
              text: readText(action.deleted_state_message),
            },
          ]
        : [];
    case "MarkChatItemsByAuthorAsDeletedAction":
      return action.external_channel_id
        ? [
            {
              type: "deleteByAuthor",
              authorId: action.external_channel_id,
              text: readText(action.deleted_state_message),
            },
          ]
        : [];
    case "RemoveChatItemAction":
      return action.target_item_id
        ? [{type: "remove", id: action.target_item_id}]
        : [];
    case "RemoveChatItemByAuthorAction":
      return action.external_channel_id
        ? [{type: "removeByAuthor", authorId: action.external_channel_id}]
        : [];
    case "ReplayChatItemAction":
      return (action.actions ?? []).flatMap(parseLiveChatAction);
    default:
      return [];
  }
}

/** The newest messages a chat keeps; YouTube's own client keeps about this many. */
export const liveChatMessageLimit = 200;

/**
 * Applies events to the message list, oldest first. A message that arrives
 * twice — the echo of one the viewer sent, or a page fetched again — replaces
 * the first copy instead of showing up twice.
 */
export function applyLiveChatEvents(
  messages: readonly LiveChatMessage[],
  events: readonly LiveChatEvent[],
  limit = liveChatMessageLimit,
): LiveChatMessage[] {
  if (events.length === 0) {
    return messages as LiveChatMessage[];
  }

  let next = [...messages];

  for (const event of events) {
    switch (event.type) {
      case "add": {
        const index = next.findIndex(
          message => message.id === event.message.id,
        );

        if (index === -1) {
          next.push(event.message);
        } else {
          next[index] = event.message;
        }
        break;
      }
      case "replace":
        next = next.map(message =>
          message.id === event.id ? event.message : message,
        );
        break;
      case "delete":
        next = next.map(message =>
          message.id === event.id
            ? {...message, deletedText: event.text}
            : message,
        );
        break;
      case "deleteByAuthor":
        next = next.map(message =>
          message.author?.id === event.authorId
            ? {...message, deletedText: event.text}
            : message,
        );
        break;
      case "remove":
        next = next.filter(message => message.id !== event.id);
        break;
      case "removeByAuthor":
        next = next.filter(message => message.author?.id !== event.authorId);
        break;
    }
  }

  return next.length > limit ? next.slice(next.length - limit) : next;
}
