import type {ImportedTrack} from "./types.ts";
import {normalizeForMatch} from "../utils/music/trackMatching.ts";

/**
 * Identifies a source track across syncs, in order of reliability: the
 * source's own id, the ISRC, then normalized artist and title. A CSV without
 * ids still syncs, only less precisely.
 */
export function sourceKeyOf(track: ImportedTrack) {
  if (track.sourceUri) {
    return track.sourceUri;
  }
  if (track.isrc) {
    return `isrc:${track.isrc.toUpperCase()}`;
  }
  const artist = normalizeForMatch(track.artists[0] ?? "");
  return `norm:${artist}|${normalizeForMatch(track.title)}`;
}

export interface KeyedTrack {
  track: ImportedTrack;
  position: number;
  sourceKey: string;
  /** Counts earlier entries with the same key, so duplicates stay distinct. */
  occurrence: number;
}

export function keyTracks(tracks: ImportedTrack[]): KeyedTrack[] {
  const seen = new Map<string, number>();
  return tracks.map((track, position) => {
    const sourceKey = sourceKeyOf(track);
    const occurrence = seen.get(sourceKey) ?? 0;
    seen.set(sourceKey, occurrence + 1);
    return {track, position, sourceKey, occurrence};
  });
}

/** Identity of one entry, unique within a snapshot. */
export function entryId(entry: {sourceKey: string; occurrence: number}) {
  return `${entry.sourceKey}#${entry.occurrence}`;
}

/**
 * FNV-1a over the ordered entry ids. Only compared for equality ("did the
 * source change?"), so a small non-cryptographic hash is enough.
 */
export function sourceHash(entries: {sourceKey: string; occurrence: number}[]) {
  let hash = 0x811c9dc5;
  const text = entries.map(entryId).join("\n");
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${entries.length}:${hash.toString(16).padStart(8, "0")}`;
}
