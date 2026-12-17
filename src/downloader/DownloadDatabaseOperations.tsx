import {
  and,
  desc,
  eq,
  getTableColumns,
  isNotNull,
  isNull,
  sql,
} from "drizzle-orm";
import {useLiveQuery} from "drizzle-orm/expo-sqlite";
import {useEffect, useState} from "react";

import {db} from "./database";
import * as schema from "./schema";
import {Video} from "./schema";

export {db} from "./database";
export {useDatabaseMigration} from "./useDatabaseMigration";
export type {
  DatabaseMigrationPhase,
  DatabaseMigrationState,
} from "./useDatabaseMigration";

export async function findVideo(id: string): Promise<Video | undefined> {
  const result = await db
    .select()
    .from(schema.videos)
    .where(eq(schema.videos.id, id))
    .limit(1)
    .execute();
  return result[0];
}

export function useVideo(id: string) {
  const [video, setVideo] = useState<schema.Video>();

  useEffect(() => {
    db.select()
      .from(schema.videos)
      .where(eq(schema.videos.id, id))
      .limit(1)
      .execute()
      .then(v => {
        setVideo(v[0]);
      });
  }, []);

  return video;
}

export function useVideos() {
  const {data} = useLiveQuery(db.select().from(schema.videos));
  //
  // useEffect(() => {
  //   db.select()
  //     .from(schema.videos)
  //     .execute()
  //     .then(data => console.log("DATA: ", data));
  // }, []);

  // updatedAt && console.log("Updated at: ", updatedAt);
  // error && console.error(error);

  return data;
}

export async function getDownloadedVideos() {
  return db
    .select()
    .from(schema.videos)
    .where(isNotNull(schema.videos.fileUrl))
    .execute();
}

export function useDownloadedVideos() {
  const {data} = useLiveQuery(
    db.select().from(schema.videos).where(isNotNull(schema.videos.fileUrl)),
  );

  return data;
}

export async function createPlaylist(
  id: string,
  name: string,
  description?: string,
  coverUrl?: string,
  downloaded?: boolean,
) {
  await db
    .insert(schema.playlists)
    .values({
      id,
      name,
      description,
      coverUrl,
      download: downloaded,
    })
    .onConflictDoUpdate({
      target: schema.playlists.id,
      set: {
        id,
        name,
        description,
        coverUrl,
        download: downloaded,
      },
    })
    .execute();
}

export function usePlaylistVideos(id: string) {
  const {data} = useLiveQuery(
    db
      .select(getTableColumns(schema.videos))
      .from(schema.videos)
      .innerJoin(
        schema.playlistVideos,
        eq(schema.videos.id, schema.playlistVideos.videoId),
      )
      .where(eq(schema.playlistVideos.playlistId, id))
      .orderBy(desc(schema.playlistVideos.playlistOrder)),
  );
  console.log(data);

  return data;
}

export async function insertVideo(
  id: string,
  name: string,
  duration?: number, // No update on undefined
  coverUrl?: string,
  dirURL?: string,
  playlistID?: string,
  author?: string,
  loudnessDb?: number,
) {
  // await db
  //   .insert(schema.videos)
  //   .values({
  //     id,
  //     name,
  //     fileUrl: dirURL,
  //     duration,
  //   })
  //   .onConflictDoUpdate({
  //     target: schema.videos.id,
  //     set: {
  //       id,
  //       name,
  //       fileUrl: dirURL,
  //       duration,
  //     },
  //   });

  // Get all videos from a playlist
  const result = await db
    .select({
      count: sql<number>`cast(count(${schema.playlistVideos.videoId}) as int)`,
    })
    .from(schema.playlistVideos)
    .where(eq(schema.playlistVideos.playlistId, id));
  console.log("Count: ", result[0].count);

  await db.transaction(async tx => {
    await tx
      .insert(schema.videos)
      .values({
        id,
        name,
        coverUrl,
        fileUrl: dirURL,
        duration,
        author,
        loudnessDb,
      })
      .onConflictDoUpdate({
        target: schema.videos.id,
        set: {
          id,
          name,
          coverUrl,
          fileUrl: dirURL,
          duration,
          author,
          loudnessDb,
        },
      });
    if (playlistID) {
      await tx
        .insert(schema.playlistVideos)
        .values({
          videoId: id,
          playlistId: playlistID,
          playlistOrder: result[0].count,
        })
        .onConflictDoNothing();
    }
  });

  console.log("Inserted video");
}

