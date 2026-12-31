/**
 * Decisions behind SponsorBlock: which segment categories exist, which of them
 * the user wants skipped, and where a skip lands.
 *
 * Kept free of React Native imports so the Node test runner can load it.
 */

import type {AppSettings} from "@/context/AppDataContext";

/** Categories the app can skip, in the order the settings list them. */
export const SPONSOR_BLOCK_CATEGORIES = [
  "sponsor",
  "selfpromo",
  "interaction",
  "intro",
  "outro",
  "preview",
  "hook",
  "filler",
  "music_offtopic",
] as const;

export type SponsorBlockCategory = (typeof SPONSOR_BLOCK_CATEGORIES)[number];

/** A mode instead of a boolean, so further modes need no migration. */
export type SponsorBlockMode = "auto" | "off";

export type SponsorBlockCategoryModes = Partial<
  Record<SponsorBlockCategory, SponsorBlockMode>
>;

export interface SkipSegment {
  id: string;
  start: number;
  end: number;
  category: SponsorBlockCategory;
}

type SponsorBlockSettings = Pick<
  AppSettings,
  "sponsorBlockEnabled" | "sponsorBlockCategories"
>;

/**
 * Seeking to the very end does not reliably end playback, so a skip that
 * reaches it stops this far before and lets the player finish on its own.
 */
const END_MARGIN_SECONDS = 0.5;

/** Whether SponsorBlock runs at all; unset means on. */
export function isSponsorBlockEnabled(settings: SponsorBlockSettings): boolean {
  return settings.sponsorBlockEnabled !== false;
}

/** The mode of a category; unless chosen, only sponsors are skipped. */
export function sponsorBlockMode(
  settings: SponsorBlockSettings,
  category: SponsorBlockCategory,
): SponsorBlockMode {
  const stored = settings.sponsorBlockCategories?.[category];
  if (stored === "auto" || stored === "off") {
    return stored;
  }
  return category === "sponsor" ? "auto" : "off";
}

/** The categories to skip; empty while SponsorBlock is turned off. */
export function activeSponsorBlockCategories(
  settings: SponsorBlockSettings,
): SponsorBlockCategory[] {
  return isSponsorBlockEnabled(settings)
    ? SPONSOR_BLOCK_CATEGORIES.filter(
        category => sponsorBlockMode(settings, category) === "auto",
      )
    : [];
}

/**
 * The stored modes with one category flipped. Returns the whole object because
 * the settings store merges only the top level.
 */
export function toggleSponsorBlockCategory(
  settings: SponsorBlockSettings,
  category: SponsorBlockCategory,
): SponsorBlockCategoryModes {
  return {
    ...settings.sponsorBlockCategories,
    [category]:
      sponsorBlockMode(settings, category) === "auto" ? "off" : "auto",
  };
}

/**
 * Asks for every category, not only the active ones, so a changed setting
 * applies to the running video. Without `categories` the API answers with
 * sponsors only.
 */
export function sponsorBlockUrl(videoID: string): string {
  return (
    "https://sponsor.ajay.app/api/skipSegments?" +
    new URLSearchParams({
      videoID,
      categories: JSON.stringify(SPONSOR_BLOCK_CATEGORIES),
      actionTypes: JSON.stringify(["skip"]),
    }).toString()
  );
}

/** Reads the API response, dropping entries the app cannot skip. */
export function parseSkipSegments(response: unknown): SkipSegment[] {
  if (!Array.isArray(response)) {
    return [];
  }
  return response
    .flatMap((entry): SkipSegment[] => {
      const [start, end] = Array.isArray(entry?.segment) ? entry.segment : [];
      const valid =
        typeof entry?.UUID === "string" &&
        entry.actionType === "skip" &&
        SPONSOR_BLOCK_CATEGORIES.includes(entry.category) &&
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        end > start;
      return valid
        ? [{id: entry.UUID, start, end, category: entry.category}]
        : [];
    })
    .sort((a, b) => a.start - b.start);
}

export interface SegmentSkip {
  /** Where playback continues. */
  target: number;
  /** Category of the segment playback is in, for the notice. */
  category: SponsorBlockCategory;
  /** Every segment this skip covers. */
  ids: string[];
}

/**
 * The skip due at `time`, if any. Overlapping segments become a single skip.
 * Segments in `handledIds` were skipped before and are left alone, so the user
 * can seek back and watch them.
 *
 * `segments` must be sorted by start, as `parseSkipSegments` returns them.
 */
export function findSegmentSkip(
  segments: readonly SkipSegment[],
  time: number,
  duration: number,
  handledIds: ReadonlySet<string>,
): SegmentSkip | undefined {
  // Players report 0 until the video has loaded and moved to its resume
  // position; skipping a segment at the start then would get lost.
  if (!(time > 0) || !(duration > 0)) {
    return undefined;
  }

  const open = segments.filter(segment => !handledIds.has(segment.id));
  const current = open.find(
    segment => segment.start <= time && segment.end > time,
  );
  if (!current) {
    return undefined;
  }

  let end = current.end;
  const ids: string[] = [];
  for (const segment of open) {
    if (segment.end > time && segment.start <= end) {
      end = Math.max(end, segment.end);
      ids.push(segment.id);
    }
  }

  const target = Math.min(end, duration - END_MARGIN_SECONDS);
  return target > time ? {target, category: current.category, ids} : undefined;
}
