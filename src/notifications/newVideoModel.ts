/**
 * Decides which videos of the subscriptions feed are worth a notification.
 *
 * Kept free of React Native imports so the Node test runner can load it.
 */

/** The parts of a feed entry the check needs. */
export interface FeedVideo {
  id: string;
  title: string;
  channel?: string;
  /** Shorts are remembered, but not announced. */
  short?: boolean;
}

export interface NewVideoState {
  /**
   * Which account and channel the list belongs to. After a switch the feed is
   * a different one, and none of its videos are news.
   */
  account: string;
  /** Known video ids, latest first. */
  seen: string[];
}

export type NewVideoNotice =
  | {kind: "video"; video: FeedVideo}
  | {kind: "summary"; count: number; channels: string[]};

/** Enough for several feed pages; the first page is all a check loads. */
export const MAX_SEEN_VIDEOS = 600;
/** Above this, one summary replaces the single notifications. */
export const MAX_SINGLE_NOTICES = 3;
/** Channels a summary names. */
const MAX_SUMMARY_CHANNELS = 3;

/**
 * A short, one-way id of the signed-in identity, so the stored state holds no
 * credentials (FNV-1a).
 */
export function accountFingerprint(refreshToken: string, pageId = ""): string {
  let hash = 0x811c9dc5;
  for (const char of `${refreshToken}|${pageId}`) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

/** Adds the feed's videos to the known ones. */
export function rememberVideos(
  state: NewVideoState | undefined,
  account: string,
  ids: readonly string[],
): NewVideoState {
  const known = state?.account === account ? state.seen : [];
  return {
    account,
    seen: [...new Set([...ids, ...known])].slice(0, MAX_SEEN_VIDEOS),
  };
}

/**
 * The videos published since the last check, in feed order.
 *
 * Without a state for this account there is nothing to compare with, so the
 * first check announces nothing. The feed runs from new to old: an unknown
 * video below every known one only moved up because entries above it
 * disappeared, and is not new.
 */
export function findNewVideos(
  state: NewVideoState | undefined,
  account: string,
  feed: readonly FeedVideo[],
): FeedVideo[] {
  if (state?.account !== account) {
    return [];
  }
  const seen = new Set(state.seen);
  const lastKnown = feed.findLastIndex(video => seen.has(video.id));
  const candidates = lastKnown < 0 ? feed : feed.slice(0, lastKnown);
  const found = new Map<string, FeedVideo>();
  for (const video of candidates) {
    if (!video.short && !seen.has(video.id) && !found.has(video.id)) {
      found.set(video.id, video);
    }
  }
  return [...found.values()];
}

/** One notification per video, or a single summary when there are many. */
export function toNotices(videos: readonly FeedVideo[]): NewVideoNotice[] {
  if (videos.length <= MAX_SINGLE_NOTICES) {
    return videos.map(video => ({kind: "video", video}));
  }
  const channels = new Set(
    videos.flatMap(video => (video.channel ? [video.channel] : [])),
  );
  return [
    {
      kind: "summary",
      count: videos.length,
      channels: [...channels].slice(0, MAX_SUMMARY_CHANNELS),
    },
  ];
}

export type NotificationTarget =
  | {kind: "video"; videoId: string}
  | {kind: "subscriptions"};

/** What a tap on a notification opens; undefined for foreign data. */
export function parseNotificationData(
  data: unknown,
): NotificationTarget | undefined {
  const {kind, videoId} = (data ?? {}) as Record<string, unknown>;
  if (kind === "video" && typeof videoId === "string" && videoId) {
    return {kind, videoId};
  }
  return kind === "subscriptions" ? {kind} : undefined;
}
