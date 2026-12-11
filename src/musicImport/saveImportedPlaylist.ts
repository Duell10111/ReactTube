import type {ImportTargetKind, MusicCandidate, TrackMatch} from "./types.ts";

/**
 * Videos sent per request. A conservative start value: not yet measured
 * against the TV client with a signed-in account. Larger batches gain little
 * and make a failure cost more.
 */
export const YOUTUBE_CHUNK_SIZE = 50;
/** YouTube rejects additions beyond this many entries per playlist. */
export const YOUTUBE_PLAYLIST_LIMIT = 5000;

export function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0) {
    throw new Error("Chunk size must be positive");
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/** The tracks to save: selected, not excluded, each video once, in order. */
export function selectedCandidates(matches: TrackMatch[]): MusicCandidate[] {
  const seen = new Set<string>();
  const result: MusicCandidate[] = [];
  for (const match of matches) {
    const candidate = match.selected;
    if (!match.excluded && candidate && !seen.has(candidate.videoId)) {
      seen.add(candidate.videoId);
      result.push(candidate);
    }
  }
  return result;
}

export interface YouTubePlaylistWriter {
  /** Creates a private playlist and returns its id. */
  create(name: string, videoIds: string[]): Promise<string>;
  add(playlistId: string, videoIds: string[]): Promise<void>;
}

export interface SaveProgress {
  playlistId?: string;
  /** How many of `videoIds` are stored in the playlist. */
  saved: number;
  total: number;
  /** Set when a step failed; `saved` tells where a retry continues. */
  error?: unknown;
}

/**
 * Creates the playlist with the first chunk and appends the rest chunk by
 * chunk. A failing chunk keeps the playlist and what was saved so far; pass
 * the returned progress back in as `resume` to continue without duplicates.
 * Nothing is rolled back silently.
 */
export async function saveToYouTube(
  name: string,
  videoIds: string[],
  writer: YouTubePlaylistWriter,
  options: {
    chunkSize?: number;
    resume?: SaveProgress;
    onProgress?: (progress: SaveProgress) => void;
  } = {},
): Promise<SaveProgress> {
  const chunkSize = options.chunkSize ?? YOUTUBE_CHUNK_SIZE;
  const ids = videoIds.slice(0, YOUTUBE_PLAYLIST_LIMIT);
  let progress: SaveProgress = {
    playlistId: options.resume?.playlistId,
    saved: options.resume?.playlistId ? options.resume.saved : 0,
    total: ids.length,
  };

  try {
    if (!progress.playlistId) {
      const first = ids.slice(0, chunkSize);
      const playlistId = await writer.create(name, first);
      progress = {...progress, playlistId, saved: first.length};
      options.onProgress?.(progress);
    }
    for (const part of chunk(ids.slice(progress.saved), chunkSize)) {
      await writer.add(progress.playlistId!, part);
      progress = {...progress, saved: progress.saved + part.length};
      options.onProgress?.(progress);
    }
    return progress;
  } catch (error) {
    return {...progress, error};
  }
}

/** A track as stored in a local playlist, with the metadata already known. */
export interface LocalPlaylistTrack {
  videoId: string;
  title: string;
  author?: string;
  durationSeconds?: number;
  coverUrl?: string;
}

export function toLocalTracks(
  candidates: MusicCandidate[],
): LocalPlaylistTrack[] {
  return candidates.map(candidate => ({
    videoId: candidate.videoId,
    title: candidate.title,
    author: candidate.artists.join(", ") || undefined,
    durationSeconds: candidate.durationMs
      ? Math.round(candidate.durationMs / 1000)
      : undefined,
    coverUrl: candidate.thumbnailUrl,
  }));
}

export interface ImportTargetChoice {
  kind: ImportTargetKind;
  available: ImportTargetKind[];
}

/**
 * Targets the user can pick. Saving at YouTube needs a usable session; the
 * device is always possible. Signed in, YouTube Music is the default, as
 * the plan proposes; the choice is never switched on errors.
 */
export function importTargets(signedIn: boolean): ImportTargetChoice {
  return signedIn
    ? {kind: "youtube", available: ["youtube", "local"]}
    : {kind: "local", available: ["local"]};
}
