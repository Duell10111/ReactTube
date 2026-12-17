/**
 * Runs video downloads from the persistent `download_job` queue
 * (docs/plans/VIDEO_DOWNLOADS_PLAN.md, phase 2).
 *
 * One video downloads at a time. Each file is fetched in 10 MB `Range` chunks
 * and appended to its target, so the file size is the resume point: a pause,
 * a crash or an app restart continues where the last chunk ended. Downloads
 * only run while the app is in the foreground (plan §8); the manager picks the
 * queue up again when the app becomes active.
 */
import {Directory, File, FileMode, Paths} from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import {AppState, DeviceEventEmitter} from "react-native";

import {
  deleteDownloadJob,
  findVideo,
  getDownloadJob,
  getDownloadJobs,
  insertDownloadJob,
  saveVideoDownload,
  updateDownloadJob,
} from "@/downloader/DownloadDatabaseOperations";
import {
  DownloadControl,
  DownloadHttpError,
  DownloadStoppedError,
  downloadFileInChunks,
} from "@/downloader/chunkedDownload";
import {chunkedProgress, hasMp4FileTypeBox} from "@/downloader/downloadModel";
import type {DownloadJob} from "@/downloader/schema";
import {
  availableDownloadQualities,
  chooseDownloadFormats,
  chooseDownloadSubtitles,
  estimateDownloadBytes,
  formatCodecs,
  jobStateAfterError,
  nextDownloadJob,
  renderOfflineMediaPlaylist,
  renderOfflineSubtitlePlaylist,
  restoredJobState,
  resumeOffset,
  type DownloadFormatLike,
  type DownloadQualityOption,
  type DownloadSelection,
  type OfflineManifest,
} from "@/downloader/videoDownloadModel";
import {getElementDataFromVideoInfo} from "@/extraction/YTElements";
import {
  getVideoDownloadEventUpdate,
  videoDir,
} from "@/hooks/downloader/useDownloadProcessor";
import Logger from "@/utils/Logger";
import {getPlaybackCapabilities} from "@/utils/PlaybackCapabilities";
import {
  resolveStreamingSource,
  type StreamingSource,
} from "@/utils/PlaybackSource";
import {
  getSubtitleTrackList,
  getSubtitleUrl,
  requiresPoToken,
} from "@/utils/Subtitles";
import {Innertube, Misc, Mp4SidxParser} from "@/utils/Youtube";
import {getLoudnessDb} from "@/utils/music/LoudnessNormalization";

const LOGGER = Logger.extend("VIDEO_DOWNLOAD");

/** Kept free on top of the download, so the device does not fill up. */
const FREE_SPACE_RESERVE_BYTES = 200 * 1024 * 1024;

/** A probed stream is reused for the download if it starts soon after. */
const PROBE_MAX_AGE_MS = 5 * 60 * 1000;

/** Progress is written to the database at most this often. */
const PROGRESS_WRITE_INTERVAL_MS = 2000;

export const VIDEO_FILE = "video.mp4";
export const AUDIO_FILE = "audio.m4a";
const VIDEO_PLAYLIST = "video.m3u8";
const AUDIO_PLAYLIST = "audio.m3u8";
const COVER_FILE = "cover.jpg";
/** The audio file name of a music download, replaced by a video download. */
const LEGACY_AUDIO_FILE = "audio.mp4";

/** A reason the user can act on; the message stays a diagnostic detail. */
export type VideoDownloadErrorCode =
  | "notDownloadable"
  | "notEnoughSpace"
  | "failed";

export class VideoDownloadError extends Error {
  constructor(
    readonly code: VideoDownloadErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "VideoDownloadError";
  }
}

export interface VideoDownloadDependencies {
  youtube?: Innertube;
  signedInYoutube?: Innertube;
  /** Languages to store subtitles in besides the original track. */
  subtitleLanguages: () => (string | undefined)[];
}

