import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {fileURLToPath} from "node:url";

import {
  appliedMigrations,
  dropTables,
  listTables,
  missingSchemaParts,
  readSnapshot,
  repairMigrationState,
  restoreSnapshot,
} from "../src/downloader/DatabaseSchemaRecovery.ts";

const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../src/downloader/drizzle",
);

const journal = JSON.parse(
  readFileSync(join(MIGRATIONS_DIR, "meta/_journal.json"), "utf8"),
).entries;

/** The recovery only needs these three calls, see `RecoveryClient`. */
function client(database) {
  return {
    getAllSync: source => database.prepare(source).all(),
    execSync: source => database.exec(source),
    runSync: (source, params) => database.prepare(source).run(...params),
  };
}

/**
 * Replica of the migration loop drizzle runs on the device: it skips every
 * migration that is not newer than the last recorded one and applies the rest
 * in a single transaction.
 */
function migrate(database, through = journal.length) {
  database.exec(
    "CREATE TABLE IF NOT EXISTS `__drizzle_migrations` (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)",
  );
  const last = database
    .prepare(
      "SELECT created_at FROM `__drizzle_migrations` ORDER BY created_at DESC LIMIT 1",
    )
    .get();

  database.exec("BEGIN");
  try {
    for (const entry of journal.slice(0, through)) {
      if (last && Number(last.created_at) >= entry.when) {
        continue;
      }
      const statements = readFileSync(
        join(MIGRATIONS_DIR, `${entry.tag}.sql`),
        "utf8",
      ).split("--> statement-breakpoint");
      for (const statement of statements) {
        database.exec(statement);
      }
      database
        .prepare(
          "INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)",
        )
        .run(entry.tag, entry.when);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

test("upgrading an existing database preserves playlist memberships", () => {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  migrate(database, 2);

  database
    .prepare("INSERT INTO `playlist` (`id`, `name`) VALUES (?, ?)")
    .run("p1", "First playlist");
  database
    .prepare("INSERT INTO `playlist` (`id`, `name`) VALUES (?, ?)")
    .run("p2", "Second playlist");

  const insertVideo = database.prepare(
    "INSERT INTO `video` (`id`, `name`, `fileUrl`, `playlist_id`, `duration`) VALUES (?, ?, ?, ?, ?)",
  );
  insertVideo.run("v1", "First", "file:///v1.mp4", "p1", 10);
  insertVideo.run("v2", "Second", "file:///v2.mp4", "p2", 20);
  insertVideo.run("v3", "Third", "file:///v3.mp4", "p1", 30);
  insertVideo.run("v4", "Unassigned", "file:///v4.mp4", null, 40);

  migrate(database);

  assert.deepEqual(
    database
      .prepare(
        "SELECT `playlist_id`, `video_id`, `playlist_order` FROM `playlist_videos` ORDER BY `playlist_id`, `playlist_order`",
      )
      .all()
      .map(row => ({...row})),
    [
      {playlist_id: "p1", video_id: "v1", playlist_order: 0},
      {playlist_id: "p1", video_id: "v3", playlist_order: 1},
      {playlist_id: "p2", video_id: "v2", playlist_order: 0},
    ],
  );
  assert.deepEqual(
    database
      .prepare("SELECT `id`, `duration` FROM `video` ORDER BY `id`")
      .all()
      .map(row => ({...row})),
    [
      {id: "v1", duration: 10},
      {id: "v2", duration: 20},
      {id: "v3", duration: 30},
      {id: "v4", duration: 40},
    ],
  );
  assert.deepEqual(database.prepare("PRAGMA foreign_key_check").all(), []);
});

function migratedDatabase() {
  const database = new DatabaseSync(":memory:");
  migrate(database);
  return database;
}

function seed(database) {
  database
    .prepare("INSERT INTO `playlist` (`id`, `name`) VALUES (?, ?)")
    .run("p1", "Playlist");
  database
    .prepare("INSERT INTO `video` (`id`, `name`, `fileUrl`) VALUES (?, ?, ?)")
    .run("v1", "Video", "file:///v1.mp4");
  database
    .prepare(
      "INSERT INTO `playlist_videos` (`playlist_id`, `video_id`, `playlist_order`) VALUES (?, ?, ?)",
    )
    .run("p1", "v1", 0);
}

/** Mirrors `rebuildDatabase` from DatabaseRecovery. */
function rebuild(database, {keepData}) {
  const recovery = client(database);
  const snapshots = keepData ? readSnapshot(recovery) : [];
  dropTables(recovery, listTables(recovery));
  migrate(database);
  return keepData
    ? restoreSnapshot(recovery, snapshots)
    : {restored: 0, skipped: 0};
}

test("a freshly migrated database matches the target schema", () => {
  const database = migratedDatabase();

  assert.deepEqual(missingSchemaParts(client(database)), []);
  assert.deepEqual(
    appliedMigrations(client(database)),
    journal.map(entry => entry.when),
  );
});

test("migrations fail when the bookkeeping table was lost", () => {
  const database = migratedDatabase();
  database.exec("DROP TABLE `__drizzle_migrations`");

  assert.throws(() => migrate(database), /already exists/);
});

test("repair adopts an up to date schema so the migrations pass again", () => {
  const database = migratedDatabase();
  seed(database);
  database.exec("DROP TABLE `__drizzle_migrations`");

  const result = repairMigrationState(client(database), journal);

  assert.equal(result.repaired, true);
  assert.deepEqual(
    result.stampedMigrations,
    journal.map(entry => entry.tag),
  );
  assert.doesNotThrow(() => migrate(database));
  assert.equal(
    database.prepare("SELECT count(*) as count FROM `video`").get().count,
    1,
  );
});

test("repair removes tables left behind by an interrupted migration", () => {
  const database = migratedDatabase();
  database.exec("CREATE TABLE `__new_video` (`id` text PRIMARY KEY NOT NULL)");

  const result = repairMigrationState(client(database), journal);

  assert.deepEqual(result.droppedTables, ["__new_video"]);
  assert.equal(listTables(client(database)).includes("__new_video"), false);
});

test("repair does not adopt an incomplete schema", () => {
  const database = new DatabaseSync(":memory:");
  database.exec(
    readFileSync(join(MIGRATIONS_DIR, `${journal[0].tag}.sql`), "utf8").replace(
      "--> statement-breakpoint",
      ";",
    ),
  );

  const result = repairMigrationState(client(database), journal);

  assert.equal(result.repaired, false);
  assert.deepEqual(result.stampedMigrations, []);
  assert.ok(result.missingSchemaParts.includes("table playlist_videos"));
  assert.deepEqual(appliedMigrations(client(database)), []);
});

test("rebuilding with keepData restores the rows of the known tables", () => {
  const database = migratedDatabase();
  seed(database);

  const result = rebuild(database, {keepData: true});

  assert.equal(result.restored, 3);
  assert.equal(result.skipped, 0);
  assert.deepEqual(missingSchemaParts(client(database)), []);
  // node:sqlite hands back null prototype rows, spread them for the compare.
  assert.deepEqual(
    database
      .prepare("SELECT `id`, `name` FROM `video`")
      .all()
      .map(row => ({...row})),
    [{id: "v1", name: "Video"}],
  );
  assert.deepEqual(
    database
      .prepare("SELECT `playlist_id` FROM `playlist_videos`")
      .all()
      .map(row => ({...row})),
    [{playlist_id: "p1"}],
  );
});

test("rebuilding an unusable database yields a working empty schema", () => {
  const database = new DatabaseSync(":memory:");
  // A database that never got its bookkeeping and only has half a schema.
  database.exec("CREATE TABLE `video` (`id` text PRIMARY KEY NOT NULL)");

  assert.throws(() => migrate(database), /already exists/);

  rebuild(database, {keepData: false});

  assert.deepEqual(missingSchemaParts(client(database)), []);
  assert.deepEqual(
    appliedMigrations(client(database)),
    journal.map(entry => entry.when),
  );
});

test("import links keep their snapshot and drop it with the link", () => {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  migrate(database);

  database.exec(
    "INSERT INTO `playlist_import_link` (`id`, `target_playlist_id`, `target_kind`, `source`, `source_name`, `last_synced_at`, `last_source_hash`) VALUES ('l1', 'PL1', 'youtube', 'spotify', 'Mix', 1, 'h')",
  );
  const insertEntry = database.prepare(
    "INSERT INTO `playlist_import_entry` (`link_id`, `position`, `source_key`, `occurrence`, `title`, `artists`, `status`) VALUES ('l1', ?, ?, ?, 'T', '[]', 'matched')",
  );
  insertEntry.run(0, "spotify:track:1", 0);
  // A duplicate in the source is stored as a second occurrence.
  insertEntry.run(1, "spotify:track:1", 1);
  assert.throws(() => insertEntry.run(2, "spotify:track:1", 1), /UNIQUE/);

  const link = database
    .prepare("SELECT `sync_mode`, `truncated` FROM `playlist_import_link`")
    .get();
  assert.deepEqual({...link}, {sync_mode: "addOnly", truncated: 0});

  database.exec("DELETE FROM `playlist_import_link` WHERE `id` = 'l1'");
  assert.equal(
    database.prepare("SELECT count(*) AS n FROM `playlist_import_entry`").get()
      .n,
    0,
  );
});

test("video download migration keeps existing music downloads as audio", () => {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  const before = journal.findIndex(
    entry => entry.tag === "0005_video_downloads",
  );
  assert.ok(before > 0);
  migrate(database, before);
  database
    .prepare(
      "INSERT INTO `video` (id, name, fileUrl, duration) VALUES (?, ?, ?, ?)",
    )
    .run("song", "Song", "song/audio.mp4", 180_000);

  migrate(database);

  const row = database
    .prepare("SELECT kind, fileUrl, manifestJson FROM `video` WHERE id = ?")
    .get("song");
  assert.deepEqual(
    {...row},
    {
      kind: "audio",
      fileUrl: "song/audio.mp4",
      manifestJson: null,
    },
  );
  assert.ok(listTables(client(database)).includes("download_job"));
  assert.deepEqual(missingSchemaParts(client(database)), []);
});
