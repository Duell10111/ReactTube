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

/** The colours the SponsorBlock browser extension marks categories with. */
export const SPONSOR_BLOCK_COLORS: Record<SponsorBlockCategory, string> = {
  sponsor: "#00D400",
  selfpromo: "#FFFF00",
  interaction: "#CC00FF",
  intro: "#00FFFF",
  outro: "#0202ED",
  preview: "#008FD6",
  hook: "#395699",
  filler: "#7300FF",
  music_offtopic: "#FF9900",
};

/** What happens to a category, in the order a press on its row cycles. */
export const SPONSOR_BLOCK_MODES = ["off", "auto", "ask"] as const;

export type SponsorBlockMode = (typeof SPONSOR_BLOCK_MODES)[number];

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

/** How long the skip button stays after playback entered a segment. */
const ASK_VISIBLE_SECONDS = 10;

/** Offering to skip less than this is not worth a button. */
const ASK_MIN_REMAINING_SECONDS = 1;

/** How long an automatic skip can be undone. */
const UNDO_VISIBLE_SECONDS = 5;

/** Players land slightly off the requested position. */
const SEEK_TOLERANCE_SECONDS = 1;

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
  if (stored && SPONSOR_BLOCK_MODES.includes(stored)) {
    return stored;
  }
  return category === "sponsor" ? "auto" : "off";
}

/** The categories to skip or ask about; empty while SponsorBlock is off. */
export function activeSponsorBlockCategories(
  settings: SponsorBlockSettings,
): SponsorBlockCategory[] {
  return isSponsorBlockEnabled(settings)
    ? SPONSOR_BLOCK_CATEGORIES.filter(
        category => sponsorBlockMode(settings, category) !== "off",
      )
    : [];
}

/**
 * The stored modes with one category moved on to its next mode. Returns the
 * whole object because the settings store merges only the top level.
 */
export function cycleSponsorBlockCategory(
  settings: SponsorBlockSettings,
  category: SponsorBlockCategory,
): SponsorBlockCategoryModes {
  const index = SPONSOR_BLOCK_MODES.indexOf(
    sponsorBlockMode(settings, category),
  );
  return {
    ...settings.sponsorBlockCategories,
    [category]: SPONSOR_BLOCK_MODES[(index + 1) % SPONSOR_BLOCK_MODES.length],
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

/**
 * The skip to offer at `time`. Takes the segments of every active category:
 * skipping an "ask" segment also covers automatic ones that overlap it.
 */
export function findSegmentOffer(
  segments: readonly SkipSegment[],
  time: number,
  duration: number,
  handledIds: ReadonlySet<string>,
): SegmentSkip | undefined {
  const skip = findSegmentSkip(segments, time, duration, handledIds);
  return skip && skip.target - time >= ASK_MIN_REMAINING_SECONDS
    ? skip
    : undefined;
}

/**
 * Whether the skip button shows. On its own it only stays for a moment,
 * counted in video time so it remains while paused. Opening the player
 * controls brings it back for the rest of the segment.
 */
export function isOfferVisible(
  enteredAt: number,
  time: number,
  controlsVisible = false,
): boolean {
  return controlsVisible || time < enteredAt + ASK_VISIBLE_SECONDS;
}

/** Whether a skip that landed at `target` can still be undone. */
export function isUndoVisible(target: number, time: number): boolean {
  return (
    time >= target - SEEK_TOLERANCE_SECONDS &&
    time < target + UNDO_VISIBLE_SECONDS
  );
}

/** A segment on the seek bar, as fractions of its width. */
export interface SegmentMark {
  id: string;
  start: number;
  width: number;
  color: string;
}

/** Where the segments lie on the seek bar; empty until the length is known. */
export function getSegmentMarks(
  segments: readonly SkipSegment[],
  duration: number,
): SegmentMark[] {
  if (!(duration > 0)) {
    return [];
  }
  return segments.flatMap(segment => {
    // Submitted times can reach slightly past the end of the video.
    const start = Math.max(0, segment.start) / duration;
    const end = Math.min(segment.end, duration) / duration;
    return end > start
      ? [
          {
            id: segment.id,
            start,
            width: end - start,
            color: SPONSOR_BLOCK_COLORS[segment.category],
          },
        ]
      : [];
  });
}