export interface VideoDownloadRequest {
  videoId: string;
  quality: number;
  title?: string;
  thumbnailUrl?: string;
}

export interface VideoDownloadProbe {
  qualities: DownloadQualityOption[];
  /** Free space on the device, for the sheet. */
  availableBytes: number;
}

function videoDirectory(videoId: string) {
  return new Directory(videoDir, videoId);
}

function relative(videoId: string, file: string) {
  return `${videoId}/${file}`;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function readBytes(file: File, offset: number, length: number) {
  const handle = file.open(FileMode.ReadOnly);
  try {
    handle.offset = offset;
    return handle.readBytesSync(length);
  } finally {
    handle.close();
  }
}

/** Segment byte ranges of a downloaded file, read from its own `sidx` box. */
function readSegments(file: File, format: DownloadFormatLike) {
  const index = format.index_range;
  if (!index) throw new Error(`itag ${format.itag} has no index range`);
  const sidx = Mp4SidxParser.parseSidx(
    readBytes(file, index.start, index.end - index.start + 1),
  );
  return Mp4SidxParser.toByteRanges(sidx, index.end);
}

function isUsableMp4(file: File) {
  return (
    file.exists && file.size >= 12 && hasMp4FileTypeBox(readBytes(file, 0, 12))
  );
}

export class VideoDownloadManager {
  private deps: VideoDownloadDependencies;
  private running: {videoId: string; control: DownloadControl} | undefined;
  private probes = new Map<
    string,
    {streaming: StreamingSource; at: number; av1: boolean}
  >();
  private started = false;
  private kickPending = false;
  private appStateSubscription: {remove: () => void} | undefined;

  constructor(deps: VideoDownloadDependencies) {
    this.deps = deps;
  }

  setDependencies(deps: VideoDownloadDependencies) {
    const becameReady = !this.deps.youtube && !!deps.youtube;
    this.deps = deps;
    if (becameReady) this.kick();
  }

  /** Restores the queue after an app start and resumes it when active. */
  async start() {
    if (this.started) return;
    this.started = true;
    for (const job of await getDownloadJobs()) {
      const state = restoredJobState(job.state);
      if (state !== job.state) {
        await updateDownloadJob(job.videoId, {state});
      }
    }
    this.appStateSubscription = AppState.addEventListener("change", state => {
      if (state === "active") this.kick();
    });
    this.kick();
  }

  stop() {
    this.appStateSubscription?.remove();
    this.appStateSubscription = undefined;
    this.running?.control.stop();
    this.started = false;
  }

  /** Resolves the video once to offer its qualities in the sheet. */
  async probe(videoId: string): Promise<VideoDownloadProbe> {
    const {streaming} = await this.resolve(videoId, true);
    const {av1} = await this.av1Support();
    return {
      qualities: availableDownloadQualities(
        streaming.info.streaming_data?.adaptive_formats ?? [],
        {av1},
      ),
      availableBytes: Paths.availableDiskSpace,
    };
  }

  async enqueue(request: VideoDownloadRequest) {
    const existing = await getDownloadJob(request.videoId);
    if (existing && existing.state !== "failed") return;
    await insertDownloadJob({
      videoId: request.videoId,
      kind: "video",
      qualityHeight: request.quality,
      state: "queued",
      title: request.title ?? null,
      thumbnailUrl: request.thumbnailUrl ?? null,
      bytesDone: existing?.bytesDone ?? 0,
      bytesTotal: existing?.bytesTotal ?? 0,
      error: null,
      attempts: 0,
      createdAt: existing?.createdAt ?? Date.now(),
    });
    this.emit(request.videoId, 0);
    this.kick();
  }

  async pause(videoId: string) {
    await updateDownloadJob(videoId, {state: "paused"});
    if (this.running?.videoId === videoId) this.running.control.stop();
  }

  async resume(videoId: string) {
    await updateDownloadJob(videoId, {
      state: "queued",
      error: null,
      attempts: 0,
    });
    this.kick();
  }

  /** Stops the job and removes everything it downloaded so far. */
  async cancel(videoId: string) {
    await deleteDownloadJob(videoId);
    if (this.running?.videoId === videoId) {
      this.running.control.stop();
    } else {
      this.removePartialFiles(videoId);
    }
    this.emit(videoId, -1);
  }

  isRunning(videoId: string) {
    return this.running?.videoId === videoId;
  }

  /** Starts the next queued job unless one is running. */
  kick() {
    if (!this.started || this.running || this.kickPending) return;
    if (!this.deps.youtube) return;
    // Only a backgrounded app waits; `unknown` at launch must not block.
    if (AppState.currentState === "background") return;
    this.kickPending = true;
    getDownloadJobs()
      .then(jobs => {
        this.kickPending = false;
        if (this.running) return;
        const job = nextDownloadJob(jobs);
        if (job) this.run(job);
      })
      .catch(error => {
        this.kickPending = false;
        LOGGER.warn("Could not read the download queue: ", error);
      });
  }

  private emit(videoId: string, progress: number) {
    DeviceEventEmitter.emit(getVideoDownloadEventUpdate(videoId), progress);
  }

  private async av1Support() {
    const capabilities = await getPlaybackCapabilities();
    // Software AV1 does not keep up with 1440p/2160p on phones; only a
    // hardware decoder counts (see PlaybackCapabilities).
    return {av1: capabilities.av1};
  }

  private async resolve(videoId: string, fresh = false) {
    const cached = this.probes.get(videoId);
    if (!fresh && cached && Date.now() - cached.at < PROBE_MAX_AGE_MS) {
      return cached;
    }
    const youtube = this.deps.youtube;
    if (!youtube) throw new Error("YouTube is not ready yet.");
    // The same path as the generated manifest: anonymous `VISIONOS` with
    // uncapped byte ranges, the signed-in session only for videos that need
    // it (members-only, private, age-restricted).
    const streaming = await resolveStreamingSource(youtube, videoId, {
      mode: "generated",
      signedInYoutube: this.deps.signedInYoutube,
    });
    if (!streaming?.canGenerateHls) {
      throw new VideoDownloadError(
        "notDownloadable",
        "No client delivers complete files for this video.",
      );
    }
    const {av1} = await this.av1Support();
    const entry = {streaming, at: Date.now(), av1};
    this.probes.set(videoId, entry);
    return entry;
  }

  private async run(job: DownloadJob) {
    const control = new DownloadControl();
    this.running = {videoId: job.videoId, control};
    // Paused or cancelled between choosing the job and starting it.
    const current = await getDownloadJob(job.videoId);
    if (current?.state !== "queued") {
      this.running = undefined;
      this.kick();
      return;
    }
    await updateDownloadJob(job.videoId, {state: "running", error: null});
    try {
      await this.download(job, control);
      await deleteDownloadJob(job.videoId);
      this.probes.delete(job.videoId);
      this.emit(job.videoId, 1);
      LOGGER.info(`Video download completed for ${job.videoId}`);
    } catch (error) {
      if (error instanceof DownloadStoppedError || control.isStopped) {
        const remaining = await getDownloadJob(job.videoId);
        if (!remaining) {
          // Cancelled: the job row is gone, so are its files.
          this.removePartialFiles(job.videoId);
        }
        LOGGER.info(`Video download stopped for ${job.videoId}`);
      } else {
        LOGGER.warn(`Video download failed for ${job.videoId}: `, error);
        const terminal =
          error instanceof VideoDownloadError && error.code !== "failed";
        const next = terminal
          ? {state: "failed" as const, attempts: job.attempts + 1}
          : jobStateAfterError(job.attempts);
        await updateDownloadJob(job.videoId, {
          ...next,
          error:
            error instanceof VideoDownloadError
              ? `${error.code}: ${error.message}`
              : errorMessage(error),
        }).catch(() => {});
        this.emit(job.videoId, -1);
      }
    } finally {
      this.running = undefined;
      this.kick();
    }
  }

  private async download(job: DownloadJob, control: DownloadControl) {
    let {streaming, av1} = await this.resolve(job.videoId);
    const formats = () => [
      ...(streaming.info.streaming_data?.formats ?? []),
      ...(streaming.info.streaming_data?.adaptive_formats ?? []),
    ];
    const selection = chooseDownloadFormats(formats(), job.qualityHeight, {
      av1,
    });
    if (!selection) {
      throw new VideoDownloadError(
        "notDownloadable",
        "The video has no downloadable MP4 formats.",
      );
    }

    const directory = videoDirectory(job.videoId);
    directory.create({intermediates: true, idempotent: true});
    const totalBytes = estimateDownloadBytes(selection);
    const videoTarget = new File(directory, VIDEO_FILE);
    const audioTarget = new File(directory, AUDIO_FILE);
    const existing =
      (videoTarget.exists ? videoTarget.size : 0) +
      (audioTarget.exists ? audioTarget.size : 0);
    if (
      Paths.availableDiskSpace <
      totalBytes - existing + FREE_SPACE_RESERVE_BYTES
    ) {
      throw new VideoDownloadError(
        "notEnoughSpace",
        `Needs ${totalBytes - existing} bytes, ${Paths.availableDiskSpace} free.`,
      );
    }
    await updateDownloadJob(job.videoId, {bytesTotal: totalBytes});

    const details = getElementDataFromVideoInfo(streaming.info);
    if (!job.title) {
      await updateDownloadJob(job.videoId, {
        title: details.title,
        thumbnailUrl: details.thumbnailImage?.url ?? null,
      });
    }

    // Progress over both files, written to the queue now and then.
    const files: {target: File; format: DownloadFormatLike}[] =
      selection.kind === "hls"
        ? [
            {target: videoTarget, format: selection.video},
            {target: audioTarget, format: selection.audio},
          ]
        : [{target: videoTarget, format: selection.video}];
    const doneBefore: number[] = [];
    let lastWrite = 0;
    const report = (index: number, bytesInFile: number) => {
      const done =
        doneBefore.slice(0, index).reduce((sum, value) => sum + value, 0) +
        bytesInFile;
      this.emit(job.videoId, chunkedProgress(done, 0, totalBytes));
      if (Date.now() - lastWrite > PROGRESS_WRITE_INTERVAL_MS) {
        lastWrite = Date.now();
        updateDownloadJob(job.videoId, {bytesDone: done}).catch(() => {});
      }
    };

    for (const [index, file] of files.entries()) {
      const size = file.format.content_length ?? 0;
      let refreshed = false;
      for (;;) {
        // The format of the current stream, which changes after a refresh.
        const format =
          formats().find(candidate => candidate.itag === file.format.itag) ??
          file.format;
        const player = (
          streaming.authenticated
            ? this.deps.signedInYoutube
            : this.deps.youtube
        )?.session.player;
        const url = await (format as Misc.Format).decipher(player);
        if (!url) throw new Error(`No URL for itag ${format.itag}.`);
        try {
          const offset = resumeOffset(
            file.target.exists ? file.target.size : 0,
            size,
          );
          if (offset < size) {
            LOGGER.info(
              `Downloading ${job.videoId} itag ${format.itag} from ${offset} of ${size} bytes`,
            );
            await downloadFileInChunks({
              url,
              target: file.target,
              totalBytes: size,
              startOffset: offset,
              control,
              onProgress: bytes => report(index, bytes),
            });
          }
          break;
        } catch (error) {
          // Stream URLs expire after a few hours; a fresh one continues at
          // the same byte offset instead of starting over.
          if (
            error instanceof DownloadHttpError &&
            error.status === 403 &&
            !refreshed
          ) {
            refreshed = true;
            LOGGER.info(`Stream URL rejected for ${job.videoId}, refreshing`);
            ({streaming, av1} = await this.resolve(job.videoId, true));
            continue;
          }
          throw error;
        }
      }
      if (file.target.size !== size || !isUsableMp4(file.target)) {
        // The partial file cannot be trusted; the retry starts over.
        file.target.delete();
        throw new Error(`The downloaded itag ${file.format.itag} is invalid.`);
      }
      doneBefore[index] = size;
    }

    const manifest = this.writePlaylists(
      directory,
      selection,
      streaming.info.basic_info.duration ?? details.durationSeconds ?? 0,
    );
    manifest.subtitles = await this.downloadSubtitles(
      directory,
      streaming,
      streaming.info.basic_info.duration ?? 0,
    );
    const coverUrl = await this.downloadCover(
      directory,
      job.videoId,
      details.thumbnailImage?.url,
    );

    const legacyAudio = new File(directory, LEGACY_AUDIO_FILE);
    if (legacyAudio.exists) legacyAudio.delete();

    const durationSeconds =
      details.durationSeconds ?? streaming.info.basic_info.duration;
    await saveVideoDownload({
      id: job.videoId,
      kind: "video",
      name: details.title,
      author: details.author?.name ?? null,
      channelId: details.channel_id ?? details.author?.id ?? null,
      description: details.description ?? null,
      // Rows with a file store milliseconds (see `getStoredDurationSeconds`).
      duration: durationSeconds ? Math.round(durationSeconds * 1000) : null,
      coverUrl: coverUrl ?? details.thumbnailImage?.url ?? null,
      fileUrl: relative(
        job.videoId,
        selection.kind === "hls" ? AUDIO_FILE : VIDEO_FILE,
      ),
      loudnessDb:
        getLoudnessDb(
          streaming.info,
          selection.kind === "hls"
            ? (selection.audio as Misc.Format)
            : (selection.video as Misc.Format),
        ) ?? null,
      qualityHeight: selection.tier,
      sizeBytes: directorySize(directory),
      downloadedAt: Date.now(),
      manifestJson: JSON.stringify(manifest),
      chaptersJson: details.chapters?.length
        ? JSON.stringify(
            details.chapters.map(chapter => ({
              title: chapter.title,
              startDuration: chapter.startDuration,
              endDuration: chapter.endDuration,
            })),
          )
        : null,
    });
  }

  private writePlaylists(
    directory: Directory,
    selection: DownloadSelection,
    _durationSeconds: number,
  ): OfflineManifest {
    const track = (format: DownloadFormatLike, file: string) => ({
      file,
      itag: format.itag,
      codecs: formatCodecs(format.mime_type),
      bitrate: format.bitrate,
      bytes: format.content_length ?? 0,
    });
    if (selection.kind === "progressive") {
      return {
        version: 1,
        kind: "progressive",
        tier: selection.tier,
        video: {
          ...track(selection.video, VIDEO_FILE),
          width: selection.video.width,
          height: selection.video.height,
          fps: selection.video.fps,
        },
        subtitles: [],
      };
    }

    const write = (name: string, content: string) => {
      const file = new File(directory, name);
      file.create({overwrite: true, intermediates: true});
      file.write(content);
    };
    for (const [format, media, playlist] of [
      [selection.video, VIDEO_FILE, VIDEO_PLAYLIST],
      [selection.audio, AUDIO_FILE, AUDIO_PLAYLIST],
    ] as const) {
      const init = format.init_range;
      if (!init) throw new Error(`itag ${format.itag} has no init range`);
      write(
        playlist,
        renderOfflineMediaPlaylist(
          media,
          init,
          readSegments(new File(directory, media), format),
        ),
      );
    }

    return {
      version: 1,
      kind: "hls",
      tier: selection.tier,
      video: {
        ...track(selection.video, VIDEO_FILE),
        playlist: VIDEO_PLAYLIST,
        width: selection.video.width,
        height: selection.video.height,
        fps: selection.video.fps,
      },
      audio: {
        ...track(selection.audio, AUDIO_FILE),
        playlist: AUDIO_PLAYLIST,
        language: selection.audio.language ?? undefined,
        name: selection.audio.audio_track?.display_name,
      },
      subtitles: [],
    };
  }

  /**
   * Stores the original subtitle track and the UI language as WebVTT. Never
   * auto-translations: `tlang` requests are answered with HTTP 429 and get the
   * whole timedtext endpoint blocked for the IP (see `Subtitles.ts`).
   */
  private async downloadSubtitles(
    directory: Directory,
    streaming: StreamingSource,
    durationSeconds: number,
  ): Promise<OfflineManifest["subtitles"]> {
    const list = getSubtitleTrackList(streaming.info.captions);
    if (!list || durationSeconds <= 0) return [];
    const tracks = chooseDownloadSubtitles(
      list.tracks.filter(track => !requiresPoToken(track)),
      this.deps.subtitleLanguages(),
    );
    const stored: OfflineManifest["subtitles"] = [];
    for (const [index, track] of tracks.entries()) {
      try {
        const response = await fetch(getSubtitleUrl(track, "vtt"));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await response.text();
        if (!text.startsWith("WEBVTT")) throw new Error("Not WebVTT");
        const name = `subtitles/${index}-${track.languageCode.replace(/[^a-zA-Z0-9-]/g, "_")}`;
        const vtt = new File(directory, `${name}.vtt`);
        vtt.create({overwrite: true, intermediates: true});
        vtt.write(text);
        const playlist = new File(directory, `${name}.m3u8`);
        playlist.create({overwrite: true, intermediates: true});
        playlist.write(
          renderOfflineSubtitlePlaylist(`${name}.vtt`, durationSeconds),
        );
        stored.push({
          file: `${name}.vtt`,
          playlist: `${name}.m3u8`,
          languageCode: track.languageCode,
          name: track.name,
          autoGenerated: track.autoGenerated,
        });
      } catch (error) {
        // A missing subtitle track does not fail the download.
        LOGGER.warn(`Subtitle ${track.languageCode} not stored: `, error);
      }
    }
    return stored;
  }

  private async downloadCover(
    directory: Directory,
    videoId: string,
    url: string | undefined,
  ) {
    if (!url) return undefined;
    try {
      const target = new File(directory, COVER_FILE);
      const result = await FileSystem.createDownloadResumable(
        url,
        target.uri,
      ).downloadAsync();
      if (!result || result.status < 200 || result.status >= 300) {
        throw new Error(`HTTP ${result?.status}`);
      }
      return relative(videoId, COVER_FILE);
    } catch (error) {
      LOGGER.warn(`Cover not stored for ${videoId}: `, error);
      return undefined;
    }
  }

  /**
   * Removes the files of an unfinished video download. A music download of
   * the same video lives in the same directory and stays.
   */
  private removePartialFiles(videoId: string) {
    findVideo(videoId)
      .then(row => {
        const directory = videoDirectory(videoId);
        if (!directory.exists) return;
        if (row?.kind === "video" && row.fileUrl) return;
        if (!row?.fileUrl) {
          directory.delete();
          return;
        }
        for (const name of [
          VIDEO_FILE,
          `${VIDEO_FILE}.part`,
          AUDIO_FILE,
          `${AUDIO_FILE}.part`,
          VIDEO_PLAYLIST,
          AUDIO_PLAYLIST,
        ]) {
          const file = new File(directory, name);
          if (file.exists) file.delete();
        }
        const subtitles = new Directory(directory, "subtitles");
        if (subtitles.exists) subtitles.delete();
      })
      .catch(error =>
        LOGGER.warn(`Could not remove partial files of ${videoId}: `, error),
      );
  }
}

function directorySize(directory: Directory): number {
  let total = 0;
  for (const entry of directory.list()) {
    total += entry instanceof Directory ? directorySize(entry) : entry.size;
  }
  return total;
}
