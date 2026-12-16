import type {MusicSearch} from "./matchTracks";
import type {MusicCandidate} from "./types";

import {Innertube, YTNodes} from "@/utils/Youtube";

/** Later results are rarely the track; fewer keeps scoring cheap. */
const MAX_RESULTS = 10;

function toCandidate(
  item: YTNodes.MusicResponsiveListItem,
  type: "song" | "video",
): MusicCandidate | undefined {
  if (!item.id) {
    return undefined;
  }
  const title =
    item.title ?? item.name ?? item.flex_columns[0]?.title?.text ?? "";
  const artists = (item.artists ?? item.authors ?? [])
    .map(artist => artist.name)
    .concat(item.author ? [item.author.name] : [])
    .filter(Boolean);
  const seconds = item.duration?.seconds;
  return {
    videoId: item.id,
    title,
    artists,
    album: item.album?.name,
    durationMs: seconds ? seconds * 1000 : undefined,
    thumbnailUrl: item.thumbnail?.contents?.[0]?.url,
    explicit: item.badges?.some(badge =>
      /explicit/i.test(
        (badge as {label?: string; icon_type?: string}).label ??
          (badge as {icon_type?: string}).icon_type ??
          "",
      ),
    ),
    type,
  };
}

/**
 * YouTube Music search for the importer. Searching works signed out, so this
 * runs on the classic session, like Siri.
 */
export function createYouTubeMusicSearch(youtube: Innertube): MusicSearch {
  return async (query, type) => {
    const search = await youtube.music.search(query, {type});
    const items =
      search.contents?.firstOfType(YTNodes.MusicShelf)?.contents ?? [];
    return items
      .slice(0, MAX_RESULTS)
      .map(item => toCandidate(item, type))
      .filter((candidate): candidate is MusicCandidate => !!candidate);
  };
}
