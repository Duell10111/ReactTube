/**
 * Holds the one action that resumes music playback after a connection
 * problem — reloading the current source or selecting the track that could
 * not be loaded — and runs it once the network is usable again.
 *
 * While the device is offline nothing runs; the action waits for the
 * reconnect. While it looks online (a flaky connection, a captive portal),
 * the action is retried with a growing delay up to `maxAttempts` times, so a
 * dead connection does not keep the radio busy forever.
 */

export interface RecoveryClock {
  setTimer: (callback: () => void, delayMs: number) => unknown;
  clearTimer: (timer: unknown) => void;
}

interface NetworkRecoveryOptions {
  /** Delay before attempt `attempt` (0-based). */
  delayMs: (attempt: number) => number;
  maxAttempts?: number;
  clock?: RecoveryClock;
}

export class NetworkRecovery {
  private pending?: () => void;
  private timer?: unknown;
  private attempts = 0;
  private networkDown = false;
  private readonly clock: RecoveryClock;
  private readonly maxAttempts: number;
  private readonly delayMs: (attempt: number) => number;

  constructor({delayMs, maxAttempts = 6, clock}: NetworkRecoveryOptions) {
    this.delayMs = delayMs;
    this.maxAttempts = maxAttempts;
    this.clock = clock ?? {
      setTimer: (callback, delay) => setTimeout(callback, delay),
      clearTimer: timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
    };
  }

  /** Whether an action is waiting to run. */
  get waiting() {
    return this.pending !== undefined;
  }

  /** Registers the action that resumes playback, replacing an earlier one. */
  schedule(run: () => void) {
    this.pending = run;
    this.arm();
  }

  /** Drops the waiting action, for example when the user picks another track. */
  cancel() {
    this.pending = undefined;
    this.clear();
  }

  /** The resumed playback worked; later failures start a fresh budget. */
  succeeded() {
    this.attempts = 0;
  }

  setNetworkDown(down: boolean) {
    const wasDown = this.networkDown;
    this.networkDown = down;
    if (down) {
      this.clear();
      return;
    }
    if (wasDown) {
      // A reconnect is a new situation, not one more failure of the old one.
      this.attempts = 0;
    }
    this.arm();
  }

  /**
   * Runs the waiting action at once — the user asked for it.
   *
   * @returns whether there was an action to run.
   */
  runNow(): boolean {
    const run = this.pending;
    if (!run) {
      return false;
    }
    this.pending = undefined;
    this.attempts = 0;
    this.clear();
    run();
    return true;
  }

  private clear() {
    if (this.timer !== undefined) {
      this.clock.clearTimer(this.timer);
      this.timer = undefined;
    }
  }

  private arm() {
    this.clear();
    if (!this.pending || this.networkDown) {
      return;
    }
    if (this.attempts >= this.maxAttempts) {
      // Out of budget while online: the action stays available for an
      // explicit retry or the next reconnect.
      return;
    }
    const delay = this.delayMs(this.attempts);
    this.attempts += 1;
    this.timer = this.clock.setTimer(() => {
      this.timer = undefined;
      const run = this.pending;
      this.pending = undefined;
      run?.();
    }, delay);
  }
}
