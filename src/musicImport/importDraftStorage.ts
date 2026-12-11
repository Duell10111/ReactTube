import {createMMKV} from "react-native-mmkv";

import type {SaveProgress} from "./saveImportedPlaylist";
import type {ImportedPlaylist, ImportTargetKind, TrackMatch} from "./types";

/**
 * An import in progress. Kept so a cancelled run, a crash or a closed app can
 * continue where it stopped instead of searching every track again.
 */
export interface ImportDraft {
  version: 1;
  playlist: ImportedPlaylist;
  /** Index-aligned with `playlist.tracks`; null where matching has not run. */
  matches: (TrackMatch | null)[];
  name: string;
  target: ImportTargetKind;
  /** Set once saving started; lets a retry continue the same playlist. */
  saveProgress?: Omit<SaveProgress, "error">;
  updatedAt: number;
}

const storage = createMMKV({id: "music-import"});
const KEY = "draft";

export function loadImportDraft(): ImportDraft | undefined {
  const value = storage.getString(KEY);
  if (!value) {
    return undefined;
  }
  try {
    const draft = JSON.parse(value) as ImportDraft;
    return draft.version === 1 && Array.isArray(draft.playlist?.tracks)
      ? draft
      : undefined;
  } catch {
    return undefined;
  }
}

export function saveImportDraft(draft: Omit<ImportDraft, "version">) {
  storage.set(KEY, JSON.stringify({...draft, version: 1}));
}

export function clearImportDraft() {
  storage.remove(KEY);
}
