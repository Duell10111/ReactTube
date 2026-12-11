import {entryId, type KeyedTrack} from "./sourceKey.ts";
import type {
  ImportEntry,
  ImportEntryStatus,
  SyncMode,
  TrackMatch,
} from "./types.ts";

export interface SyncDiffInput {
  /** The snapshot stored after the last import or sync. */
  base: ImportEntry[];
  /** The freshly loaded source. */
  source: KeyedTrack[];
  /** Video ids currently in the target playlist. */
  targetVideoIds: Iterable<string>;
  mode: SyncMode;
  /**
   * The fresh source was capped (Spotify embed). An entry missing from it may
   * only have moved past the cap, so no removals are derived.
   */
  sourceTruncated?: boolean;
}

export interface SyncRemoval {
  videoId: string;
  entries: ImportEntry[];
}

export interface SyncDiff {
  /** New in the source; these go through matching and are appended. */
  toAdd: KeyedTrack[];
  /** Mirror mode only: videos to take out of the target. */
  toRemove: SyncRemoval[];
  /** Gone from the source (shown in both modes). */
  removedFromSource: ImportEntry[];
  /** Gone from the source, but the video is still used by another entry. */
  keptShared: ImportEntry[];
  /** Still in the source and handled as before. */
  unchanged: ImportEntry[];
  /** Still in the source, but the user deleted the video from the target. */
  skippedByUser: ImportEntry[];
  /** Missing from a capped source; kept, as nothing is known about them. */
  unseen: ImportEntry[];
}

const PLACED: ImportEntryStatus[] = ["matched", "manual"];

function isPlaced(entry: ImportEntry) {
  return !!entry.videoId && PLACED.includes(entry.status);
}

function updatedFromSource(entry: ImportEntry, keyed: KeyedTrack): ImportEntry {
  return {
    ...entry,
    position: keyed.position,
    title: keyed.track.title,
    artists: keyed.track.artists,
    durationMs: keyed.track.durationMs ?? entry.durationMs,
  };
}

/**
 * Three-way comparison of the last synced source (base), the fresh source
 * and the target as it is now. Pure, so it is fully covered by tests.
 *
 * - New source entries are returned for matching; nothing else is added.
 * - A placed entry whose video the user deleted from the target is a user
 *   decision: it is reported and becomes `excluded`, never re-added.
 * - Videos the user added to the target are never touched, since only
 *   videos of removed base entries are considered for removal.
 * - In mirror mode a removed entry's video is only removed when it is still
 *   in the target and no remaining entry uses it (removal by video id takes
 *   out every occurrence).
 */
export function diffPlaylistSync(input: SyncDiffInput): SyncDiff {
  const target = new Set(input.targetVideoIds);
  const baseById = new Map(input.base.map(entry => [entryId(entry), entry]));
  const sourceIds = new Set(input.source.map(entryId));

  const toAdd: KeyedTrack[] = [];
  const unchanged: ImportEntry[] = [];
  const skippedByUser: ImportEntry[] = [];

  for (const keyed of input.source) {
    const previous = baseById.get(entryId(keyed));
    if (!previous) {
      toAdd.push(keyed);
      continue;
    }
    const entry = updatedFromSource(previous, keyed);
    if (isPlaced(entry) && !target.has(entry.videoId!)) {
      skippedByUser.push(entry);
    } else {
      unchanged.push(entry);
    }
  }

  const missing = input.base.filter(entry => !sourceIds.has(entryId(entry)));
  const unseen = input.sourceTruncated ? missing : [];
  const removedFromSource = input.sourceTruncated ? [] : missing;

  const stillUsed = new Set(
    [...unchanged, ...unseen].filter(isPlaced).map(entry => entry.videoId!),
  );
  const toRemove: SyncRemoval[] = [];
  const keptShared: ImportEntry[] = [];
  if (input.mode === "mirror") {
    const byVideo = new Map<string, ImportEntry[]>();
    for (const entry of removedFromSource) {
      if (!isPlaced(entry) || !target.has(entry.videoId!)) {
        continue;
      }
      if (stillUsed.has(entry.videoId!)) {
        keptShared.push(entry);
        continue;
      }
      const entries = byVideo.get(entry.videoId!) ?? [];
      entries.push(entry);
      byVideo.set(entry.videoId!, entries);
    }
    byVideo.forEach((entries, videoId) => toRemove.push({videoId, entries}));
  }

  return {
    toAdd,
    toRemove,
    removedFromSource,
    keptShared,
    unchanged,
    skippedByUser,
    unseen,
  };
}

/** True when applying the diff would change nothing. */
export function isEmptySyncDiff(diff: SyncDiff) {
  return (
    diff.toAdd.length === 0 &&
    diff.toRemove.length === 0 &&
    diff.skippedByUser.length === 0 &&
    diff.removedFromSource.length === 0
  );
}

/** The stored status for a reviewed match. */
export function entryStatusOf(match: TrackMatch): ImportEntryStatus {
  if (match.excluded) {
    return "excluded";
  }
  if (!match.selected) {
    return "unmatched";
  }
  return match.manual ? "manual" : "matched";
}

export function entryFromMatch(
  keyed: KeyedTrack,
  match: TrackMatch,
): ImportEntry {
  const status = entryStatusOf(match);
  return {
    position: keyed.position,
    sourceKey: keyed.sourceKey,
    occurrence: keyed.occurrence,
    title: keyed.track.title,
    artists: keyed.track.artists,
    durationMs: keyed.track.durationMs,
    videoId:
      status === "matched" || status === "manual"
        ? match.selected?.videoId
        : undefined,
    status,
  };
}

/**
 * The snapshot to store once a sync was fully applied: every current source
 * entry in source order, followed by the entries a capped source did not show.
 */
export function nextSyncBase(
  diff: SyncDiff,
  added: {keyed: KeyedTrack; match: TrackMatch}[],
  /** Entry ids from `skippedByUser` the user chose to add back. */
  restored: ReadonlySet<string> = new Set(),
): ImportEntry[] {
  const current = [
    ...diff.unchanged,
    ...diff.skippedByUser.map(entry =>
      restored.has(entryId(entry))
        ? entry
        : {...entry, status: "excluded" as const, videoId: undefined},
    ),
    ...added.map(({keyed, match}) => entryFromMatch(keyed, match)),
  ].sort((a, b) => a.position - b.position);
  const offset = current.length;
  return [
    ...current,
    ...diff.unseen.map((entry, index) => ({
      ...entry,
      position: offset + index,
    })),
  ];
}

/**
 * Video ids to append: selected, not excluded, not already in the target and
 * each only once. Skipping ids already in the target makes a retry after a
 * partly applied sync idempotent.
 */
export function videosToAppend(
  matches: TrackMatch[],
  targetVideoIds: Iterable<string> = [],
): string[] {
  const present = new Set(targetVideoIds);
  const result: string[] = [];
  for (const match of matches) {
    const videoId = match.selected?.videoId;
    if (!match.excluded && videoId && !present.has(videoId)) {
      present.add(videoId);
      result.push(videoId);
    }
  }
  return result;
}
