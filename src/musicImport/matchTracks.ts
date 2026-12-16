import type {
  ImportedTrack,
  MatchConfidence,
  MusicCandidate,
  TrackMatch,
} from "./types.ts";
import {
  artistSimilarity,
  normalizeForMatch,
  titleSimilarity,
  unrequestedVersions,
  versionTagsOf,
} from "../utils/music/trackMatching.ts";

/** Scores at or above this can be accepted without a look (see `classify`). */
export const HIGH_CONFIDENCE_SCORE = 72;
/** Below this the best result is not offered as a match at all. */
export const LOW_CONFIDENCE_SCORE = 40;
/** How many other results the review offers per track. */
export const ALTERNATIVE_COUNT = 3;

export interface CandidateScore {
  score: number;
  titleSimilarity: number;
  artistSimilarity: number;
  /** Live, remix, cover… on the result although the source has none. */
  unrequestedVersions: number;
}

function durationScore(sourceMs?: number, candidateMs?: number) {
  if (!sourceMs || !candidateMs) {
    return 0;
  }
  const difference = Math.abs(sourceMs - candidateMs) / 1000;
  if (difference <= 3) {
    return 15;
  }
  if (difference <= 7) {
    return 8;
  }
  if (difference <= 15) {
    return 0;
  }
  return difference <= 30 ? -25 : -40;
}

/**
 * Music videos are often titled "Artist - Title (Official Video)" and
 * uploaded by a label channel. Their left part is scored as artist, too.
 */
function candidateVariants(candidate: MusicCandidate) {
  const variants = [{title: candidate.title, artists: candidate.artists}];
  const split = candidate.title.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (candidate.type === "video" && split) {
    variants.push({
      title: split[2],
      artists: [split[1], ...candidate.artists],
    });
  }
  return variants;
}

function scoreOriented(
  track: ImportedTrack,
  candidate: MusicCandidate,
): CandidateScore {
  const sourceText = `${track.title} ${track.artists.join(" ")}`;
  const offeredText = `${candidate.title} ${candidate.artists.join(" ")}`;
  let best = {title: 0, artist: 0};
  for (const variant of candidateVariants(candidate)) {
    const title = titleSimilarity(track.title, variant.title);
    const artist = artistSimilarity(track.artists, variant.artists);
    if (title * 50 + artist * 30 > best.title * 50 + best.artist * 30) {
      best = {title, artist};
    }
  }
  const unrequested = unrequestedVersions(sourceText, offeredText).length;
  const offeredTags = versionTagsOf(offeredText);
  const missing = versionTagsOf(sourceText).filter(
    tag => !offeredTags.includes(tag),
  ).length;
  const explicitMismatch =
    track.explicit !== undefined &&
    candidate.explicit !== undefined &&
    track.explicit !== candidate.explicit;

  const score =
    best.title * 50 +
    // Without an artist the title alone has to carry the match.
    (track.artists.length > 0 ? best.artist * 30 : 10) +
    durationScore(track.durationMs, candidate.durationMs) -
    unrequested * 30 -
    missing * 15 -
    (explicitMismatch ? 3 : 0) +
    (candidate.type === "song" ? 3 : 0);

  return {
    score: Math.round(score * 10) / 10,
    titleSimilarity: best.title,
    artistSimilarity: best.artist,
    unrequestedVersions: unrequested,
  };
}

function swapped(track: ImportedTrack): ImportedTrack | undefined {
  if (!track.orderUncertain || track.artists.length !== 1) {
    return undefined;
  }
  return {...track, title: track.artists[0], artists: [track.title]};
}

export function scoreCandidate(
  track: ImportedTrack,
  candidate: MusicCandidate,
): CandidateScore {
  const straight = scoreOriented(track, candidate);
  const other = swapped(track);
  if (!other) {
    return straight;
  }
  const reversed = scoreOriented(other, candidate);
  return reversed.score > straight.score ? reversed : straight;
}

export function classify(
  track: ImportedTrack,
  score: CandidateScore | undefined,
): MatchConfidence {
  if (!score || score.score < LOW_CONFIDENCE_SCORE) {
    return "none";
  }
  const artistConfirmed =
    track.artists.length > 0 && score.artistSimilarity >= 0.8;
  return score.score >= HIGH_CONFIDENCE_SCORE &&
    score.titleSimilarity >= 0.85 &&
    artistConfirmed &&
    score.unrequestedVersions === 0
    ? "high"
    : "low";
}

/** Ranks the results and turns them into a match with alternatives. */
export function evaluateCandidates(
  track: ImportedTrack,
  candidates: MusicCandidate[],
): TrackMatch {
  const seen = new Set<string>();
  const ranked = candidates
    .filter(candidate => {
      if (seen.has(candidate.videoId)) {
        return false;
      }
      seen.add(candidate.videoId);
      return true;
    })
    // The index keeps YouTube's order among equal scores.
    .map((candidate, index) => ({
      candidate,
      score: scoreCandidate(track, candidate),
      index,
    }))
    .sort((a, b) => b.score.score - a.score.score || a.index - b.index);

  const best = ranked[0];
  const confidence = classify(track, best?.score);
  const selected = confidence === "none" ? undefined : best.candidate;
  return {
    track,
    confidence,
    selected,
    alternatives: ranked
      .filter(entry => entry.candidate !== selected)
      .slice(0, ALTERNATIVE_COUNT)
      .map(entry => entry.candidate),
    excluded: false,
  };
}

