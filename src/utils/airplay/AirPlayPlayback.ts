/**
 * Decisions for AirPlay video — see `docs/plans/AIRPLAY_SUPPORT_PLAN.md`.
 *
 * With AirPlay video, AVPlayer does not stream the picture itself: it hands
 * the URL to the Apple TV, which then fetches the stream on its own. That only
 * works for sources the Apple TV can reach. The generated manifest (a `data:`
 * master with `file://` playlists) and the SABR stream (served from
 * `127.0.0.1` on the phone) cannot be handed off, so while AirPlay is in use
 * the player prefers YouTube's HLS manifest and the progressive URL.
 *
 * When no source can be handed off, or the Apple TV does not start playing,
 * the player stays local and suggests screen mirroring instead (stage 2).
 *
 * Kept free of React Native imports so it runs under `node --test`.
 */

import type {
  AutomaticPlaybackType,
  PlaybackClock,
} from "../AutomaticPlayback.ts";
import type {PlaybackSourceKind} from "../PlaybackLadder.ts";

/**
 * How long the Apple TV may take to show progress after the handoff. Shorter
 * than the playback watchdog's budget, so a failed handoff falls back to local
 * playback before the watchdog gives up on the source itself.
 */
export const AIRPLAY_HANDOFF_TIMEOUT_MS = 12_000;

/**
 * How long a source that cannot be handed off may stay current while AirPlay
 * is requested. Covers the switch to a compatible source, which happens one
 * render (manual ladder) or one resolution (automatic playback) later.
 */
export const AIRPLAY_SOURCE_SWITCH_GRACE_MS = 3_000;

interface SourceLike {
  kind: PlaybackSourceKind;
  uri: string;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function hostOf(uri: string): string | undefined {
  const match = /^https?:\/\/([^/?#]+)/i.exec(uri);
  if (!match) return undefined;
  // Drop credentials and the port, but keep a bracketed IPv6 address whole.
  const authority = match[1].split("@").pop() ?? "";
  return authority.startsWith("[")
    ? authority.slice(0, authority.indexOf("]") + 1)
    : authority.split(":")[0];
}

/** Whether the Apple TV could load this source itself. */
export function canHandOffToAirPlay(source: SourceLike | undefined): boolean {
  if (!source) return false;
  if (source.kind !== "youtube-hls" && source.kind !== "progressive") {
    return false;
  }
  // AVPlayer streams local files to the receiver itself.
  if (/^file:\/\//i.test(source.uri)) return true;
  const host = hostOf(source.uri);
  return host !== undefined && !LOOPBACK_HOSTS.has(host.toLowerCase());
}

/**
 * The ladder with the sources the Apple TV can load moved to the front. The
 * relative order inside both groups stays, so the user's preference still
 * decides between YouTube HLS and the progressive URL.
 */
export function preferAirPlaySteps<T extends SourceLike>(steps: T[]): T[] {
  return [
    ...steps.filter(step => canHandOffToAirPlay(step)),
    ...steps.filter(step => !canHandOffToAirPlay(step)),
  ];
}

const AIRPLAY_AUTOMATIC_TYPES: AutomaticPlaybackType[] = ["hls", "http"];

/** The automatic playback order with the handoff-capable types first. */
export function airPlayPlaybackOrder(
  order: AutomaticPlaybackType[],
): AutomaticPlaybackType[] {
  return [
    ...AIRPLAY_AUTOMATIC_TYPES.filter(type => order.includes(type)),
    ...order.filter(type => !AIRPLAY_AUTOMATIC_TYPES.includes(type)),
  ];
}

export interface ExternalPlaybackInput {
  /**
   * The player reported external playback for this AirPlay session; stays set
   * after the player was told to stay local.
   */
  requested: boolean;
  /** The current source cannot be handed off, past the grace period. */
  incompatibleSource: boolean;
  /** The Apple TV did not start playing the current video. */
  handoffFailed: boolean;
}

export interface ExternalPlaybackDecision {
  /** Passed to the player as `allowsExternalPlayback`. */
  allowExternalPlayback: boolean;
  /** AirPlay video does not work here; screen mirroring is the way. */
  suggestMirroring: boolean;
}

export function decideExternalPlayback({
  requested,
  incompatibleSource,
  handoffFailed,
}: ExternalPlaybackInput): ExternalPlaybackDecision {
  const fallBack = requested && (incompatibleSource || handoffFailed);
  return {allowExternalPlayback: !fallBack, suggestMirroring: fallBack};
}

interface HandoffMonitorOptions {
  onFailure: () => void;
  timeoutMs?: number;
  clock?: PlaybackClock;
}

/**
 * Notices a handoff the Apple TV never plays: external playback is active and
 * not paused, yet the position does not move. Once the position has moved,
 * the handoff counts as working, and later stalls are left to the playback
 * watchdog.
 */
export class AirPlayHandoffMonitor {
  private timer?: ReturnType<typeof setTimeout>;
  private external = false;
  private paused = false;
  private confirmed = false;
  private failed = false;
  private lastSeconds?: number;
  private readonly clock: PlaybackClock;
  private readonly options: HandoffMonitorOptions;

  constructor(options: HandoffMonitorOptions) {
    this.options = options;
    this.clock = options.clock ?? {
      now: Date.now,
      setTimer: (callback, delay) => setTimeout(callback, delay),
      clearTimer: timer => clearTimeout(timer),
    };
  }

  private clear() {
    if (this.timer !== undefined) this.clock.clearTimer(this.timer);
    this.timer = undefined;
  }

  private rearm() {
    this.clear();
    if (!this.external || this.paused || this.confirmed || this.failed) return;
    this.timer = this.clock.setTimer(
      () => this.fail(),
      this.options.timeoutMs ?? AIRPLAY_HANDOFF_TIMEOUT_MS,
    );
  }

  private fail() {
    this.clear();
    if (this.failed || this.confirmed) return;
    this.failed = true;
    this.options.onFailure();
  }

  /** The player switched external playback on or off. */
  setExternal(external: boolean) {
    if (external === this.external) return;
    this.external = external;
    this.lastSeconds = undefined;
    this.rearm();
  }

  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    this.rearm();
  }

  progress(seconds: number) {
    if (!this.external || !Number.isFinite(seconds)) return;
    if (this.lastSeconds !== undefined && seconds > this.lastSeconds) {
      this.confirmed = true;
      this.clear();
      return;
    }
    this.lastSeconds = seconds;
  }

  /** A player error while external playback is active. */
  error() {
    if (this.external) this.fail();
  }

  /** A new source or video: the next handoff is judged on its own. */
  reset() {
    this.confirmed = false;
    this.failed = false;
    this.lastSeconds = undefined;
    this.rearm();
  }

  dispose() {
    this.clear();
  }
}
