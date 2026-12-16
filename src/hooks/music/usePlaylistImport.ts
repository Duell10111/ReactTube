import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import Crypto from "react-native-quick-crypto";

import {useAccountContext} from "@/context/AccountContext";
import {useYoutubeContext, useYoutubeTVContext} from "@/context/YoutubeContext";
import {
  createLocalPlaylistWithTracks,
  deleteImportLink,
  getImportEntries,
  getImportLink,
  saveImportLink,
  updateImportLinkSyncMode,
} from "@/downloader/PlaylistImportDatabase";
import {
  appendToTarget,
  createYouTubeWriter,
  loadTargetVideoIds,
  removeFromTarget,
} from "@/hooks/music/playlistImportTargets";
import {notifyPlaylistChanged} from "@/hooks/playlist/playlistChangeEvents";
import useYTServerPlaylistManager from "@/hooks/playlist/useYTServerPlaylistManager";
import {
  diffPlaylistSync,
  entryFromMatch,
  isEmptySyncDiff,
  nextSyncBase,
  videosToAppend,
  type SyncDiff,
} from "@/musicImport/diffPlaylistSync";
import {fetchSpotifyPlaylist} from "@/musicImport/fetchSourcePlaylist";
import {
  clearImportDraft,
  loadImportDraft,
  saveImportDraft,
  type ImportDraft,
} from "@/musicImport/importDraftStorage";
import {
  ImportError,
  importErrorCodeOf,
  type ImportErrorCode,
} from "@/musicImport/importErrors";
import {
  evaluateCandidates,
  MatchAbortedError,
  matchTracks,
} from "@/musicImport/matchTracks";
import {pickImportFile} from "@/musicImport/pickImportFile";
import {
  importTargets,
  saveToYouTube,
  selectedCandidates,
  toLocalTracks,
  type LocalPlaylistTrack,
  type SaveProgress,
} from "@/musicImport/saveImportedPlaylist";
import {
  entryId,
  keyTracks,
  sourceHash,
  type KeyedTrack,
} from "@/musicImport/sourceKey";
import {parseSourceInput} from "@/musicImport/sources/parseSourceInput";
import {readTextSource} from "@/musicImport/sources/readText";
import type {
  ImportedPlaylist,
  ImportEntry,
  ImportLink,
  ImportTargetKind,
  MusicCandidate,
  SyncMode,
  TrackMatch,
} from "@/musicImport/types";
import {createYouTubeMusicSearch} from "@/musicImport/youtubeMusicSearch";
import Logger from "@/utils/Logger";
import {normalizeForMatch} from "@/utils/music/trackMatching";

const LOGGER = Logger.extend("MUSIC_IMPORT");

/** How often (in tracks) the draft is written while matching. */
const DRAFT_INTERVAL = 10;

/**
 * idle → loadingSource → matching → review → saving → done | error.
 * A sync starts in `syncSource` when the source has to be chosen again
 * (files, text) and ends in `upToDate` when nothing changed.
 */
export type ImportPhase =
  | "idle"
  | "loadingSource"
  | "syncSource"
  | "matching"
  | "review"
  | "saving"
  | "done"
  | "upToDate"
  | "error";

export interface ImportFailure {
  code: ImportErrorCode;
  /** What "try again" does; undefined when only starting over helps. */
  retry?: "save" | "sync";
}

export interface SyncState {
  link: ImportLink;
  base: ImportEntry[];
  source?: ImportedPlaylist;
  keyed?: KeyedTrack[];
  targetVideoIds?: string[];
  diff?: SyncDiff;
  /** Videos the user chose to keep although mirror mode would remove them. */
  keptRemovals: string[];
  /** Entry ids of `diff.skippedByUser` the user wants added back. */
  restored: string[];
  /** The chosen file names a clearly different playlist. */
  nameMismatch: boolean;
}

interface ImportState {
  phase: ImportPhase;
  mode: "import" | "sync";
  playlist?: ImportedPlaylist;
  /** Import: one per source track. Sync: one per new source track. */
  matches: TrackMatch[];
  progress: {done: number; total: number};
  name: string;
  target: ImportTargetKind;
  saveProgress?: Omit<SaveProgress, "error">;
  result?: {playlistId: string; target: ImportTargetKind; saved: number};
  failure?: ImportFailure;
  sync?: SyncState;
}

