import TrackPlayer, {
  Event,
  PlaybackState,
  type PlaybackErrorCode,
  useIsPlaying,
  useProgress,
} from "@rntp/player";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {Platform} from "react-native";
import {SharedValue, useSharedValue} from "react-native-reanimated";

import useVideoDataGenerator from "../hooks/music/useVideoDataGenerator";
import Logger from "../utils/Logger";
import {YTNodes} from "../utils/Youtube";

import {useAppData} from "@/context/AppDataContext";
import {useNetworkStatus} from "@/context/NetworkContext";
import {useYoutubeContext} from "@/context/YoutubeContext";
import {
  getTrackInfoForVideo,
  getUpNextForVideoWithPlaylist,
} from "@/downloader/DBData";
import {
  VideoData,
  YTPlaylistPanel,
  YTPlaylistPanelContinuation,
  YTPlaylistPanelItem,
  YTTrackInfo,
} from "@/extraction/Types";
import {
  parseTrackInfoPlaylist,
  parseTrackInfoPlaylistContinuation,
} from "@/extraction/YTElements";
import {getVideoRemoteCommands} from "@/hooks/video/videoRemoteCommands";
import {useTranslation} from "@/localization";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {sleepTimer} from "@/utils/SleepTimer";
import {
  audioSourceToMediaItem,
  resolveAudioStreamingSource,
} from "@/utils/music/AudioPlaybackSource";
import {
  getLoudnessGain,
  parseLoudnessNormalizationMode,
} from "@/utils/music/LoudnessNormalization";
import {
  type MusicPlaybackOwner,
  clampPlaybackPosition,
  shouldResumeAudioAfterVideo,
} from "@/utils/music/MusicVideoMode";
import {NetworkRecovery} from "@/utils/music/NetworkRecovery";
import {
  getNextPlaylistItem,
  getPreviousPlaylistItem,
  insertAfterCurrent,
  moveQueueItem as moveQueueEntry,
  removeQueueItem as removeQueueEntry,
  RepeatOption,
  shouldRepeatCurrent,
  shufflePlaylistAfterCurrent,
} from "@/utils/music/PlaylistPlayback";
import {isNetworkError, retryDelayMs} from "@/utils/network/connectivity";

export type {RepeatOption} from "@/utils/music/PlaylistPlayback";

export type MusicPlaybackStatus =
  | "idle"
  | "loading"
  | "ready"
  | "buffering"
  | "playing"
  | "paused"
  | "ended"
  | "error";

export interface MusicPlaybackError {
  code: PlaybackErrorCode;
  message: string;
  trackId?: string;
}

export interface MusicVideoController {
  seek: (seconds: number) => void;
}

/**
 * Connects the video surface of the player screen with the playback here.
 * While a surface holds a track, it plays the track and RNTP stays paused;
 * the transport controls of the context are routed to the video instead.
 */
export interface MusicVideoBridge {
  /** RNTP position of the selected track, where a new surface starts. */
  getAudioPosition: (trackId: string) => number;
  /** Takes over playback; false when the track is no longer selected. */
  claim: (trackId: string, controller: MusicVideoController) => boolean;
  /** Hands playback back to RNTP at the video's position. */
  release: (trackId: string, positionSeconds: number) => void;
  paused: boolean;
  onProgress: (positionSeconds: number, durationSeconds?: number) => void;
  onStatus: (status: MusicPlaybackStatus) => void;
  onEnd: () => void;
  /** The video cannot be played; the player falls back to the song. */
  onUnavailable: (reason: unknown) => void;
}

interface MusicPlayerContextType {
  setCurrentItem: (
    item: VideoData,
    upNextUpdate?: boolean,
    addToUpNext?: boolean,
  ) => void;
  setPlaylistViaEndpoint: (
    endpoint: YTNodes.NavigationEndpoint,
    upNextUpdate?: boolean,
  ) => void;
  setPlaylistViaLocalDownload: (id: string) => void;
  currentItem?: YTTrackInfo;
  playlist?: YTPlaylistPanel;
  // Automix
  automix: boolean;
  setAutomix: (automix: boolean) => void;
  automixPlaylist?: YTPlaylistPanel;
  // Player options
  shuffle: boolean;
  setShuffle: (shuffle: boolean) => void;
  repeat?: RepeatOption;
  setRepeat: (repeat: RepeatOption | undefined) => void;
  // Play Functions
  currentTime: SharedValue<number>;
  duration: SharedValue<number>;
  /** Seconds of the current track that are loaded ahead (network or disk). */
  bufferedTime: SharedValue<number>;
  playing: boolean;
  playbackStatus: MusicPlaybackStatus;
  playbackError?: MusicPlaybackError;
  play: () => void;
  /** Reloads the current track after a failure, or loads the one that failed. */
  retryPlayback: () => void;
  pause: () => void;
  previous: () => Promise<void>;
  next: () => Promise<void>;
  seek: (seconds: number) => void;
  fetchMorePlaylistData: () => void;
  fetchMoreAutomixPlaylistData: () => void;
  /** Plays the item after the current track; false without a queue. */
  addAsNextItem: (item: VideoData) => boolean;
  /** Moves a queue entry, by its indices in `playlist.items`. */
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  /** Removes an entry from the queue; the playing track cannot be removed. */
  removeQueueItem: (id: string) => void;
  // Video mode
  /** The song/video choice; it applies while the track has a video. */
  videoMode: boolean;
  setVideoMode: (enabled: boolean) => void;
  videoBridge: MusicVideoBridge;
}

const LOGGER = Logger.extend("MUSIC_CTX");

/** How long playback may keep buffering after a reconnect before reloading. */
const STALLED_AFTER_RECONNECT_MS = 8_000;

/** How long the music fades out before the sleep timer stops it. */
const SLEEP_TIMER_FADE_SECONDS = 10;

// @ts-ignore
const MusicPlayerCtx = createContext<MusicPlayerContextType>({});

interface MusicPlayerProviderProps {
  children?: React.ReactNode;
}