export async function checkIfVideoIsInPlaylist(id: string) {
  const results = await db
    .select({count: sql`count(*)`.mapWith(Number)})
    .from(schema.videos)
    .innerJoin(
      schema.playlistVideos,
      eq(schema.videos.id, schema.playlistVideos.videoId),
    )
    .where(eq(schema.videos.id, id))
    .execute();

  console.log("VideoInPlaylist Result: ", results);

  return results[0].count > 0;
}

export async function deleteVideo(id: string) {
  await db.delete(schema.videos).where(eq(schema.videos.id, id)).execute();
}

export async function deleteVideoLocalFileReferences(
  id: string,
  coverURLReplacement?: string,
) {
  await db
    .update(schema.videos)
    .set({
      fileUrl: null,
      coverUrl: coverURLReplacement ?? null,
      // The row stays for playlist memberships; it no longer is a download.
      kind: "audio",
      qualityHeight: null,
      sizeBytes: null,
      downloadedAt: null,
      manifestJson: null,
    })
    .where(eq(schema.videos.id, id))
    .execute();
}

export async function deleteZombieVideos() {
  const zombieResult = await db
    .select()
    .from(schema.videos)
    .leftJoin(
      schema.playlistVideos,
      eq(schema.videos.id, schema.playlistVideos.videoId),
    )
    .where(isNull(schema.playlistVideos.videoId))
    .execute();

  console.log("Zombie Videos: ", zombieResult);
}

export async function insertVideosIntoPlaylist(
  playlistID: string,
  videoIds: string[],
) {
  // Sequential, and after the highest order instead of at the entry count:
  // once an entry was removed, the count repeats an existing order and the
  // new video lands at an arbitrary position among equal orders.
  for (const videoId of videoIds) {
    const result = await db
      .select({
        maxOrder: sql<
          number | null
        >`max(${schema.playlistVideos.playlistOrder})`,
      })
      .from(schema.playlistVideos)
      .where(eq(schema.playlistVideos.playlistId, playlistID))
      .execute();

    await db
      .insert(schema.playlistVideos)
      .values({
        videoId,
        playlistId: playlistID,
        playlistOrder: (result[0]?.maxOrder ?? -1) + 1,
      })
      .onConflictDoNothing()
      .execute();
  }
}

export async function removeVideosIntoPlaylist(
  playlistID: string,
  videoIds: string[],
) {
  await Promise.all(
    videoIds.map(videoId => {
      return db
        .delete(schema.playlistVideos)
        .where(
          and(
            eq(schema.playlistVideos.playlistId, playlistID),
            eq(schema.playlistVideos.videoId, videoId),
          ),
        )
        .execute();
    }),
  );
}

/**
 * Rewrites the order of a local playlist. Playlists are listed by descending
 * `playlistOrder`, so the first id gets the highest value.
 */
export async function setPlaylistOrder(playlistID: string, videoIds: string[]) {
  // Drizzle's expo-sqlite driver only supports synchronous transactions.
  for (const [index, videoId] of videoIds.entries()) {
    await db
      .update(schema.playlistVideos)
      .set({playlistOrder: videoIds.length - 1 - index})
      .where(
        and(
          eq(schema.playlistVideos.playlistId, playlistID),
          eq(schema.playlistVideos.videoId, videoId),
        ),
      )
      .execute();
  }
}

