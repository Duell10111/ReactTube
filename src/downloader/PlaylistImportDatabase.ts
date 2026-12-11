import {asc, eq, sql} from "drizzle-orm";
import {useLiveQuery} from "drizzle-orm/expo-sqlite";

import {db} from "./database";
import * as schema from "./schema";

import type {LocalPlaylistTrack} from "@/musicImport/saveImportedPlaylist";
import type {ImportEntry, ImportLink} from "@/musicImport/types";

// Every statement here runs inside a synchronous transaction: Drizzle's
// expo-sqlite driver commits an async callback before its awaits finish, so
// only the sync API gives all-or-nothing writes.

function insertTrackRows(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  playlistId: string,
  tracks: LocalPlaylistTrack[],
  firstOrder: number,
) {
  tracks.forEach((track, index) => {
    // Existing rows keep their data: they may belong to a download.
    tx.insert(schema.videos)
      .values({
        id: track.videoId,
        name: track.title,
        author: track.author,
        duration: track.durationSeconds,
        coverUrl: track.coverUrl,
      })
      .onConflictDoNothing()
      .run();
    tx.insert(schema.playlistVideos)
      .values({
        playlistId,
        videoId: track.videoId,
        // Playlists are read by descending order, so later tracks get lower
        // values.
        playlistOrder: firstOrder - index,
      })
      .onConflictDoNothing()
      .run();
  });
}

/**
 * Creates a local playlist with its tracks in one transaction, using the
 * metadata the import already knows instead of one `getInfo` per track.
 */
export async function createLocalPlaylistWithTracks(
  id: string,
  name: string,
  tracks: LocalPlaylistTrack[],
) {
  db.transaction(tx => {
    tx.insert(schema.playlists).values({id, name}).run();
    insertTrackRows(tx, id, tracks, tracks.length - 1);
  });
}

/** Appends tracks at the end of a local playlist, keeping their order. */
export async function appendTracksToLocalPlaylist(
  playlistId: string,
  tracks: LocalPlaylistTrack[],
) {
  db.transaction(tx => {
    const [{minOrder}] = tx
      .select({
        minOrder: sql<
          number | null
        >`min(${schema.playlistVideos.playlistOrder})`,
      })
      .from(schema.playlistVideos)
      .where(eq(schema.playlistVideos.playlistId, playlistId))
      .all();
    insertTrackRows(tx, playlistId, tracks, (minOrder ?? 0) - 1);
  });
}

function toLink(row: schema.PlaylistImportLink): ImportLink {
  return {
    id: row.id,
    targetPlaylistId: row.targetPlaylistId,
    targetKind: row.targetKind,
    accountId: row.accountId ?? undefined,
    source: row.source,
    sourceRef: row.sourceRef ?? undefined,
    sourceName: row.sourceName,
    syncMode: row.syncMode,
    lastSyncedAt: row.lastSyncedAt,
    lastSourceHash: row.lastSourceHash,
    truncated: row.truncated,
  };
}

function parseArtists(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function toEntry(row: schema.PlaylistImportEntry): ImportEntry {
  return {
    position: row.position,
    sourceKey: row.sourceKey,
    occurrence: row.occurrence,
    title: row.title,
    artists: parseArtists(row.artists),
    durationMs: row.durationMs ?? undefined,
    videoId: row.videoId ?? undefined,
    status: row.status,
  };
}

/** Account playlist ids from the TV client may carry a "VL" browse prefix. */
export function normalizeTargetPlaylistId(playlistId: string) {
  return playlistId.startsWith("VL") ? playlistId.slice(2) : playlistId;
}

/** Stores the link with its snapshot, replacing an earlier snapshot. */
export async function saveImportLink(link: ImportLink, entries: ImportEntry[]) {
  const row = {
    id: link.id,
    targetPlaylistId: normalizeTargetPlaylistId(link.targetPlaylistId),
    targetKind: link.targetKind,
    accountId: link.accountId ?? null,
    source: link.source,
    sourceRef: link.sourceRef ?? null,
    sourceName: link.sourceName,
    syncMode: link.syncMode,
    lastSyncedAt: link.lastSyncedAt,
    lastSourceHash: link.lastSourceHash,
    truncated: link.truncated,
  };
  db.transaction(tx => {
    tx.insert(schema.playlistImportLinks)
      .values(row)
      .onConflictDoUpdate({target: schema.playlistImportLinks.id, set: row})
      .run();
    tx.delete(schema.playlistImportEntries)
      .where(eq(schema.playlistImportEntries.linkId, link.id))
      .run();
    for (const entry of entries) {
      tx.insert(schema.playlistImportEntries)
        .values({
          linkId: link.id,
          position: entry.position,
          sourceKey: entry.sourceKey,
          occurrence: entry.occurrence,
          title: entry.title,
          artists: JSON.stringify(entry.artists),
          durationMs: entry.durationMs ?? null,
          videoId: entry.videoId ?? null,
          status: entry.status,
        })
        .run();
    }
  });
}

export async function updateImportLinkSyncMode(
  id: string,
  syncMode: ImportLink["syncMode"],
) {
  await db
    .update(schema.playlistImportLinks)
    .set({syncMode})
    .where(eq(schema.playlistImportLinks.id, id))
    .execute();
}

export async function getImportLink(id: string) {
  const rows = await db
    .select()
    .from(schema.playlistImportLinks)
    .where(eq(schema.playlistImportLinks.id, id))
    .limit(1)
    .execute();
  return rows[0] ? toLink(rows[0]) : undefined;
}

export async function getImportEntries(linkId: string) {
  const rows = await db
    .select()
    .from(schema.playlistImportEntries)
    .where(eq(schema.playlistImportEntries.linkId, linkId))
    .orderBy(asc(schema.playlistImportEntries.position))
    .execute();
  return rows.map(toEntry);
}

export async function deleteImportLink(id: string) {
  await db
    .delete(schema.playlistImportLinks)
    .where(eq(schema.playlistImportLinks.id, id))
    .execute();
}

/** The import link of a playlist, kept current while the screen is open. */
export function usePlaylistImportLink(
  playlistId: string,
): ImportLink | undefined {
  const {data} = useLiveQuery(
    db
      .select()
      .from(schema.playlistImportLinks)
      .where(
        eq(
          schema.playlistImportLinks.targetPlaylistId,
          normalizeTargetPlaylistId(playlistId),
        ),
      )
      .limit(1),
    [playlistId],
  );
  return data?.[0] ? toLink(data[0]) : undefined;
}