interface MusicPlayerProgressBridgeProps {
  activeTrack: React.RefObject<YTTrackInfo | undefined>;
  playbackOwner: React.RefObject<MusicPlaybackOwner>;
  currentTime: SharedValue<number>;
  duration: SharedValue<number>;
  bufferedTime: SharedValue<number>;
}

/**
 * Keeps RNTP's React-state polling local to this otherwise invisible leaf.
 * Only the Reanimated values escape, so progress updates do not re-render the
 * provider and every consumer of MusicPlayerCtx.
 */
function MusicPlayerProgressBridge({
  activeTrack,
  playbackOwner,
  currentTime,
  duration,
  bufferedTime,
}: MusicPlayerProgressBridgeProps) {
  const progress = useProgress(0.25);

  useEffect(() => {
    // The paused RNTP item would report a frozen position over the video's.
    if (playbackOwner.current === "video") {
      return;
    }
    currentTime.value = progress.position;
    duration.value =
      progress.duration || activeTrack.current?.durationSeconds || 0;
    // Disk-cached data counts as loaded too, e.g. for a replayed track.
    bufferedTime.value = Math.max(progress.buffered, progress.cached);
  }, [
    activeTrack,
    bufferedTime,
    currentTime,
    duration,
    playbackOwner,
    progress.buffered,
    progress.cached,
    progress.duration,
    progress.position,
  ]);

  return null;
}

