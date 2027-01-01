/**
 * The sleep timer of the phone app. There is one for music and videos
 * together: it belongs to the person falling asleep, not to a player.
 */

export type SleepTimerState =
  | {type: "time"; minutes: number; endsAt: number}
  /** Stops once the current song or video has played to its end. */
  | {type: "end"};

export interface SleepTimerClock {
  now: () => number;
  setTimer: (callback: () => void, delayMs: number) => unknown;
  clearTimer: (timer: unknown) => void;
}

export const SLEEP_TIMER_MINUTES = [10, 15, 20, 30, 45, 60] as const;

/**
 * A timer noticed later than this ran out while the app was suspended, so
 * nothing was playing. Pausing now would stop something started afterwards.
 */
export const SLEEP_TIMER_LATE_MS = 60_000;

const systemClock: SleepTimerClock = {
  now: () => Date.now(),
  setTimer: (callback, delay) => setTimeout(callback, delay),
  clearTimer: timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

export class SleepTimer {
  private state?: SleepTimerState;
  private timer?: unknown;
  private readonly stateListeners = new Set<() => void>();
  private readonly firedListeners = new Set<() => void>();
  private readonly clock: SleepTimerClock;

  constructor(clock: SleepTimerClock = systemClock) {
    this.clock = clock;
  }

  /** Stable between changes, as `useSyncExternalStore` needs it. */
  getState = (): SleepTimerState | undefined => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  /** Called when playback has to stop; every player pauses itself. */
  onFired(listener: () => void): () => void {
    this.firedListeners.add(listener);
    return () => this.firedListeners.delete(listener);
  }

  startMinutes(minutes: number) {
    this.setState({
      type: "time",
      minutes,
      endsAt: this.clock.now() + minutes * 60_000,
    });
    this.timer = this.clock.setTimer(() => this.check(), minutes * 60_000);
  }

  startEndOfItem() {
    this.setState({type: "end"});
  }

  cancel() {
    if (this.state) {
      this.setState(undefined);
    }
  }

  /**
   * Fires a timer that has run out. Android stops JavaScript timers in the
   * background, so a playing video also calls this with its progress events,
   * which keep arriving there.
   */
  check() {
    if (this.state?.type !== "time") {
      return;
    }
    const late = this.clock.now() - this.state.endsAt;
    if (late < 0) {
      return;
    }
    if (late > SLEEP_TIMER_LATE_MS) {
      this.cancel();
      return;
    }
    this.fire();
  }

  /** The native music player ran its own copy of the timer down. */
  fire() {
    if (this.state?.type !== "time") {
      return;
    }
    this.setState(undefined);
    this.firedListeners.forEach(listener => listener());
  }

  /**
   * Called when a song or video has played to its end. True ends the timer:
   * the player stops there instead of going on to the next one.
   */
  consumeEnd(): boolean {
    if (this.state?.type !== "end") {
      return false;
    }
    this.setState(undefined);
    return true;
  }

  private setState(state: SleepTimerState | undefined) {
    if (this.timer !== undefined) {
      this.clock.clearTimer(this.timer);
      this.timer = undefined;
    }
    this.state = state;
    this.stateListeners.forEach(listener => listener());
  }
}

/** Minutes left, rounded up so a running timer never shows zero. */
export function getSleepTimerMinutesLeft(
  state: SleepTimerState | undefined,
  now: number,
): number | undefined {
  return state?.type === "time"
    ? Math.max(1, Math.ceil((state.endsAt - now) / 60_000))
    : undefined;
}

export const sleepTimer = new SleepTimer();