const initialState = (target: ImportTargetKind): ImportState => ({
  phase: "idle",
  mode: "import",
  matches: [],
  progress: {done: 0, total: 0},
  name: "",
  target,
});

/** Saved names this far apart are a different playlist (ignoring case etc.). */
function namesDiffer(a: string, b: string) {
  const x = normalizeForMatch(a);
  const y = normalizeForMatch(b);
  return !!x && !!y && !x.includes(y) && !y.includes(x);
}

function restoredTrack(entry: ImportEntry): LocalPlaylistTrack {
  return {
    videoId: entry.videoId!,
    title: entry.title,
    author: entry.artists.join(", ") || undefined,
    durationSeconds: entry.durationMs
      ? Math.round(entry.durationMs / 1000)
      : undefined,
  };
}

/**
 * Drives importing a Spotify/Amazon Music/CSV/text playlist and syncing it
 * again later. Screens only render this state; all decisions live here and
 * in `src/musicImport/`.
 */
export default function usePlaylistImport() {
  const youtube = useYoutubeContext();
  const youtubeTV = useYoutubeTVContext();
  const server = useYTServerPlaylistManager();
  const {loginData} = useAccountContext();
  const signedIn =
    loginData.accounts.length > 0 && !!youtubeTV?.session.logged_in;
  const accountId = loginData.activeChannel?.pageId ?? "primary";
  const targets = importTargets(signedIn);

  const [state, setState] = useState<ImportState>(() =>
    initialState(targets.kind),
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const abort = useRef<AbortController | undefined>(undefined);
  const [draft, setDraft] = useState<ImportDraft | undefined>(() =>
    loadImportDraft(),
  );

  useEffect(() => () => abort.current?.abort(), []);

  const search = useMemo(
    () => (youtube ? createYouTubeMusicSearch(youtube) : undefined),
    [youtube],
  );

  const fail = useCallback(
    (code: ImportErrorCode, retry?: ImportFailure["retry"]) => {
      setState(current => ({
        ...current,
        phase: "error",
        failure: {code, retry},
      }));
    },
    [],
  );

  const persistDraft = useCallback((current: ImportState) => {
    if (current.mode !== "import" || !current.playlist) {
      return;
    }
    const matches = current.playlist.tracks.map(
      (_, index) => current.matches[index] ?? null,
    );
    saveImportDraft({
      playlist: current.playlist,
      matches,
      name: current.name,
      target: current.target,
      saveProgress: current.saveProgress,
      updatedAt: Date.now(),
    });
  }, []);

  /** Searches `tracks`, keeping results of `existing` that did not fail. */
  const runMatching = useCallback(
    async (tracks: ImportedPlaylist["tracks"], existing: TrackMatch[] = []) => {
      if (!search) {
        fail("loadFailed");
        return;
      }
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      const done = existing.filter(match => match && !match.failed).length;
      setState(current => ({
        ...current,
        phase: "matching",
        matches: existing,
        progress: {done, total: tracks.length},
      }));

      let count = done;
      try {
        const matches = await matchTracks(tracks, {
          search,
          signal: controller.signal,
          existing,
          onMatch: (index, match) => {
            count++;
            setState(current => {
              const next = [...current.matches];
              next[index] = match;
              const updated = {
                ...current,
                matches: next,
                progress: {done: count, total: tracks.length},
              };
              if (count % DRAFT_INTERVAL === 0) {
                persistDraft(updated);
              }
              return updated;
            });
          },
        });
        setState(current => {
          const updated = {...current, phase: "review" as const, matches};
          persistDraft(updated);
          return updated;
        });
      } catch (error) {
        if (error instanceof MatchAbortedError) {
          // The draft keeps what was found; the start screen offers to resume.
          setState(current => {
            persistDraft(current);
            return {...current, phase: "idle"};
          });
          setDraft(loadImportDraft());
          return;
        }
        LOGGER.warn("Matching failed: ", error);
        fail("loadFailed");
      }
    },
    [fail, persistDraft, search],
  );

  // Import

  const startImport = useCallback(
    async (playlist: ImportedPlaylist) => {
      if (playlist.tracks.length === 0) {
        fail("noTracks");
        return;
      }
      clearImportDraft();
      setDraft(undefined);
      setState(current => ({
        ...initialState(targets.kind),
        playlist,
        name: playlist.name,
        target: current.target,
      }));
      await runMatching(playlist.tracks);
    },
    [fail, runMatching, targets.kind],
  );

  /** Reads a playlist from a pasted link, a CSV export or a track list. */
  const loadSource = useCallback(
    async (
      input: string,
      fallbackName: string,
    ): Promise<ImportedPlaylist | undefined> => {
      const parsed = parseSourceInput(input);
      if (parsed.kind === "amazon") {
        // Amazon's share page carries no track data; see the import plan.
        throw new ImportError("amazonLink");
      }
      if (parsed.kind === "spotify") {
        return fetchSpotifyPlaylist(parsed.playlistId);
      }
      return readTextSource(parsed.text, fallbackName);
    },
    [],
  );

  const sync = state.sync;

  /** Continues a sync once the fresh source is known. */
  const continueSync = useCallback(
    async (source: ImportedPlaylist, current: SyncState) => {
      const {link, base} = current;
      setState(previous => ({...previous, phase: "loadingSource"}));
      let targetVideoIds: string[];
      try {
        targetVideoIds = await loadTargetVideoIds(
          link.targetKind,
          link.targetPlaylistId,
          youtube,
          youtubeTV,
        );
      } catch (error) {
        LOGGER.warn("Loading the sync target failed: ", error);
        fail(importErrorCodeOf(error, "syncFailed"), "sync");
        return;
      }
      const keyed = keyTracks(source.tracks);
      const diff = diffPlaylistSync({
        base,
        source: keyed,
        targetVideoIds,
        mode: link.syncMode,
        sourceTruncated: !!source.truncated,
      });
      const nameMismatch =
        link.source !== "spotify" && namesDiffer(source.name, link.sourceName);
      const nextSync: SyncState = {
        ...current,
        source,
        keyed,
        targetVideoIds,
        diff,
        nameMismatch,
      };

      if (isEmptySyncDiff(diff) && !nameMismatch) {
        // Only the timestamp changes; the snapshot is still accurate.
        await saveImportLink(
          {
            ...link,
            lastSyncedAt: Date.now(),
            lastSourceHash: sourceHash(keyed),
          },
          base,
        );
        setState(previous => ({
          ...previous,
          phase: "upToDate",
          sync: nextSync,
        }));
        return;
      }
      setState(previous => ({
        ...previous,
        playlist: source,
        name: link.sourceName,
        target: link.targetKind,
        sync: nextSync,
      }));
      if (diff.toAdd.length > 0) {
        await runMatching(diff.toAdd.map(entry => entry.track));
      } else {
        setState(previous => ({...previous, phase: "review", matches: []}));
      }
    },
    [fail, runMatching, youtube, youtubeTV],
  );

  const submitInput = useCallback(
    async (input: string, fallbackName: string) => {
      const current = stateRef.current;
      setState(previous => ({...previous, phase: "loadingSource"}));
      try {
        const playlist = await loadSource(input, fallbackName);
        if (!playlist || playlist.tracks.length === 0) {
          throw new ImportError("noTracks");
        }
        if (current.mode === "sync" && current.sync) {
          await continueSync(playlist, current.sync);
        } else {
          await startImport(playlist);
        }
      } catch (error) {
        LOGGER.warn("Loading the source failed: ", error);
        fail(importErrorCodeOf(error, "loadFailed"));
      }
    },
    [continueSync, fail, loadSource, startImport],
  );

  const submitFile = useCallback(async () => {
    let file;
    try {
      file = await pickImportFile();
    } catch (error) {
      LOGGER.warn("Picking a file failed: ", error);
      fail("loadFailed");
      return;
    }
    if (file) {
      await submitInput(file.content, file.name);
    }
  }, [fail, submitInput]);

  const resumeDraft = useCallback(async () => {
    const stored = loadImportDraft();
    if (!stored) {
      setDraft(undefined);
      return;
    }
    const matches = stored.matches.map(match => match ?? undefined);
    setState({
      ...initialState(targets.kind),
      playlist: stored.playlist,
      name: stored.name,
      target: targets.available.includes(stored.target)
        ? stored.target
        : targets.kind,
      saveProgress: stored.saveProgress,
      matches: matches as TrackMatch[],
    });
    setDraft(undefined);
    if (matches.every(match => match && !match.failed)) {
      setState(current => ({...current, phase: "review"}));
    } else {
      await runMatching(stored.playlist.tracks, matches as TrackMatch[]);
    }
  }, [runMatching, targets.available, targets.kind]);

  const discardDraft = useCallback(() => {
    clearImportDraft();
    setDraft(undefined);
  }, []);

  const cancel = useCallback(() => {
    abort.current?.abort();
  }, []);

  const retryFailed = useCallback(async () => {
    const current = stateRef.current;
    const tracks =
      current.mode === "sync"
        ? (current.sync?.diff?.toAdd.map(entry => entry.track) ?? [])
        : (current.playlist?.tracks ?? []);
    await runMatching(tracks, current.matches);
  }, [runMatching]);

  // Review

  const updateMatch = useCallback(
    (index: number, update: (match: TrackMatch) => TrackMatch) => {
      setState(current => {
        const matches = [...current.matches];
        matches[index] = update(matches[index]);
        const updated = {...current, matches};
        persistDraft(updated);
        return updated;
      });
    },
    [persistDraft],
  );

  const chooseCandidate = useCallback(
    (index: number, candidate: MusicCandidate) =>
      updateMatch(index, match => {
        const previous = match.selected;
        return {
          ...match,
          selected: candidate,
          manual: true,
          excluded: false,
          failed: false,
          alternatives: [
            ...(previous ? [previous] : []),
            ...match.alternatives.filter(
              alternative => alternative.videoId !== candidate.videoId,
            ),
          ],
        };
      }),
    [updateMatch],
  );

  const setExcluded = useCallback(
    (index: number, excluded: boolean) =>
      updateMatch(index, match => ({...match, excluded})),
    [updateMatch],
  );

  /** Free search for one track; the user then picks a result. */
  const searchManually = useCallback(
    async (index: number, query: string): Promise<MusicCandidate[]> => {
      if (!search) {
        return [];
      }
      const match = stateRef.current.matches[index];
      const [songs, videos] = await Promise.all([
        search(query, "song"),
        search(query, "video"),
      ]);
      // Ranked against the source track, so the likely pick comes first.
      const ranked = evaluateCandidates(match.track, [...songs, ...videos]);
      return [
        ...(ranked.selected ? [ranked.selected] : []),
        ...ranked.alternatives,
        ...[...songs, ...videos].filter(
          candidate =>
            candidate.videoId !== ranked.selected?.videoId &&
            !ranked.alternatives.includes(candidate),
        ),
      ];
    },
    [search],
  );

  const setName = useCallback(
    (name: string) => setState(current => ({...current, name})),
    [],
  );

  const setTarget = useCallback(
    (target: ImportTargetKind) =>
      setState(current =>
        // A started YouTube save keeps its target, so a retry cannot create
        // a second playlist elsewhere.
        current.saveProgress?.playlistId ? current : {...current, target},
      ),
    [],
  );

  // Saving a new import

  const save = useCallback(async () => {
    const current = stateRef.current;
    const playlist = current.playlist;
    const name = current.name.trim();
    if (!playlist || !name) {
      return;
    }
    const candidates = selectedCandidates(current.matches);
    setState(previous => ({
      ...previous,
      phase: "saving",
      progress: {done: 0, total: candidates.length},
      failure: undefined,
    }));

    let playlistId: string;
    if (current.target === "youtube") {
      if (!signedIn) {
        fail("notSignedIn");
        return;
      }
      const result = await saveToYouTube(
        name,
        candidates.map(candidate => candidate.videoId),
        createYouTubeWriter(server, youtubeTV),
        {
          resume: current.saveProgress,
          onProgress: progress =>
            setState(previous => {
              const updated = {
                ...previous,
                saveProgress: {
                  playlistId: progress.playlistId,
                  saved: progress.saved,
                  total: progress.total,
                },
                progress: {done: progress.saved, total: progress.total},
              };
              persistDraft(updated);
              return updated;
            }),
        },
      );
      if (result.error || !result.playlistId) {
        LOGGER.warn("Saving the import failed: ", result.error);
        fail("saveFailed", "save");
        return;
      }
      playlistId = result.playlistId;
    } else {
      playlistId = `LC-${Crypto.randomUUID()}`;
      try {
        await createLocalPlaylistWithTracks(
          playlistId,
          name,
          toLocalTracks(candidates),
        );
      } catch (error) {
        LOGGER.warn("Saving the local import failed: ", error);
        fail("saveFailed", "save");
        return;
      }
    }

    // Stored even for files and text, so the playlist can be synced later.
    const keyed = keyTracks(playlist.tracks);
    try {
      await saveImportLink(
        {
          id: Crypto.randomUUID(),
          targetPlaylistId: playlistId,
          targetKind: current.target,
          accountId: current.target === "youtube" ? accountId : undefined,
          source: playlist.source,
          sourceRef: playlist.sourceRef,
          sourceName: playlist.name,
          syncMode: "addOnly",
          lastSyncedAt: Date.now(),
          lastSourceHash: sourceHash(keyed),
          truncated: !!playlist.truncated,
        },
        keyed.map((entry, index) =>
          entryFromMatch(entry, current.matches[index]),
        ),
      );
    } catch (error) {
      // The playlist itself is saved; only a later sync is not possible.
      LOGGER.warn("Storing the import link failed: ", error);
    }

    notifyPlaylistChanged(playlistId);
    clearImportDraft();
    setState(previous => ({
      ...previous,
      phase: "done",
      saveProgress: undefined,
      result: {playlistId, target: current.target, saved: candidates.length},
    }));
  }, [accountId, fail, persistDraft, server, signedIn, youtubeTV]);

  // Sync

  const startSync = useCallback(
    async (linkId: string) => {
      abort.current?.abort();
      setState({
        ...initialState(targets.kind),
        mode: "sync",
        phase: "loadingSource",
      });
      const link = await getImportLink(linkId);
      if (!link) {
        fail("targetMissing");
        return;
      }
      if (
        link.targetKind === "youtube" &&
        (!signedIn || (link.accountId && link.accountId !== accountId))
      ) {
        setState(previous => ({
          ...previous,
          sync: {
            link,
            base: [],
            keptRemovals: [],
            restored: [],
            nameMismatch: false,
          },
        }));
        fail(signedIn ? "otherAccount" : "notSignedIn");
        return;
      }
      const syncState: SyncState = {
        link,
        base: await getImportEntries(link.id),
        keptRemovals: [],
        restored: [],
        nameMismatch: false,
      };
      setState(previous => ({...previous, sync: syncState}));

      if (link.source === "spotify" && link.sourceRef) {
        try {
          const source = await fetchSpotifyPlaylist(link.sourceRef);
          await continueSync(source, syncState);
        } catch (error) {
          LOGGER.warn("Reloading the Spotify playlist failed: ", error);
          fail(importErrorCodeOf(error, "loadFailed"), "sync");
        }
      } else {
        // Files and text cannot be fetched again; ask for the new version.
        setState(previous => ({...previous, phase: "syncSource"}));
      }
    },
    [accountId, continueSync, fail, signedIn, targets.kind],
  );

  const setSyncMode = useCallback(async (mode: SyncMode) => {
    const current = stateRef.current.sync;
    if (!current) {
      return;
    }
    await updateImportLinkSyncMode(current.link.id, mode);
    const link = {...current.link, syncMode: mode};
    const diff =
      current.keyed && current.targetVideoIds
        ? diffPlaylistSync({
            base: current.base,
            source: current.keyed,
            targetVideoIds: current.targetVideoIds,
            mode,
            sourceTruncated: !!current.source?.truncated,
          })
        : current.diff;
    setState(previous => ({
      ...previous,
      sync: previous.sync ? {...previous.sync, link, diff} : previous.sync,
    }));
  }, []);

  const toggleRemoval = useCallback((videoId: string) => {
    setState(previous => {
      if (!previous.sync) {
        return previous;
      }
      const kept = previous.sync.keptRemovals;
      return {
        ...previous,
        sync: {
          ...previous.sync,
          keptRemovals: kept.includes(videoId)
            ? kept.filter(id => id !== videoId)
            : [...kept, videoId],
        },
      };
    });
  }, []);

  const toggleRestored = useCallback((id: string) => {
    setState(previous => {
      if (!previous.sync) {
        return previous;
      }
      const restored = previous.sync.restored;
      return {
        ...previous,
        sync: {
          ...previous.sync,
          restored: restored.includes(id)
            ? restored.filter(entry => entry !== id)
            : [...restored, id],
        },
      };
    });
  }, []);

  /**
   * Applies a reviewed sync. The stored snapshot is only replaced once every
   * step worked; a retry reloads the target first, and additions skip videos
   * that are already there, so nothing is added twice.
   */
  const applySync = useCallback(async () => {
    const current = stateRef.current;
    const syncState = current.sync;
    if (!syncState?.diff || !syncState.keyed) {
      return;
    }
    const {link, diff} = syncState;
    setState(previous => ({...previous, phase: "saving", failure: undefined}));
    try {
      const present = await loadTargetVideoIds(
        link.targetKind,
        link.targetPlaylistId,
        youtube,
        youtubeTV,
      );
      const presentSet = new Set(present);
      const removals =
        link.syncMode === "mirror"
          ? diff.toRemove
              .map(removal => removal.videoId)
              .filter(
                videoId =>
                  !syncState.keptRemovals.includes(videoId) &&
                  presentSet.has(videoId),
              )
          : [];
      await removeFromTarget(
        link.targetKind,
        link.targetPlaylistId,
        removals,
        server,
      );
      removals.forEach(videoId => presentSet.delete(videoId));

      const restoredEntries = diff.skippedByUser.filter(entry =>
        syncState.restored.includes(entryId(entry)),
      );
      const restoredSet = new Set(syncState.restored);
      const candidateById = new Map<string, LocalPlaylistTrack>();
      toLocalTracks(selectedCandidates(current.matches)).forEach(track =>
        candidateById.set(track.videoId, track),
      );
      restoredEntries.forEach(entry =>
        candidateById.set(entry.videoId!, restoredTrack(entry)),
      );
      const appendIds = videosToAppend(
        [
          ...restoredEntries.map(entry => ({
            selected: {
              videoId: entry.videoId!,
              title: entry.title,
              artists: entry.artists,
              type: "song" as const,
            },
            excluded: false,
          })),
          ...current.matches,
        ] as TrackMatch[],
        presentSet,
      );
      await appendToTarget(
        link.targetKind,
        link.targetPlaylistId,
        appendIds.map(id => candidateById.get(id)!),
        server,
      );

      const added = diff.toAdd.map((keyed, index) => ({
        keyed,
        match: current.matches[index],
      }));
      await saveImportLink(
        {
          ...link,
          lastSyncedAt: Date.now(),
          lastSourceHash: sourceHash(syncState.keyed),
          truncated: !!syncState.source?.truncated,
          sourceName: syncState.source?.name ?? link.sourceName,
        },
        nextSyncBase(diff, added, restoredSet),
      );
      notifyPlaylistChanged(link.targetPlaylistId);
      setState(previous => ({
        ...previous,
        phase: "done",
        result: {
          playlistId: link.targetPlaylistId,
          target: link.targetKind,
          saved: appendIds.length,
        },
      }));
    } catch (error) {
      LOGGER.warn("Applying the sync failed: ", error);
      fail(importErrorCodeOf(error, "syncFailed"), "sync");
    }
  }, [fail, server, youtube, youtubeTV]);

  const removeLink = useCallback(async () => {
    const link = stateRef.current.sync?.link;
    if (link) {
      await deleteImportLink(link.id);
    }
  }, []);

  /** Repeats what failed; for a sync, a failed reload starts it again. */
  const retry = useCallback(async () => {
    const current = stateRef.current;
    if (current.failure?.retry === "save") {
      await save();
    } else if (current.failure?.retry === "sync" && current.sync) {
      if (current.sync.diff) {
        await applySync();
      } else {
        await startSync(current.sync.link.id);
      }
    }
  }, [applySync, save, startSync]);

  const reset = useCallback(() => {
    abort.current?.abort();
    setState(initialState(targets.kind));
    setDraft(loadImportDraft());
  }, [targets.kind]);

  return {
    ...state,
    sync,
    signedIn,
    availableTargets: targets.available,
    draft,
    submitInput,
    submitFile,
    resumeDraft,
    discardDraft,
    cancel,
    retryFailed,
    chooseCandidate,
    setExcluded,
    searchManually,
    setName,
    setTarget,
    save,
    startSync,
    setSyncMode,
    toggleRemoval,
    toggleRestored,
    applySync,
    removeLink,
    retry,
    reset,
  };
}

export type PlaylistImport = ReturnType<typeof usePlaylistImport>;
