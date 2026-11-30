import type {Innertube} from "../Youtube";
import {
  type MusicVideoCandidate,
  type SearchItemLike,
  type SongReference,
  musicVideoSearchQuery,
  pickMusicVideo,
  toMusicVideoCandidates,
} from "./MusicVideoMatch";

/** One search per song and app run; results include "no video". */
const cache = new Map<string, Promise<MusicVideoCandidate | undefined>>();

export function findMusicVideo(
  youtube: Innertube,
  song: SongReference,
): Promise<MusicVideoCandidate | undefined> {
  const cached = cache.get(song.id);
  if (cached) {
    return cached;
  }
  const request = youtube.music
    .search(musicVideoSearchQuery(song), {type: "video"})
    .then(result => {
      const items = (result.contents ?? []).flatMap(
        section =>
          ((section as {contents?: unknown[]}).contents ??
            []) as SearchItemLike[],
      );
      return pickMusicVideo(song, toMusicVideoCandidates(items));
    });
  cache.set(song.id, request);
  // A failed search may succeed later; only answers are kept.
  request.catch(() => cache.delete(song.id));
  return request;
}
