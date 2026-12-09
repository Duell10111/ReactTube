/**
 * Connectivity helpers that do not depend on React Native, so the decisions
 * behind the app's offline handling can be tested in Node.
 */

/** The subset of `expo-network`'s `NetworkState` the app looks at. */
export interface ConnectivitySnapshot {
  isConnected?: boolean;
  isInternetReachable?: boolean;
}

/**
 * Whether the device is known to be offline. An unknown state counts as
 * online: the native module reports nothing until its first update, and
 * treating that as offline would block every request at launch.
 */
export function isOffline(state: ConnectivitySnapshot | undefined): boolean {
  return state?.isConnected === false || state?.isInternetReachable === false;
}

/** How long an InnerTube API request may take before it is given up. */
export const API_REQUEST_TIMEOUT_MS = 20_000;

/** Raised when a request outlived its time budget. */
export class RequestTimeoutError extends Error {
  constructor(url: string, timeoutMs: number) {
    super(`Request timed out after ${timeoutMs} ms: ${url}`);
    this.name = "RequestTimeoutError";
  }
}

const NETWORK_ERROR_PATTERNS = [
  // React Native's fetch on both platforms.
  /network request failed/i,
  /network request timed out/i,
  // NSURLError descriptions surfaced by iOS players and fetch.
  /internet connection appears to be offline/i,
  /network connection was lost/i,
  /could not connect to the server/i,
  /request timed out/i,
  // Android / OkHttp / ExoPlayer.
  /unable to resolve host/i,
  /unknownhostexception/i,
  /sockettimeoutexception/i,
  /failed to connect to/i,
  /connection (reset|refused|abort)/i,
  // youtubei.js wraps fetch failures as "fetch failed: <platform message>",
  // and the platform message is localized to the device language.
  /fetch failed/i,
  // Browsers and Node, for completeness.
  /failed to fetch/i,
  /econnreset|enotfound|etimedout|eai_again/i,
];

/**
 * Whether a thrown value looks like a connectivity failure rather than an
 * answer from YouTube. Follows `cause` chains, because youtubei.js wraps the
 * fetch error in its own error types.
 */
export function isNetworkError(error: unknown, depth = 0): boolean {
  if (!error || depth > 4) {
    return false;
  }
  if (error instanceof RequestTimeoutError) {
    return true;
  }
  if (typeof error === "string") {
    return NETWORK_ERROR_PATTERNS.some(pattern => pattern.test(error));
  }
  if (typeof error === "object") {
    const {name, message, cause} = error as {
      name?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (name === "RequestTimeoutError") {
      return true;
    }
    if (
      typeof message === "string" &&
      NETWORK_ERROR_PATTERNS.some(pattern => pattern.test(message))
    ) {
      return true;
    }
    return isNetworkError(cause, depth + 1);
  }
  return false;
}

/**
 * Delay before the next attempt of a failed background operation: grows from
 * 2 s and stays at 30 s, so a long outage does not keep the radio busy.
 */
export function retryDelayMs(attempt: number): number {
  const base = 2_000 * 2 ** Math.max(0, attempt);
  return Math.min(base, 30_000);
}

/**
 * Rejects with a `RequestTimeoutError` when `promise` takes longer than
 * `timeoutMs`. The underlying work is not cancelled; use it only where the
 * result may be dropped.
 */
export function withDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new RequestTimeoutError(label, timeoutMs)),
      timeoutMs,
    );
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

const successListeners = new Set<() => void>();

/**
 * Called whenever a request through `withRequestTimeout` got an answer — any
 * HTTP status proves that the network works. The app uses it to leave an
 * offline state the platform failed to clear.
 */
export function onRequestSucceeded(listener: () => void) {
  successListeners.add(listener);
  return () => {
    successListeners.delete(listener);
  };
}

function notifyRequestSucceeded() {
  successListeners.forEach(listener => listener());
}

type FetchLike = (input: any, init?: any) => Promise<any>;

function requestUrl(input: unknown): string {
  if (typeof input === "string") {
    return input;
  }
  if (input && typeof input === "object") {
    const {href, url} = input as {href?: unknown; url?: unknown};
    if (typeof url === "string") return url;
    if (typeof href === "string") return href;
  }
  return String(input);
}

/**
 * Only InnerTube API calls get the budget: they are small JSON exchanges, and
 * a hanging one leaves a screen in its loading state. Player scripts and
 * media from googlevideo can legitimately take longer on a slow link, and
 * React Native's fetch only resolves after the whole body has arrived.
 */
export function shouldTimeoutRequest(url: string): boolean {
  return url.includes("/youtubei/v1/") && !url.includes("googlevideo.com");
}

interface TimeoutOptions {
  timeoutMs?: number;
  shouldTimeout?: (url: string) => boolean;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

/**
 * Wraps `fetch` so that matching requests fail with a `RequestTimeoutError`
 * after `timeoutMs` instead of hanging on a dead mobile connection. A signal
 * the caller passes keeps working.
 */
export function withRequestTimeout<F extends FetchLike>(
  fetchImpl: F,
  {
    timeoutMs = API_REQUEST_TIMEOUT_MS,
    shouldTimeout = shouldTimeoutRequest,
    setTimer = (callback, ms) => setTimeout(callback, ms),
    clearTimer = timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
  }: TimeoutOptions = {},
): F {
  const wrapped = (input: unknown, init?: {signal?: AbortSignal}) => {
    const url = requestUrl(input);
    if (!shouldTimeout(url) || typeof AbortController === "undefined") {
      return fetchImpl(input, init).then(response => {
        notifyRequestSucceeded();
        return response;
      });
    }

    const controller = new AbortController();
    const callerSignal: AbortSignal | undefined =
      init?.signal ??
      (input && typeof input === "object"
        ? (input as {signal?: AbortSignal}).signal
        : undefined);

    if (callerSignal?.aborted) {
      return fetchImpl(input, init);
    }

    let timedOut = false;
    const onCallerAbort = () => controller.abort();
    callerSignal?.addEventListener?.("abort", onCallerAbort);
    const timer = setTimer(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const cleanup = () => {
      clearTimer(timer);
      callerSignal?.removeEventListener?.("abort", onCallerAbort);
    };

    return fetchImpl(input, {...init, signal: controller.signal}).then(
      response => {
        cleanup();
        notifyRequestSucceeded();
        return response;
      },
      error => {
        cleanup();
        throw timedOut ? new RequestTimeoutError(url, timeoutMs) : error;
      },
    );
  };
  return wrapped as F;
}
