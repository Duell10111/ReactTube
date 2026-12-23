// Relative with extension: the Node test runner resolves no path aliases.
import {
  resolveNextVideo,
  type NextVideoTarget,
} from "../endcard/endscreenModel.ts";

import type {ElementData, YTVideoInfo} from "@/extraction/Types";
import type {YTNodes} from "@/utils/Youtube";

/**
 * Autoplay of the phone/tablet player, kept free of React Native so it can be
 * tested on its own.
 */

/** YouTube's mobile app counts down five seconds before the next video. */
export const AUTOPLAY_COUNTDOWN_SECONDS = 5;

/** Autoplay is on unless the user turned it off, as on YouTube. */
export function isAutoplayEnabled(settings: {
  autoplayEnabled?: boolean;
}): boolean {
  return settings.autoplayEnabled !== false;
}

export interface UpNextVideo {
  videoId: string;
  navEndpoint?: YTNodes.NavigationEndpoint;
  /** Known up front when the video is in the playlist or the feed. */
  title?: string;
  author?: string;
  thumbnailUrl?: string;
}

type UpNextSource = Pick<YTVideoInfo, "playlist"> & {
  originalData: {
    autoplay_video_endpoint?: YTNodes.NavigationEndpoint | null;
  };
};

function isPlayableVideo(element: ElementData) {
  return element.type === "video" || element.type === "mix";
}

function preview(element: ElementData | undefined) {
  if (!element) {
    return {};
  }
  return {
    title: element.title,
    author: "author" in element ? element.author?.name : undefined,
    thumbnailUrl: element.thumbnailImage?.url,
  };
}

/**
 * What autoplay starts after `video`: the next playlist entry, otherwise
 * YouTube's own autoplay pick. The stream clients of the phone do not always
 * return that pick, so the first video of the watch-next feed stands in for
 * it, which is what YouTube shows as "Up next" there anyway.
 *
 * Without a next playlist entry (no playlist, or its last entry is playing),
 * videos in `recentlyPlayed` are passed over: YouTube
 * picks without knowing what played before, so two related videos often
 * suggest each other and next would bounce between them. Only when every
 * candidate was played already does the plain pick play.
 *
 * Title and thumbnail come along when the playlist or the feed already has
 * them, so the countdown can show them without another request.
 */
export function resolveUpNext(
  video: UpNextSource,
  watchNextFeed: readonly ElementData[] | undefined,
  recentlyPlayed: ReadonlySet<string> = new Set(),
): UpNextVideo | undefined {
  const target: NextVideoTarget = resolveNextVideo(video);
  const feed = (watchNextFeed ?? []).filter(isPlayableVideo);
  const playlistEntries = video.playlist?.content ?? [];
  // Resolved without the autoplay pick, only a next playlist entry is left.
  // Looking the target up in the playlist is not enough: after the last entry
  // the autoplay pick can point back to an earlier one.
  const fromPlaylist =
    resolveNextVideo({
      ...video,
      originalData: {autoplay_video_endpoint: null},
    }).videoId !== undefined;

  if (target.videoId && (fromPlaylist || !recentlyPlayed.has(target.videoId))) {
    const known =
      playlistEntries.find(entry => entry.id === target.videoId) ??
      feed.find(entry => entry.id === target.videoId);
    return {
      videoId: target.videoId,
      navEndpoint: target.navEndpoint,
      ...preview(known),
    };
  }

  const fresh = feed.find(entry => !recentlyPlayed.has(entry.id));
  const pick = fresh ?? (target.videoId ? undefined : feed[0]);
  if (!pick) {
    // Everything was played already: the plain pick rather than nothing.
    return target.videoId ? resolveUpNext(video, watchNextFeed) : undefined;
  }
  return {
    videoId: pick.id,
    navEndpoint: "navEndpoint" in pick ? pick.navEndpoint : undefined,
    ...preview(pick),
  };
}
