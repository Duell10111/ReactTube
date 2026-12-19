import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  real,
} from "drizzle-orm/sqlite-core";

export const videos = sqliteTable("video", {
  id: text("id").primaryKey(),
  duration: integer("duration"),
  name: text("name"),
  // Music Properties
  author: text("author"),
  album: text("album"),
  coverUrl: text("coverUrl"),
  /**
   * The downloaded audio file, relative to the downloads directory. A video
   * download points at its audio track (`<id>/audio.m4a`), so the music
   * player, Siri and the watch transfer keep working on it unchanged.
   */
  fileUrl: text("fileUrl"),
  /** Offset from the YouTube loudness reference in dB of the downloaded file. */
  loudnessDb: real("loudnessDb"),
  /** `audio` for music downloads (and every row from before video downloads). */
  kind: text("kind", {enum: ["audio", "video"]})
    .notNull()
    .default("audio"),
  channelId: text("channelId"),
  description: text("description"),
  /** Quality tier of a video download, e.g. 1080. */
  qualityHeight: integer("qualityHeight"),
  /** All files of the download together. */
  sizeBytes: integer("sizeBytes"),
  /** Epoch milliseconds. */
  downloadedAt: integer("downloadedAt"),
  /** `OfflineManifest` (see `videoDownloadModel.ts`) of a video download. */
  manifestJson: text("manifestJson"),
  /** `YTChapter[]` without thumbnails, for offline playback. */
  chaptersJson: text("chaptersJson"),
});

export type Video = typeof videos.$inferSelect; // return type when queried
export type VideoInsert = typeof videos.$inferInsert; // return type when inserted

export const playlists = sqliteTable("playlist", {
  id: text("id").primaryKey(),
  name: text("name"),
  description: text("description"),
  coverUrl: text("coverUrl"),
  download: integer("download", {mode: "boolean"}),
});

export type Playlist = typeof playlists.$inferSelect; // return type when queried

export const playlistVideos = sqliteTable(
  "playlist_videos",
  {
    playlistId: text("playlist_id").references(() => playlists.id, {
      onUpdate: "cascade",
      onDelete: "cascade",
    }),
    videoId: text("video_id").references(() => videos.id, {
      onUpdate: "cascade",
      onDelete: "cascade",
    }),
    playlistOrder: integer("playlist_order").notNull(),
  },
  table => {
    return {
      pk: primaryKey({
        columns: [table.playlistId, table.videoId],
      }),
    };
  },
);

export type PlaylistVideo = typeof playlistVideos.$inferSelect;

/**
 * One row per imported playlist (Spotify, Amazon Music, file or text) that
 * can be synced with its source again. Phone/tablet only: TV has no local
 * database.
 */
export const playlistImportLinks = sqliteTable("playlist_import_link", {
  id: text("id").primaryKey(),
  /** YouTube playlist id or `LC-…` id. No foreign key: may be remote. */
  targetPlaylistId: text("target_playlist_id").notNull(),
  targetKind: text("target_kind", {enum: ["youtube", "local"]}).notNull(),
  /** YouTube target only; sync is blocked for other accounts. */
  accountId: text("account_id"),
  source: text("source", {
    enum: ["spotify", "amazon", "csv", "text"],
  }).notNull(),
  /** Spotify or Amazon playlist id; null for files and text. */
  sourceRef: text("source_ref"),
  sourceName: text("source_name").notNull(),
  syncMode: text("sync_mode", {enum: ["addOnly", "mirror"]})
    .notNull()
    .default("addOnly"),
  lastSyncedAt: integer("last_synced_at").notNull(),
  /** Hash over the ordered source keys of the last sync. */
  lastSourceHash: text("last_source_hash").notNull(),
  /** The stored snapshot was capped by the source (Spotify embed). */
  truncated: integer("truncated", {mode: "boolean"}).notNull().default(false),
});

export type PlaylistImportLink = typeof playlistImportLinks.$inferSelect;

/** The source snapshot of the last sync, plus how each entry was resolved. */
export const playlistImportEntries = sqliteTable(
  "playlist_import_entry",
  {
    linkId: text("link_id")
      .notNull()
      .references(() => playlistImportLinks.id, {
        onUpdate: "cascade",
        onDelete: "cascade",
      }),
    position: integer("position").notNull(),
    /** `spotify:track:…`, `isrc:…` or `norm:<artist>|<title>`. */
    sourceKey: text("source_key").notNull(),
    /** Distinguishes duplicates of the same source key. */
    occurrence: integer("occurrence").notNull(),
    title: text("title").notNull(),
    /** JSON array of artist names. */
    artists: text("artists").notNull(),
    durationMs: integer("duration_ms"),
    videoId: text("video_id"),
    status: text("status", {
      enum: ["matched", "manual", "excluded", "unmatched"],
    }).notNull(),
  },
  table => {
    return {
      pk: primaryKey({
        columns: [table.linkId, table.sourceKey, table.occurrence],
      }),
    };
  },
);

export type PlaylistImportEntry = typeof playlistImportEntries.$inferSelect;

/**
 * The persistent video download queue. A row lives from "Download" until the
 * video is stored or the user cancels it; progress survives app restarts.
 */
export const downloadJobs = sqliteTable("download_job", {
  videoId: text("video_id").primaryKey(),
  kind: text("kind", {enum: ["video"]})
    .notNull()
    .default("video"),
  qualityHeight: integer("quality_height").notNull(),
  state: text("state", {
    enum: ["queued", "running", "paused", "failed", "done"],
  }).notNull(),
  /** Shown in the active downloads list before the video is resolved. */
  title: text("title"),
  thumbnailUrl: text("thumbnail_url"),
  bytesDone: integer("bytes_done").notNull().default(0),
  bytesTotal: integer("bytes_total").notNull().default(0),
  /** Last error message, shown with "Retry". */
  error: text("error"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export type DownloadJob = typeof downloadJobs.$inferSelect;
