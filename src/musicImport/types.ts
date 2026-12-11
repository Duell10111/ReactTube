/** Where an imported track list came from. */
export type ImportSource = "spotify" | "amazon" | "csv" | "text";

export interface ImportedTrack {
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  isrc?: string;
  explicit?: boolean;
  /** Stable id at the source, e.g. `spotify:track:…`. */
  sourceUri?: string;
  /**
   * Pasted text does not say which side of "A - B" is the artist; matching
   * then also tries the two parts the other way round.
   */
  orderUncertain?: boolean;
}

export interface ImportedPlaylist {
  name: string;
  source: ImportSource;
  /** Spotify or Amazon playlist id; undefined for files and pasted text. */
  sourceRef?: string;
  tracks: ImportedTrack[];
  /** True when the source capped the list (Spotify embed: 100 tracks). */
  truncated?: boolean;
}

/** A YouTube Music search result reduced to what matching and saving need. */
export interface MusicCandidate {
  videoId: string;
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  thumbnailUrl?: string;
  explicit?: boolean;
  type: "song" | "video";
}

export type MatchConfidence = "high" | "low" | "none";

export interface TrackMatch {
  track: ImportedTrack;
  confidence: MatchConfidence;
  selected?: MusicCandidate;
  alternatives: MusicCandidate[];
  excluded: boolean;
  /** The user picked `selected` by hand (alternative or manual search). */
  manual?: boolean;
  /** The search failed (throttling, network); can be retried. */
  failed?: boolean;
}

export type SyncMode = "addOnly" | "mirror";

export type ImportTargetKind = "youtube" | "local";

export type ImportEntryStatus = "matched" | "manual" | "excluded" | "unmatched";

/** One entry of the source snapshot stored after an import or sync. */
export interface ImportEntry {
  position: number;
  sourceKey: string;
  occurrence: number;
  title: string;
  artists: string[];
  durationMs?: number;
  videoId?: string;
  status: ImportEntryStatus;
}

/** The stored connection between an imported playlist and its source. */
export interface ImportLink {
  id: string;
  targetPlaylistId: string;
  targetKind: ImportTargetKind;
  /** YouTube target only; sync is blocked for other accounts. */
  accountId?: string;
  source: ImportSource;
  sourceRef?: string;
  sourceName: string;
  syncMode: SyncMode;
  lastSyncedAt: number;
  lastSourceHash: string;
  /** The stored snapshot was capped by the source. */
  truncated: boolean;
}
