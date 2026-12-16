import {
  normalizeForMatch,
  tokenize as tokens,
  unrequestedVersions,
} from "../utils/music/trackMatching.ts";

/** A search result reduced to what ranking needs. */
export interface SiriSearchCandidate {
  title: string;
  artists: string[];
  type: "song" | "video" | "album" | "artist" | "playlist" | "unknown";
}

export interface SiriRankQuery {
  title: string;
  artist?: string;
}

export {normalizeForMatch};

function titleScore(query: string, candidate: string) {
  const q = normalizeForMatch(query);
  const c = normalizeForMatch(candidate);
  if (!q || !c) {
    return 0;
  }
  if (q === c) {
    return 100;
  }
  if (c.startsWith(`${q} `) || q.startsWith(`${c} `)) {
    return 60;
  }
  const queryTokens = tokens(query);
  const candidateTokens = new Set(tokens(candidate));
  const matched = queryTokens.filter(t => candidateTokens.has(t)).length;
  if (matched === queryTokens.length) {
    return 40;
  }
  return Math.round((matched / queryTokens.length) * 30);
}

function artistScore(query: string | undefined, artists: string[]) {
  if (!query) {
    return 0;
  }
  const q = normalizeForMatch(query);
  const matches = artists.some(artist => {
    const a = normalizeForMatch(artist);
    return a === q || a.includes(q) || q.includes(a);
  });
  return matches ? 50 : -20;
}

function versionPenalty(query: SiriRankQuery, candidate: SiriSearchCandidate) {
  return unrequestedVersions(
    `${query.title} ${query.artist ?? ""}`,
    [candidate.title, ...candidate.artists].join(" "),
  ).length;
}

export function scoreSiriCandidate(
  query: SiriRankQuery,
  candidate: SiriSearchCandidate,
) {
  return (
    titleScore(query.title, candidate.title) +
    artistScore(query.artist, candidate.artists) -
    versionPenalty(query, candidate) * 40 +
    (candidate.type === "song" ? 10 : 0)
  );
}

/**
 * Picks the result that best matches what was spoken. YouTube's own order
 * breaks ties, so a result is only skipped when another one clearly fits
 * better. Returns -1 for an empty list.
 */
export function rankSiriSearchResults(
  query: SiriRankQuery,
  candidates: SiriSearchCandidate[],
) {
  let bestIndex = -1;
  let bestScore = -Infinity;
  candidates.forEach((candidate, index) => {
    // A small malus per position keeps YouTube's order among equal matches.
    const score = scoreSiriCandidate(query, candidate) - index;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  return bestIndex;
}