export async function insertPlaylist(
  id: string,
  name: string,
  videoIds: string[],
) {
  await db
    .insert(schema.playlists)
    .values({
      id,
      name,
    })
    .onConflictDoUpdate({
      target: schema.videos.id,
      set: {
        id,
        name,
      },
    })
    .execute();

  await Promise.all(
    videoIds.map((videoId, index) => {
      return db
        .insert(schema.playlistVideos)
        .values({
          videoId,
          playlistId: id,
          playlistOrder: index,
        })
        .onConflictDoUpdate({
          target: schema.playlistVideos.videoId,
          set: {
            videoId,
            playlistId: id,
            playlistOrder: index,
          },
        })
        .execute();
    }),
  );

  console.log("Inserted playlist");
}

export function deletePlaylist(id: string) {
  return db
    .delete(schema.playlists)
    .where(eq(schema.playlists.id, id))
    .execute();
}

export async function getAllPlaylists() {
  return db.select().from(schema.playlists).execute();
}

export async function getPlaylist(id: string) {
  const result = await db
    .select()
    .from(schema.playlists)
    .where(eq(schema.playlists.id, id))
    .execute();
  return result[0];
}

export async function getPlaylistVideos(id: string) {
  return await db
    .select(getTableColumns(schema.videos))
    .from(schema.videos)
    .innerJoin(
      schema.playlistVideos,
      eq(schema.videos.id, schema.playlistVideos.videoId),
    )
    .where(eq(schema.playlistVideos.playlistId, id))
    .orderBy(desc(schema.playlistVideos.playlistOrder))
    .execute();
}

export function usePlaylists() {
  const {data} = useLiveQuery(db.select().from(schema.playlists));
  return data;
}

export function usePlaylist(id: string) {
  const {data} = useLiveQuery(
    db.select().from(schema.playlists).where(eq(schema.playlists.id, id)),
  );
  return data?.[0];
}

// Video downloads

/** Stores a finished video download, replacing an older download of it. */
export async function saveVideoDownload(
  values: schema.VideoInsert & {kind: "video"},
) {
  const {id: _id, ...update} = values;
  await db
    .insert(schema.videos)
    .values(values)
    .onConflictDoUpdate({target: schema.videos.id, set: update})
    .execute();
}

export function useDownloadedVideoRows() {
  const {data} = useLiveQuery(
    db
      .select()
      .from(schema.videos)
      .where(isNotNull(schema.videos.fileUrl))
      .orderBy(desc(schema.videos.downloadedAt)),
  );
  return data;
}

// Download queue

export async function getDownloadJobs() {
  return db.select().from(schema.downloadJobs).execute();
}

export async function getDownloadJob(videoId: string) {
  const result = await db
    .select()
    .from(schema.downloadJobs)
    .where(eq(schema.downloadJobs.videoId, videoId))
    .limit(1)
    .execute();
  return result[0];
}

export async function insertDownloadJob(job: schema.DownloadJob) {
  const {videoId: _videoId, ...update} = job;
  await db
    .insert(schema.downloadJobs)
    .values(job)
    .onConflictDoUpdate({target: schema.downloadJobs.videoId, set: update})
    .execute();
}

export async function updateDownloadJob(
  videoId: string,
  update: Partial<Omit<schema.DownloadJob, "videoId">>,
) {
  await db
    .update(schema.downloadJobs)
    .set(update)
    .where(eq(schema.downloadJobs.videoId, videoId))
    .execute();
}

export async function deleteDownloadJob(videoId: string) {
  await db
    .delete(schema.downloadJobs)
    .where(eq(schema.downloadJobs.videoId, videoId))
    .execute();
}

export function useDownloadJobs() {
  const {data} = useLiveQuery(
    db
      .select()
      .from(schema.downloadJobs)
      .orderBy(schema.downloadJobs.createdAt),
  );
  return data;
}

/** The library row of one video, updated live. */
export function useVideoRow(id: string | undefined) {
  const {data} = useLiveQuery(
    db
      .select()
      .from(schema.videos)
      .where(eq(schema.videos.id, id ?? ""))
      .limit(1),
    [id],
  );
  return data?.[0];
}