/**
 * The search text for a track: the title without "(feat. …)", "[From …]" or
 * "- 2011 Remaster", plus the main artist. Version words such as "Live" stay,
 * so the search can find that version.
 */
export function searchQueryFor(track: ImportedTrack) {
  const keepIfVersion = (match: string) =>
    versionTagsOf(match).length > 0 ? match : " ";
  const title = track.title
    .replace(/[([{][^)\]}]*[)\]}]/g, keepIfVersion)
    .replace(/\s(?:feat|ft|featuring)\.?\s.*$/i, " ")
    .replace(/\s[-–—]\s.*$/, keepIfVersion)
    .replace(/\s+/g, " ")
    .trim();
  return [title || track.title, track.artists[0]].filter(Boolean).join(" ");
}

/** Equal tracks (duplicates in one playlist) share one search. */
export function matchCacheKey(track: ImportedTrack) {
  const duration = track.durationMs ? Math.round(track.durationMs / 5000) : "";
  return `${normalizeForMatch(track.artists[0] ?? "")}|${normalizeForMatch(
    track.title,
  )}|${versionTagsOf(track.title).join(",")}|${duration}`;
}

export type MusicSearch = (
  query: string,
  type: "song" | "video",
) => Promise<MusicCandidate[]>;

export class MatchAbortedError extends Error {
  constructor() {
    super("Matching was cancelled");
    this.name = "MatchAbortedError";
  }
}

export interface MatchOptions {
  search: MusicSearch;
  /** Parallel searches; kept low against YouTube's bot checks. */
  concurrency?: number;
  /** Pause after each search of a worker. */
  delayMs?: number;
  /** Upper bound for the pause after failures. */
  maxDelayMs?: number;
  /** After this many failures in a row the remaining tracks are skipped. */
  maxConsecutiveFailures?: number;
  signal?: AbortSignal;
  /** Matches from an earlier, interrupted run; their tracks are skipped. */
  existing?: (TrackMatch | undefined)[];
  onMatch?: (index: number, match: TrackMatch) => void;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

async function matchOne(
  track: ImportedTrack,
  search: MusicSearch,
): Promise<TrackMatch> {
  const query = searchQueryFor(track);
  const songs = await search(query, "song");
  const songMatch = evaluateCandidates(track, songs);
  if (songMatch.confidence === "high") {
    return songMatch;
  }
  // Not everything is released as a song on YouTube Music; also look at
  // videos, as Siri does.
  const videos = await search(query, "video");
  return evaluateCandidates(track, [...songs, ...videos]);
}

function failedMatch(track: ImportedTrack): TrackMatch {
  return {
    track,
    confidence: "none",
    alternatives: [],
    excluded: false,
    failed: true,
  };
}

/**
 * Searches YouTube Music for every track. Failed searches do not stop the
 * run: they are marked `failed`, the pace slows down, and the caller can
 * retry them later. Throws `MatchAbortedError` when `signal` aborts.
 */
export async function matchTracks(
  tracks: ImportedTrack[],
  options: MatchOptions,
): Promise<TrackMatch[]> {
  const {
    search,
    concurrency = 2,
    delayMs = 300,
    maxDelayMs = 8000,
    maxConsecutiveFailures = 5,
    signal,
    existing = [],
    onMatch,
    sleep = defaultSleep,
  } = options;

  const results: (TrackMatch | undefined)[] = tracks.map((_, index) => {
    const previous = existing[index];
    return previous && !previous.failed ? previous : undefined;
  });
  const cache = new Map<string, Promise<TrackMatch>>();
  let next = 0;
  let pause = delayMs;
  let consecutiveFailures = 0;

  const worker = async () => {
    while (next < tracks.length) {
      if (signal?.aborted) {
        throw new MatchAbortedError();
      }
      const index = next++;
      if (results[index]) {
        continue;
      }
      const track = tracks[index];
      let match: TrackMatch;
      if (consecutiveFailures >= maxConsecutiveFailures) {
        match = failedMatch(track);
      } else {
        const key = matchCacheKey(track);
        let pending = cache.get(key);
        const cached = !!pending;
        if (!pending) {
          pending = matchOne(track, search);
          cache.set(key, pending);
        }
        try {
          match = {...(await pending), track};
          consecutiveFailures = 0;
          pause = Math.max(delayMs, pause / 2);
        } catch {
          cache.delete(key);
          if (signal?.aborted) {
            throw new MatchAbortedError();
          }
          consecutiveFailures++;
          pause = Math.min(maxDelayMs, Math.max(pause, 250) * 2);
          match = failedMatch(track);
        }
        if (!cached) {
          await sleep(pause);
        }
      }
      results[index] = match;
      onMatch?.(index, match);
    }
  };

  await Promise.all(
    Array.from({length: Math.max(1, concurrency)}, () => worker()),
  );
  if (signal?.aborted) {
    throw new MatchAbortedError();
  }
  return results as TrackMatch[];
}

/** Counts for the summary line of the review. */
export function summarizeMatches(matches: TrackMatch[]) {
  let matched = 0;
  let uncertain = 0;
  let notFound = 0;
  let excluded = 0;
  let failed = 0;
  for (const match of matches) {
    if (match.excluded) {
      excluded++;
    } else if (match.failed) {
      failed++;
    } else if (!match.selected) {
      notFound++;
    } else if (match.confidence === "low" && !match.manual) {
      uncertain++;
    } else {
      matched++;
    }
  }
  return {
    total: matches.length,
    matched,
    uncertain,
    notFound,
    excluded,
    failed,
  };
}
