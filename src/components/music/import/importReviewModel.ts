import type {MusicCandidate, TrackMatch} from "../../../musicImport/types.ts";

export type ReviewFilter = "all" | "uncertain" | "notFound" | "excluded";

export const REVIEW_FILTERS: ReviewFilter[] = [
  "all",
  "uncertain",
  "notFound",
  "excluded",
];

export type MatchCategory = "matched" | "uncertain" | "notFound" | "excluded";

/** Where a track shows up in the review filters. */
export function matchCategory(match: TrackMatch): MatchCategory {
  if (match.excluded) {
    return "excluded";
  }
  if (!match.selected) {
    return "notFound";
  }
  return match.confidence === "low" && !match.manual ? "uncertain" : "matched";
}

export interface ReviewRow {
  match: TrackMatch;
  /** Position in the full match list; actions refer to it. */
  index: number;
}

export function filterMatches(
  matches: TrackMatch[],
  filter: ReviewFilter,
): ReviewRow[] {
  return matches
    .map((match, index) => ({match, index}))
    .filter(({match}) => filter === "all" || matchCategory(match) === filter);
}

/** "3:45" for a duration in milliseconds. */
export function formatTrackDuration(durationMs?: number) {
  if (!durationMs) {
    return undefined;
  }
  const seconds = Math.round(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** One line "Artist A, Artist B · 3:45" for a result. */
export function candidateSubtitle(candidate: MusicCandidate) {
  return [
    candidate.artists.join(", "),
    formatTrackDuration(candidate.durationMs),
  ]
    .filter(Boolean)
    .join(" · ");
}