export function MusicPlayerContext({children}: MusicPlayerProviderProps) {
  const {appSettings} = useAppData();
  const {t} = useTranslation();
  const translationRef = useRef(t);
  translationRef.current = t;
  const {videoExtractor, videoExtractorNavigationEndpoint} =
    useVideoDataGenerator();
  const youtube = useYoutubeContext();

  const audioPlaying = useIsPlaying();
  const [playbackStatus, setPlaybackStatus] =
    useState<MusicPlaybackStatus>("idle");
  // Read by the remote command listeners without re-subscribing them.
  const playbackStatusRef = useRef(playbackStatus);
  playbackStatusRef.current = playbackStatus;
  const [playbackError, setPlaybackError] = useState<MusicPlaybackError>();
  const duration = useSharedValue(0);
  const currentTime = useSharedValue(0);
  const bufferedTime = useSharedValue(0);
  const [playlist, setPlaylist] = useState<YTPlaylistPanel>();
  const playlistContinuation = useRef<YTPlaylistPanelContinuation>(undefined);
  const [currentVideoData, setCurrentVideoData] = useState<YTTrackInfo>();
  const selectionGeneration = useRef(0);
  const playbackGeneration = useRef(0);
  const activeTrack = useRef<YTTrackInfo | undefined>(undefined);
  const playbackIntent = useRef(false);
  const replacementInProgress = useRef(false);
  const retryGeneration = useRef<number | undefined>(undefined);
  const endedGeneration = useRef<number | undefined>(undefined);
  const refreshInFlight = useRef<
    | {
        generation: number;
        promise: Promise<boolean>;
      }
    | undefined
  >(undefined);
  const [sourceExpiresAt, setSourceExpiresAt] = useState<number>();
  /** The latest selected track, already set while its state update is pending. */
  const selectedTrack = useRef<YTTrackInfo | undefined>(undefined);

  // On the go the connection drops between cells or in tunnels. A failure
  // caused by that says nothing about the track, so instead of ending in an
  // error state the player remembers what failed and repeats it once the
  // connection is back; see `NetworkRecovery`.
  const {offline, connectionLost} = useNetworkStatus();
  const networkDown = offline || connectionLost;
  const networkDownRef = useRef(networkDown);
  networkDownRef.current = networkDown;
  const recovery = useMemo(
    () => new NetworkRecovery({delayMs: retryDelayMs}),
    [],
  );
  useEffect(() => {
    recovery.setNetworkDown(networkDown);
  }, [networkDown, recovery]);
  useEffect(() => () => recovery.cancel(), [recovery]);
  const isConnectivityFailure = useCallback(
    (error?: unknown) => networkDownRef.current || isNetworkError(error),
    [],
  );
  const showWaitingForNetwork = useCallback((trackId?: string) => {
    setPlaybackStatus("error");
    setPlaybackError({
      code: "network",
      message: translationRef.current("music.error.network.message"),
      trackId,
    });
  }, []);

  // Video mode
  const [videoMode, setVideoMode] = useState(false);
  const playbackOwner = useRef<MusicPlaybackOwner>("audio");
  const [videoActive, setVideoActive] = useState(false);
  const [videoPaused, setVideoPausedState] = useState(true);
  const videoPausedRef = useRef(true);
  const videoController = useRef<MusicVideoController | undefined>(undefined);
  const playing = videoActive ? !videoPaused : audioPlaying;

  const setVideoPaused = useCallback((paused: boolean) => {
    videoPausedRef.current = paused;
    setVideoPausedState(paused);
  }, []);

  const selectResolvedTrack = useCallback(
    async (
      request: () => Promise<YTTrackInfo>,
      onSelected?: (track: YTTrackInfo) => void,
    ): Promise<YTTrackInfo | undefined> => {
      const generation = ++selectionGeneration.current;

      try {
        const track = await request();
        if (generation !== selectionGeneration.current) {
          LOGGER.debug(`Discarding stale track request for ${track.id}`);
          return undefined;
        }

        recovery.succeeded();
        selectedTrack.current = track;
        setCurrentVideoData(track);
        onSelected?.(track);
        return track;
      } catch (error: any) {
        if (generation !== selectionGeneration.current) {
          return undefined;
        }

        LOGGER.warn(error);
        if (isConnectivityFailure(error)) {
          // Load the track once the connection is back, unless the user
          // picked another one in the meantime.
          recovery.schedule(() => {
            if (generation === selectionGeneration.current) {
              selectResolvedTrack(request, onSelected).catch(LOGGER.warn);
            }
          });
          // Offline, the app-wide notice already says why; a flaky
          // connection that still looks online gets its own hint.
          if (!networkDownRef.current) {
            showMessage({
              type: "warning",
              message: translationRef.current("music.error.network.title"),
              description: translationRef.current(
                "music.error.network.message",
              ),
            });
          }
          // A track that keeps playing is not interrupted; one that ended
          // shows that the next one is on its way.
          if (!TrackPlayer.isPlaying()) {
            showWaitingForNetwork(selectedTrack.current?.id);
          }
          return undefined;
        }
        showMessage({
          type: "warning",
          message: translationRef.current("music.error.loading"),
          description: String(error?.message ?? error),
        });
        return undefined;
      }
    },
    [isConnectivityFailure, recovery, showWaitingForNetwork],
  );

  // Automix data
  const [automix, setAutomix] = useState(false);
  const [automixPlaylist, setAutomixPlaylist] = useState<YTPlaylistPanel>();
  const automixPlaylistContinuation =
    useRef<YTPlaylistPanelContinuation>(undefined);
  // Player options
  // TODO: Replace with reducer fkt?
  const [shuffle, setShuffle] = useState(false);
  const shuffleBackup = useRef<YTPlaylistPanelItem[]>(undefined);
  const [repeat, setRepeat] = useState<RepeatOption>();
  // TODO: Add repeat all, one in the future here

  useEffect(() => {
    if (automix && currentVideoData) {
      fetchUpNextAutomixPlaylist(currentVideoData);
    }
  }, [automix]);

  useEffect(() => {
    // Fetch continuation for Automix Playlist if less than 8 contained
    if (automix && automixPlaylist && automixPlaylist?.items.length < 8) {
      fetchMoreUpNextAutomixPlaylist().catch(LOGGER.warn);
    }
  }, [automix, automixPlaylist]);

  useEffect(() => {
    setPlaylist(prevState => {
      if (!prevState) {
        return undefined;
      }
      if (shuffle) {
        shuffleBackup.current = prevState.items;
      }
      return {
        ...prevState,
        items: shuffle
          ? shufflePlaylistAfterCurrent(prevState.items, currentVideoData?.id)
          : (shuffleBackup.current ?? []),
      };
    });
  }, [shuffle]);

  // Fkt to shuffle Playlist if enabled
  const shuffleUpNextPlaylist = useCallback(
    (p: YTPlaylistPanel, curVideoData: YTTrackInfo) => {
      if (shuffle) {
        // Save current playlist order
        shuffleBackup.current = p.items;

        return {
          ...p,
          items: shufflePlaylistAfterCurrent(p.items, curVideoData.id),
        };
      } else {
        // Do nothing if no shuffle enabled
        return p;
      }
    },
    [shuffle],
  );

  const fetchUpNextPlaylist = (curVideoData: YTTrackInfo) => {
    // TODO: Add shuffle support by shuffle if enabled beforehand
    if (curVideoData.localPlaylistId) {
      LOGGER.debug("Fetching local up next playlist");
      getUpNextForVideoWithPlaylist(
        curVideoData.id,
        curVideoData.localPlaylistId,
      )
        .then(p => {
          LOGGER.debug("UpNext Playlist: ", JSON.stringify(p));
          setPlaylist(shuffleUpNextPlaylist(p, curVideoData));
          playlistContinuation.current = undefined;
        })
        .catch(error =>
          LOGGER.debug(`Error fetching local playlist: ${error}`),
        );
    } else {
      LOGGER.debug("Fetching up next playlist: ", curVideoData.title);
      const isLocalTrack =
        (curVideoData.originalData as {type?: string}).type === "Local";
      if (isLocalTrack && !youtube?.music) {
        LOGGER.debug("Skipping online up next before YouTube is initialized");
        return;
      }

      const upNextRequest =
        // A downloaded track only carries the local marker, not a TrackInfo
        // instance. Playlist metadata may still be fetched by its YouTube id.
        isLocalTrack
          ? youtube!.music.getUpNext(curVideoData.id, false)
          : curVideoData.originalData.getUpNext(false);

      upNextRequest
        .then(p => {
          setPlaylist(
            shuffleUpNextPlaylist(parseTrackInfoPlaylist(p), curVideoData),
          );
          playlistContinuation.current = undefined;
        })
        .catch(() => LOGGER.debug("No new Track Playlist available"));
    }
  };

  const fetchMorePlaylistData = async () => {
    // TODO: Check for local
    if (playlist?.localPlaylist) {
      LOGGER.debug("Skipping fetch more for local playlist");
      return;
    }

    if (currentVideoData && playlist) {
      const continuation =
        await currentVideoData.originalData.getUpNextContinuation(
          playlistContinuation.current?.originalData ?? playlist.originalData,
        );

      const parsedData = parseTrackInfoPlaylistContinuation(continuation);
      // Filter out already existing data in queue, as it continues sometimes start at current playing item causing duplicate issues
      const newItems = parsedData.items.filter(item => {
        return playlist.items.findIndex(i => i.id === item.id) === -1;
      });

      // Add new items to shuffle backup
      if (shuffleBackup.current) {
        shuffleBackup.current = [...shuffleBackup.current, ...newItems];
      }

      // Appended to the latest queue, not to the one this request started
      // with: "play next" may have inserted a track while the continuation
      // was loading, and replacing the queue would drop it again.
      setPlaylist(prevState => {
        const base = prevState ?? playlist;
        return {
          ...base,
          items: [
            ...base.items,
            ...newItems.filter(
              item => base.items.findIndex(i => i.id === item.id) === -1,
            ),
          ],
        };
      });
      playlistContinuation.current = parsedData;
      return parsedData;
    }
  };

  const fetchPlaylistDataWrapper = () => {
    fetchMorePlaylistData().catch(LOGGER.warn);
  };

  const fetchUpNextAutomixPlaylist = (curVideoData: YTTrackInfo) => {
    const isLocalTrack =
      (curVideoData.originalData as {type?: string}).type === "Local";
    if (isLocalTrack && !youtube?.music) {
      LOGGER.debug("Skipping automix before YouTube is initialized");
      return;
    }

    (isLocalTrack
      ? youtube!.music.getUpNext(curVideoData.id, true)
      : curVideoData.originalData.getUpNext(true)
    )
      .then(p => {
        const parsedData = parseTrackInfoPlaylist(p);

        // Filter out already existing data in queue, as it continues sometimes start at current playing item causing duplicate issues
        // Skip the first element as this is normally the one already in the normal up next playlist
        const filteredItems = parsedData.items.splice(1).filter(item => {
          if (playlist) {
            return playlist.items.findIndex(i => i.id === item.id) === -1;
          }
          // Do not include current video in automix playlist to probit duplicate of "normal" up-next playlist
          return item.id !== curVideoData.id;
        });

        setAutomixPlaylist({
          ...parsedData,
          items: filteredItems,
        });
        automixPlaylistContinuation.current = undefined;
      })
      .catch(error =>
        LOGGER.debug(
          `No new Automix Track Playlist available. Error: ${error}`,
        ),
      );
  };

  const fetchMoreUpNextAutomixPlaylist = async () => {
    if (currentVideoData && automixPlaylist) {
      LOGGER.debug("Fetching up next auto playlist");
      const continuation =
        await currentVideoData.originalData.getUpNextContinuation(
          automixPlaylistContinuation.current?.originalData ??
            automixPlaylist.originalData,
        );

      const parsedData = parseTrackInfoPlaylistContinuation(continuation);
      // Filter out already existing data in queue, as it continues sometimes start at current playing item causing duplicate issues
      const newItems = parsedData.items.filter(item => {
        return (
          automixPlaylist.items.findIndex(i => i.id === item.id) === -1 &&
          (!playlist || playlist.items.findIndex(i => i.id === item.id) === -1)
        );
      });

      setAutomixPlaylist({
        ...automixPlaylist,
        items: [...automixPlaylist.items, ...newItems],
      });
      automixPlaylistContinuation.current = parsedData;
      return parsedData;
    }
  };

  useEffect(() => {
    if (appSettings.trackingEnabled && currentVideoData) {
      const addToWatchHistory = currentVideoData.originalData.addToWatchHistory;
      if (typeof addToWatchHistory === "function") {
        addToWatchHistory
          .call(currentVideoData.originalData)
          .catch(LOGGER.warn);
      }
    }
  }, [currentVideoData, appSettings.trackingEnabled]);

  const setCurrentPlaylist = (
    videoData: VideoData,
    upNextUpdate = true,
    addToUpNext = false,
  ) => {
    selectResolvedTrack(
      () => videoExtractor(videoData),
      curVideoData => {
        if (upNextUpdate) {
          fetchUpNextPlaylist(curVideoData);
          automix && fetchUpNextAutomixPlaylist(curVideoData);
        } else if (addToUpNext && playlist) {
          const playlistItem: YTPlaylistPanelItem = {
            ...videoData,
            selected: false,
          };
          // Unshuffling restores the backup, which must not lose the track.
          if (shuffleBackup.current) {
            shuffleBackup.current = [
              ...shuffleBackup.current.filter(i => i.id !== playlistItem.id),
              playlistItem,
            ];
          }
          setPlaylist(prevState => {
            // Fallback for typechecks
            if (!prevState) {
              return undefined;
            }
            return {
              ...prevState,
              items: [...prevState?.items, playlistItem],
            };
          });

          // Update Automix Playlist to remove selected item
          setAutomixPlaylist(prevState => {
            // Skip if automix not fetched
            if (!prevState) {
              return undefined;
            }
            return {
              ...prevState,
              items: [...prevState.items.filter(i => i.id !== playlistItem.id)],
            };
          });
        }
      },
    ).catch(LOGGER.warn);
  };
  const setPlaylistViaEndpoint = (
    endpoint: YTNodes.NavigationEndpoint,
    upNextUpdate = true,
  ) => {
    selectResolvedTrack(
      () => videoExtractorNavigationEndpoint(endpoint),
      curVideoData => {
        if (upNextUpdate) {
          fetchUpNextPlaylist(curVideoData);
          automix && fetchUpNextAutomixPlaylist(curVideoData);
        }
      },
    ).catch(LOGGER.warn);
  };

  const setPlaylistViaLocalDownload = async (id: string) => {
    await selectResolvedTrack(async () => {
      const localTrack = await getTrackInfoForVideo(id);
      if (!localTrack?.localFileUrl) {
        throw new Error("Downloaded audio file is not available");
      }

      const resolved = await resolveAudioStreamingSource(youtube, id, {
        localUrl: localTrack.localFileUrl,
        localLoudnessDb: localTrack.localLoudnessDb,
      });
      if (!resolved) {
        throw new Error("Downloaded audio source is not playable");
      }

      return {...localTrack, audioSource: resolved.source};
    });
  };

  const refreshActiveSource = useCallback(
    (generation: number, reason: "expiry" | "error"): Promise<boolean> => {
      const pending = refreshInFlight.current;
      if (pending?.generation === generation) {
        return pending.promise;
      }

      const promise = (async () => {
        const track = activeTrack.current;
        if (!track?.audioSource) {
          throw new Error("No active audio source to refresh");
        }

        const savedPosition = TrackPlayer.getProgress().position;
        const shouldResume =
          playbackOwner.current === "audio" &&
          (playbackIntent.current || TrackPlayer.isPlaying());
        replacementInProgress.current = true;
        setPlaybackStatus("loading");
        setPlaybackError(undefined);

        const resolved = await resolveAudioStreamingSource(youtube, track.id, {
          localUrl:
            track.audioSource.kind === "local"
              ? track.audioSource.url
              : undefined,
          localLoudnessDb: track.audioSource.loudnessDb,
        });

        if (
          generation !== playbackGeneration.current ||
          track.id !== activeTrack.current?.id
        ) {
          LOGGER.debug(`Discarding stale ${reason} refresh for ${track.id}`);
          return false;
        }
        if (!resolved) {
          throw new Error("No replacement audio source is available");
        }

        const position = Math.max(
          savedPosition,
          TrackPlayer.getProgress().position,
        );
        const refreshedTrack = {...track, audioSource: resolved.source};
        TrackPlayer.setMediaItem(
          audioSourceToMediaItem(refreshedTrack, resolved.source),
        );
        if (position > 0) {
          TrackPlayer.seekTo(position);
        }
        if (shouldResume) {
          playbackIntent.current = true;
          TrackPlayer.play();
        } else {
          TrackPlayer.pause();
        }

        activeTrack.current = refreshedTrack;
        recovery.succeeded();
        setSourceExpiresAt(resolved.source.expires?.getTime());
        LOGGER.info(`Refreshed ${reason} audio source for ${track.id}`);
        return true;
      })()
        .catch((error: any) => {
          if (generation !== playbackGeneration.current) {
            return false;
          }

          if (isConnectivityFailure(error)) {
            LOGGER.warn(
              `Refreshing ${reason} audio source for ${
                activeTrack.current?.id ?? "unknown"
              } waits for the connection: `,
              error,
            );
            showWaitingForNetwork(activeTrack.current?.id);
            recovery.schedule(() => {
              if (generation === playbackGeneration.current) {
                refreshActiveSource(generation, reason).catch(LOGGER.warn);
              }
            });
            return false;
          }

          LOGGER.error(
            `Refreshing ${reason} audio source failed for ${
              activeTrack.current?.id ?? "unknown"
            }: `,
            error,
          );
          showMessage({
            type: "warning",
            message: translationRef.current("music.error.reload"),
            description: String(error?.message ?? error),
          });
          setPlaybackStatus("error");
          setPlaybackError({
            code: "unknown",
            message: String(error?.message ?? error),
            trackId: activeTrack.current?.id,
          });
          return false;
        })
        .finally(() => {
          if (refreshInFlight.current?.promise === promise) {
            refreshInFlight.current = undefined;
            replacementInProgress.current = false;
          }
        });

      refreshInFlight.current = {generation, promise};
      return promise;
    },
    [isConnectivityFailure, recovery, showWaitingForNetwork, youtube],
  );

  // A player that lost its connection may not report an error at all and
  // keep buffering instead. If it has not picked up again a while after the
  // connection came back, the source is loaded again at the same position.
  const wasNetworkDown = useRef(networkDown);
  useEffect(() => {
    const reconnected = wasNetworkDown.current && !networkDown;
    wasNetworkDown.current = networkDown;
    if (!reconnected) {
      return;
    }
    const generation = playbackGeneration.current;
    const timer = setTimeout(() => {
      if (
        generation === playbackGeneration.current &&
        playbackOwner.current === "audio" &&
        playbackIntent.current &&
        TrackPlayer.getPlaybackState() === PlaybackState.Buffering
      ) {
        LOGGER.info("Still buffering after the reconnect, reloading source");
        refreshActiveSource(generation, "error").catch(LOGGER.warn);
      }
    }, STALLED_AFTER_RECONNECT_MS);
    return () => clearTimeout(timer);
    // Only the transition back online matters, not every new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networkDown]);

  const loudnessNormalization = parseLoudnessNormalizationMode(
    appSettings.musicLoudnessNormalization,
  );
  const trackLoudnessDb = currentVideoData?.audioSource?.loudnessDb;

  // Declared before the loading effect so the gain is applied before playback
  // of a new track starts.
  useEffect(() => {
    const gain = getLoudnessGain(trackLoudnessDb, loudnessNormalization);
    LOGGER.debug(
      `Loudness ${trackLoudnessDb ?? "unknown"} dB (${loudnessNormalization}) -> volume ${gain.toFixed(2)}`,
    );
    TrackPlayer.setVolume(gain);
  }, [loudnessNormalization, trackLoudnessDb]);

  useEffect(() => {
    const generation = ++playbackGeneration.current;
    // A waiting reload belonged to the previous track.
    recovery.cancel();
    retryGeneration.current = undefined;
    endedGeneration.current = undefined;
    refreshInFlight.current = undefined;
    replacementInProgress.current = false;
    setSourceExpiresAt(undefined);
    setPlaybackError(undefined);

    if (!currentVideoData) {
      activeTrack.current = undefined;
      setPlaybackStatus("idle");
      return;
    }

    activeTrack.current = currentVideoData;
    setPlaybackStatus("loading");
    currentTime.value = 0;
    bufferedTime.value = 0;
    duration.value = currentVideoData.durationSeconds ?? 0;

    if (!currentVideoData.audioSource) {
      LOGGER.error(`Track ${currentVideoData.id} has no playable audio source`);
      showMessage({
        type: "warning",
        message: translationRef.current("music.error.unavailable"),
        description: translationRef.current("music.error.noSource"),
      });
      setPlaybackStatus("error");
      setPlaybackError({
        code: "source",
        message: translationRef.current("music.error.noSource"),
        trackId: currentVideoData.id,
      });
      return;
    }

    try {
      TrackPlayer.setMediaItem(
        audioSourceToMediaItem(currentVideoData, currentVideoData.audioSource),
      );
      if (generation !== playbackGeneration.current) {
        return;
      }

      setSourceExpiresAt(currentVideoData.audioSource.expires?.getTime());
      playbackIntent.current = true;
      // A video surface that already claimed the track plays it instead; RNTP
      // only keeps the item for the hand-back.
      if (playbackOwner.current === "audio") {
        TrackPlayer.play();
      }
    } catch (error: any) {
      LOGGER.error(`Loading track ${currentVideoData.id} failed: `, error);
      showMessage({
        type: "warning",
        message: translationRef.current("music.error.loading"),
        description: String(error?.message ?? error),
      });
      setPlaybackStatus("error");
      setPlaybackError({
        code: "unknown",
        message: String(error?.message ?? error),
        trackId: currentVideoData.id,
      });
    }
  }, [bufferedTime, currentTime, currentVideoData, duration]);

  useEffect(() => {
    if (!sourceExpiresAt) {
      return;
    }

    const generation = playbackGeneration.current;
    const delay = Math.max(0, sourceExpiresAt - Date.now() - 60_000);
    const timer = setTimeout(() => {
      refreshActiveSource(generation, "expiry").catch(LOGGER.warn);
    }, delay);

    return () => clearTimeout(timer);
  }, [currentVideoData?.id, refreshActiveSource, sourceExpiresAt]);

  useEffect(() => {
    return () => {
      selectionGeneration.current += 1;
      playbackGeneration.current += 1;
    };
  }, []);

  const onEndReached = useCallback(async () => {
    if (shouldRepeatCurrent(repeat)) {
      LOGGER.debug("Repeating same song");
      if (playbackOwner.current === "video") {
        videoController.current?.seek(0);
        setVideoPaused(false);
        return;
      }
      TrackPlayer.seekTo(0);
      playbackIntent.current = true;
      TrackPlayer.play();
      return;
    }

    if (playlist) {
      const currentIndex = playlist.items.findIndex(
        v => v.id === currentVideoData?.id,
      );
      if (currentIndex >= 0) {
        const newIndex = currentIndex + 1;
        LOGGER.debug(`Switching to newIndex: ${newIndex}`);
        if (newIndex >= playlist.items.length) {
          // youtubei.js throws when the queue has no continuation; that only
          // means the end is reached, and automix or Repeat All may follow.
          const contData = await fetchMorePlaylistData().catch(error => {
            LOGGER.debug(`No queue continuation: ${error}`);
            return undefined;
          });
          if (contData) {
            await selectResolvedTrack(() => videoExtractor(contData.items[0]));
            return; // Return to skip Repeat All
          } else if (!repeat && automix && automixPlaylist) {
            // Set first Automix item as next item
            setCurrentPlaylist(automixPlaylist.items[0], false, true);
            return; // Return to skip Repeat All
          } else {
            LOGGER.warn(
              "Fetching playlist continuation failed. Skipping setting next song!",
            );
          }
          if (repeat === "RepeatAll") {
            const nextElement = getNextPlaylistItem(
              playlist.items,
              currentVideoData?.id,
              repeat,
            );
            if (!nextElement) {
              return;
            }
            await selectResolvedTrack(() => videoExtractor(nextElement));
          }
        } else {
          const nextElement = getNextPlaylistItem(
            playlist.items,
            currentVideoData?.id,
            repeat,
          );
          if (!nextElement) {
            return;
          }
          await selectResolvedTrack(() => videoExtractor(nextElement));
        }
      } else if (repeat) {
        // Item not found in playlist repeat the current item if repeat is set
      }
    }
  }, [
    currentVideoData,
    playlist,
    automixPlaylist,
    automix,
    repeat,
    selectResolvedTrack,
    setVideoPaused,
    videoExtractor,
  ]);

  useEffect(() => {
    const stateSubscription = TrackPlayer.addEventListener(
      Event.PlaybackStateChanged,
      ({state}) => {
        // RNTP is paused while the video plays; its events describe nothing.
        if (playbackOwner.current === "video") {
          return;
        }
        switch (state) {
          case PlaybackState.Idle:
            setPlaybackStatus("idle");
            break;
          case PlaybackState.Ready:
            setPlaybackStatus(TrackPlayer.isPlaying() ? "playing" : "ready");
            break;
          case PlaybackState.Buffering:
            setPlaybackStatus("buffering");
            break;
          case PlaybackState.Ended:
            setPlaybackStatus("ended");
            break;
          case PlaybackState.Error:
            setPlaybackStatus("error");
            break;
        }

        if (state !== PlaybackState.Ended) {
          if (state === PlaybackState.Ready) {
            endedGeneration.current = undefined;
          }
          return;
        }

        const generation = playbackGeneration.current;
        if (endedGeneration.current === generation) {
          return;
        }

        endedGeneration.current = generation;
        if (sleepTimer.consumeEnd()) {
          // Back at the start of the song, so play works right away. Paused
          // first: seeking an ended player that still wants to play restarts it.
          playbackIntent.current = false;
          TrackPlayer.pause();
          TrackPlayer.seekTo(0);
          return;
        }
        onEndReached().catch(LOGGER.warn);
      },
    );

    const playingSubscription = TrackPlayer.addEventListener(
      Event.IsPlayingChanged,
      ({playing: isPlaying}) => {
        if (playbackOwner.current === "video") {
          return;
        }
        if (isPlaying) {
          playbackIntent.current = true;
          endedGeneration.current = undefined;
          setPlaybackStatus("playing");
          return;
        }

        const state = TrackPlayer.getPlaybackState();
        if (
          !replacementInProgress.current &&
          state !== PlaybackState.Buffering &&
          state !== PlaybackState.Error
        ) {
          playbackIntent.current = false;
          setPlaybackStatus(state === PlaybackState.Ready ? "paused" : "idle");
        }
      },
    );

    const transitionSubscription = TrackPlayer.addEventListener(
      Event.MediaItemTransition,
      ({item}) => {
        LOGGER.debug(`Active media item changed to ${item?.mediaId ?? "none"}`);
      },
    );

    const errorSubscription = TrackPlayer.addEventListener(
      Event.PlaybackError,
      ({code, message}) => {
        if (playbackOwner.current === "video") {
          return;
        }
        const generation = playbackGeneration.current;
        const trackId = activeTrack.current?.id ?? "unknown";
        const nativeTrackId = TrackPlayer.getActiveMediaItem()?.mediaId;
        LOGGER.error(
          `Music playback failed (${code}) for ${trackId}: ${message}`,
        );

        if (nativeTrackId && nativeTrackId !== trackId) {
          LOGGER.debug(
            `Ignoring stale playback error for native item ${nativeTrackId}`,
          );
          return;
        }

        // Without a connection a reload fails too and would use up the one
        // automatic retry; wait for the connection instead.
        if (networkDownRef.current) {
          LOGGER.info(`Music playback for ${trackId} waits for the connection`);
          showWaitingForNetwork(trackId);
          recovery.schedule(() => {
            if (generation === playbackGeneration.current) {
              refreshActiveSource(generation, "error").catch(LOGGER.warn);
            }
          });
          return;
        }

        setPlaybackStatus("error");
        setPlaybackError({code, message, trackId});

        if (retryGeneration.current === generation) {
          showMessage({
            type: "warning",
            message: translationRef.current("music.error.playbackFailed"),
            description: message,
          });
          return;
        }

        retryGeneration.current = generation;
        showMessage({
          type: "warning",
          message: translationRef.current("music.error.playbackInterrupted"),
          description: translationRef.current("music.error.retrying", {
            message,
          }),
        });
        refreshActiveSource(generation, "error").catch(LOGGER.warn);
      },
    );

    return () => {
      stateSubscription.remove();
      playingSubscription.remove();
      transitionSubscription.remove();
      errorSubscription.remove();
    };
  }, [onEndReached, recovery, refreshActiveSource, showWaitingForNetwork]);

  /**
   * After a failure a plain `play()` would restart the failed item, so the
   * waiting action runs now, or the current source is loaded again.
   */
  const retryPlayback = useCallback(() => {
    playbackIntent.current = true;
    if (recovery.runNow()) {
      return;
    }
    if (activeTrack.current?.audioSource) {
      retryGeneration.current = undefined;
      refreshActiveSource(playbackGeneration.current, "error").catch(
        LOGGER.warn,
      );
    }
  }, [recovery, refreshActiveSource]);

  const play = () => {
    if (playbackStatus === "error" && playbackOwner.current === "audio") {
      retryPlayback();
      return;
    }
    playbackIntent.current = true;
    setPlaybackError(undefined);
    if (playbackOwner.current === "video") {
      setVideoPaused(false);
      setPlaybackStatus("playing");
      return;
    }
    TrackPlayer.play();
  };

  const pause = () => {
    playbackIntent.current = false;
    if (playbackOwner.current === "video") {
      setVideoPaused(true);
      setPlaybackStatus("paused");
      return;
    }
    TrackPlayer.pause();
  };

  const pauseRef = useRef(pause);
  pauseRef.current = pause;

  // The native player counts the time as well: it fades the music out, and it
  // keeps counting in the background, where Android stops JavaScript timers.
  useEffect(() => {
    const sync = () => {
      const state = sleepTimer.getState();
      if (state?.type === "time") {
        TrackPlayer.sleepAfterTime(
          Math.max(1, (state.endsAt - Date.now()) / 1000),
          {fadeOutSeconds: SLEEP_TIMER_FADE_SECONDS},
        );
      } else {
        TrackPlayer.cancelSleepTimer();
      }
    };
    const unsubscribe = sleepTimer.subscribe(() => {
      // Without a set up player there is no music to stop.
      try {
        sync();
      } catch (error) {
        LOGGER.warn("Could not update the native sleep timer: ", error);
      }
    });
    const removeFired = sleepTimer.onFired(() => pauseRef.current());
    const nativeSubscription = TrackPlayer.addEventListener(
      Event.SleepTimerTriggered,
      () => sleepTimer.fire(),
    );
    return () => {
      unsubscribe();
      removeFired();
      nativeSubscription.remove();
    };
  }, []);

  const seek = (seconds: number) => {
    if (playbackOwner.current === "video") {
      videoController.current?.seek(seconds);
      return;
    }
    TrackPlayer.seekTo(seconds);
  };

  const getAudioPosition = useCallback(
    (trackId: string) =>
      activeTrack.current?.id === trackId
        ? TrackPlayer.getProgress().position
        : 0,
    [],
  );

  const claimVideo = useCallback(
    (trackId: string, controller: MusicVideoController) => {
      if (selectedTrack.current?.id !== trackId) {
        return false;
      }
      LOGGER.debug(`Video takes over playback of ${trackId}`);
      // Set first: pausing RNTP emits events the listeners must ignore.
      playbackOwner.current = "video";
      videoController.current = controller;
      TrackPlayer.pause();
      setVideoPaused(!playbackIntent.current);
      setVideoActive(true);
      setPlaybackStatus("loading");
      return true;
    },
    [setVideoPaused],
  );

  const releaseVideo = useCallback(
    (trackId: string, positionSeconds: number) => {
      if (playbackOwner.current !== "video") {
        return;
      }
      LOGGER.debug(`Video hands ${trackId} back to audio`);
      playbackOwner.current = "audio";
      videoController.current = undefined;
      setVideoActive(false);

      if (!shouldResumeAudioAfterVideo(trackId, selectedTrack.current?.id)) {
        // A track change released the surface; loading the new track starts it.
        return;
      }
      // A separately found video may run longer than the song.
      const position = clampPlaybackPosition(
        positionSeconds,
        selectedTrack.current?.durationSeconds,
      );
      if (position > 0) {
        TrackPlayer.seekTo(position);
      }
      const resume = !videoPausedRef.current;
      playbackIntent.current = resume;
      if (resume) {
        TrackPlayer.play();
      } else {
        setPlaybackStatus("paused");
      }
    },
    [],
  );

  const onVideoProgress = useCallback(
    (positionSeconds: number, durationSeconds?: number) => {
      if (playbackOwner.current !== "video") {
        return;
      }
      currentTime.value = positionSeconds;
      if (durationSeconds && durationSeconds > 0) {
        duration.value = durationSeconds;
      }
    },
    [currentTime, duration],
  );

  const onVideoStatus = useCallback((status: MusicPlaybackStatus) => {
    if (playbackOwner.current !== "video") {
      return;
    }
    if (status === "playing") {
      endedGeneration.current = undefined;
    }
    setPlaybackStatus(status);
  }, []);

  const onVideoEnd = useCallback(() => {
    if (playbackOwner.current !== "video") {
      return;
    }
    const generation = playbackGeneration.current;
    if (endedGeneration.current === generation) {
      return;
    }
    endedGeneration.current = generation;
    if (sleepTimer.consumeEnd()) {
      playbackIntent.current = false;
      setVideoPaused(true);
      setPlaybackStatus("paused");
      videoController.current?.seek(0);
      return;
    }
    setPlaybackStatus("ended");
    onEndReached().catch(LOGGER.warn);
  }, [onEndReached, setVideoPaused]);

  const onVideoUnavailable = useCallback((reason: unknown) => {
    LOGGER.warn("Music video unavailable, falling back to the song: ", reason);
    showMessage({
      type: "warning",
      message: translationRef.current("music.video.unavailable"),
    });
    // Unmounts the surface, whose release resumes the song.
    setVideoMode(false);
  }, []);

  const previous = useCallback(async () => {
    if (playlist) {
      const previousElement = getPreviousPlaylistItem(
        playlist.items,
        currentVideoData?.id,
      );
      if (previousElement) {
        LOGGER.debug(`Switching to previous item: ${previousElement.id}`);
        await selectResolvedTrack(() => videoExtractor(previousElement));
      }
    } else if (
      currentVideoData?.playlist &&
      currentVideoData.playlist.current_index > 0
    ) {
      const newIndex = currentVideoData.playlist.current_index - 1;
      LOGGER.debug(`Switching to newIndex: ${newIndex}`);
      const nextElement = currentVideoData.playlist.content[newIndex];
      if (nextElement.type === "video") {
        await selectResolvedTrack(() => videoExtractor(nextElement));
      }
    }
  }, [currentVideoData, playlist, selectResolvedTrack, videoExtractor]);

  const next = useCallback(() => {
    return onEndReached();
  }, [onEndReached]);

  // Lock screen, notification and headset buttons for next/previous run through
  // JS (see setCommands in MusicInit): the native side only holds the current
  // item, so only the playlist logic here knows which track follows.
  // The system has one set of next/previous commands: while a phone video is
  // open and music is not what is playing, they belong to the video. iOS
  // only: there the video has its own Now Playing card, while on Android the
  // only controls are the music notification, whose buttons stay with music.
  useEffect(() => {
    const videoCommands = () => {
      if (Platform.OS !== "ios") {
        return undefined;
      }
      const status = playbackStatusRef.current;
      const musicActive =
        status === "playing" || status === "loading" || status === "buffering";
      return musicActive ? undefined : getVideoRemoteCommands();
    };

    const nextSubscription = TrackPlayer.addEventListener(
      Event.RemoteNext,
      () => {
        const video = videoCommands();
        if (video) {
          LOGGER.debug("Remote control requested the next video");
          video.next();
          return;
        }
        LOGGER.debug("Remote control requested the next track");
        return next().catch(LOGGER.warn);
      },
    );

    const previousSubscription = TrackPlayer.addEventListener(
      Event.RemotePrevious,
      () => {
        const video = videoCommands();
        if (video) {
          LOGGER.debug("Remote control requested the previous video");
          video.previous();
          return;
        }
        LOGGER.debug("Remote control requested the previous track");
        return previous().catch(LOGGER.warn);
      },
    );

    return () => {
      nextSubscription.remove();
      previousSubscription.remove();
    };
  }, [next, previous]);

  const addAsNextItem = useCallback(
    (videoData: VideoData) => {
      if (!playlist) {
        return false;
      }
      const playlistItem: YTPlaylistPanelItem = {
        ...videoData,
        selected: false,
      };
      // The latest selection, even while its state update is still pending.
      const currentId = selectedTrack.current?.id ?? currentVideoData?.id;

      // Unshuffling restores the backup, which must keep the queued track.
      if (shuffleBackup.current) {
        shuffleBackup.current = insertAfterCurrent(
          shuffleBackup.current,
          playlistItem,
          currentId,
        );
      }
      setPlaylist(prevState =>
        prevState
          ? {
              ...prevState,
              items: insertAfterCurrent(
                prevState.items,
                playlistItem,
                currentId,
              ),
            }
          : prevState,
      );
      // A track taken from the automix suggestions now plays from the queue.
      setAutomixPlaylist(prevState =>
        prevState
          ? {
              ...prevState,
              items: prevState.items.filter(i => i.id !== playlistItem.id),
            }
          : prevState,
      );
      return true;
    },
    [currentVideoData?.id, playlist],
  );

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    // The shuffle backup keeps its order: a manual order of the shuffled
    // queue is given up when shuffle is turned off again.
    setPlaylist(prevState =>
      prevState
        ? {
            ...prevState,
            items: moveQueueEntry(prevState.items, fromIndex, toIndex),
          }
        : prevState,
    );
  }, []);

  const removeQueueItem = useCallback(
    (id: string) => {
      const currentId = selectedTrack.current?.id ?? currentVideoData?.id;
      if (shuffleBackup.current) {
        shuffleBackup.current = removeQueueEntry(
          shuffleBackup.current,
          id,
          currentId,
        );
      }
      setPlaylist(prevState =>
        prevState
          ? {
              ...prevState,
              items: removeQueueEntry(prevState.items, id, currentId),
            }
          : prevState,
      );
    },
    [currentVideoData?.id],
  );

  return (
    <MusicPlayerCtx.Provider
      value={{
        currentItem: currentVideoData,
        // Update current playing item
        setCurrentItem: setCurrentPlaylist,
        setPlaylistViaEndpoint,
        setPlaylistViaLocalDownload,
        duration,
        currentTime,
        bufferedTime,
        playlist,
        playing,
        playbackStatus,
        playbackError,
        // Actions
        play,
        retryPlayback,
        pause,
        previous,
        next,
        seek,
        // Playlist options
        shuffle,
        setShuffle,
        repeat,
        setRepeat,
        // Playlist fetch more
        fetchMorePlaylistData: fetchPlaylistDataWrapper,
        fetchMoreAutomixPlaylistData: fetchMoreUpNextAutomixPlaylist,
        // Automix
        automix,
        setAutomix,
        automixPlaylist,
        addAsNextItem,
        moveQueueItem,
        removeQueueItem,
        // Video mode
        videoMode,
        setVideoMode,
        videoBridge: {
          getAudioPosition,
          claim: claimVideo,
          release: releaseVideo,
          paused: videoPaused,
          onProgress: onVideoProgress,
          onStatus: onVideoStatus,
          onEnd: onVideoEnd,
          onUnavailable: onVideoUnavailable,
        },
      }}>
      <MusicPlayerProgressBridge
        activeTrack={activeTrack}
        bufferedTime={bufferedTime}
        playbackOwner={playbackOwner}
        currentTime={currentTime}
        duration={duration}
      />
      {children}
    </MusicPlayerCtx.Provider>
  );
}

export function useMusikPlayerContext() {
  return useContext(MusicPlayerCtx);
}
