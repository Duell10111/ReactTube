/**
 * Host fallback for googlevideo media URLs.
 *
 * YouTube assigns every stream to one edge node (`rr1---sn-xxxx`). When that
 * node is unreachable from the user's network, every request to it hangs until
 * the OS gives up, even though the signed URL is fine. Measured on 2026-12-21:
 * `sn-2oh0j5-5c` timed out over IPv4 and IPv6, while the same URLs loaded at
 * 6–9 MB/s on the fallback node.
 *
 * The URL names that fallback itself: `mn` lists the primary and the fallback
 * network, and `fvip` gives the host number on it. The YouTube app (and
 * SmartTube's `GoogleVideoHosts.toFallbackUrl`) then asks
 * `r{fvip}---{mn[1]}.googlevideo.com` with `fallback_count=1`. The signature
 * does not cover the host, so the URL stays valid there, for byte ranges as
 * well as for SABR POSTs.
 *
 * Free of React Native imports so it can be tested in Node.
 */

const GOOGLEVIDEO_SUFFIX = ".googlevideo.com";
const MEDIA_HOST_PATTERN = /^r{1,2}\d+---(sn-[a-z0-9-]+)\.googlevideo\.com$/i;
const HOST_LABEL_PATTERN = /^[a-z0-9-]+$/i;
const MEDIA_URL_PATTERN =
  /https:\/\/r{1,2}\d+---sn-[a-z0-9-]+\.googlevideo\.com\/[^\s"]*/gi;

/** A network that failed is skipped for this long, as in SmartTube. */
export const FAILED_NETWORK_TTL_MS = 30 * 60 * 1000;
/** A network that answered the probe is trusted for this long. */
export const VERIFIED_NETWORK_TTL_MS = 5 * 60 * 1000;
/** A reachable node answers `generate_204` in well under a second. */
export const PROBE_TIMEOUT_MS = 3_000;

type FetchLike = (input: any, init?: any) => Promise<any>;

interface SplitUrl {
  scheme: string;
  host: string;
  rest: string;
}

/** Splits without `URL`: React Native's `URL` cannot set the host. */
function splitUrl(url: string | undefined): SplitUrl | undefined {
  const match = /^(https?:\/\/)([^/?#]+)(.*)$/i.exec(url ?? "");
  return match ? {scheme: match[1], host: match[2], rest: match[3]} : undefined;
}

function queryParameter(url: string, name: string): string | undefined {
  const query = url.split("#")[0].split("?")[1];
  if (!query) return undefined;
  for (const pair of query.split("&")) {
    const [key, value = ""] = pair.split("=");
    if (key === name) {
      try {
        return decodeURIComponent(value.replace(/\+/g, " "));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** The host of a URL, or `undefined` when it has none. */
export function googlevideoHost(url: string | undefined): string | undefined {
  return splitUrl(url)?.host.toLowerCase();
}

/**
 * The network (`sn-…`) of a googlevideo media URL, or `undefined` for every
 * other URL, including `redirector` and `manifest.googlevideo.com`.
 */
export function googlevideoNetwork(
  url: string | undefined,
): string | undefined {
  const host = googlevideoHost(url);
  return host ? MEDIA_HOST_PATTERN.exec(host)?.[1]?.toLowerCase() : undefined;
}

/**
 * The same media on the fallback node named by `mn`/`fvip`, or `undefined`
 * when the URL names none or already points there.
 */
export function toFallbackUrl(url: string | undefined): string | undefined {
  const parts = splitUrl(url);
  if (!url || !parts || !googlevideoNetwork(url)) return undefined;

  const fvip = queryParameter(url, "fvip");
  const networks = queryParameter(url, "mn")?.split(",") ?? [];
  const fallbackNetwork = networks[1];

  if (
    !fvip ||
    !HOST_LABEL_PATTERN.test(fvip) ||
    !fallbackNetwork ||
    !HOST_LABEL_PATTERN.test(fallbackNetwork)
  ) {
    return undefined;
  }

  const fallbackHost = `r${fvip}---${fallbackNetwork}${GOOGLEVIDEO_SUFFIX}`;
  if (fallbackHost.toLowerCase() === parts.host.toLowerCase()) {
    return undefined;
  }

  const moved = `${parts.scheme}${fallbackHost}${parts.rest}`;
  if (queryParameter(moved, "fallback_count") !== undefined) return moved;

  const [beforeHash, hash] = moved.split("#");
  const separator = beforeHash.includes("?") ? "&" : "?";
  return `${beforeHash}${separator}fallback_count=1${hash !== undefined ? `#${hash}` : ""}`;
}

/** Applies `map` to every googlevideo media URL inside a playlist text. */
export function rewriteGooglevideoUrls(
  text: string,
  map: (url: string) => string,
): string {
  return text.replace(MEDIA_URL_PATTERN, url => map(url));
}

function requestUrl(input: unknown): string | undefined {
  if (typeof input === "string") return input;
  if (input && typeof input === "object") {
    const {href, url} = input as {href?: unknown; url?: unknown};
    if (typeof url === "string") return url;
    if (typeof href === "string") return href;
  }
  return undefined;
}

export interface GooglevideoHostHealthOptions {
  fetch?: FetchLike;
  now?: () => number;
  probeTimeoutMs?: number;
  /** Called when a request moves to the fallback node. */
  onFailover?: (from: string, to: string, reason: string) => void;
}

/**
 * Remembers which networks failed lately and probes unknown ones.
 *
 * One instance per app: a network that failed for one video is skipped for
 * the next ones too, instead of making each start wait for a timeout again.
 */
export class GooglevideoHostHealth {
  readonly #failed = new Map<string, number>();
  readonly #verified = new Map<string, number>();
  readonly #probes = new Map<string, Promise<boolean>>();
  readonly #options: GooglevideoHostHealthOptions;

  constructor(options: GooglevideoHostHealthOptions = {}) {
    this.#options = options;
  }

  #now() {
    return this.#options.now?.() ?? Date.now();
  }

  isNetworkFailed(network: string | undefined): boolean {
    if (!network) return false;
    const since = this.#failed.get(network);
    if (since === undefined) return false;
    if (this.#now() - since > FAILED_NETWORK_TTL_MS) {
      this.#failed.delete(network);
      return false;
    }
    return true;
  }

  markNetworkFailed(network: string | undefined) {
    if (!network) return;
    this.#failed.set(network, this.#now());
    this.#verified.delete(network);
  }

  #isVerified(network: string): boolean {
    const since = this.#verified.get(network);
    return (
      since !== undefined && this.#now() - since <= VERIFIED_NETWORK_TTL_MS
    );
  }

  /**
   * The fallback URL when the URL's network failed lately and the fallback's
   * did not; otherwise the URL itself. Synchronous, for playlists that are
   * written after the probe ran.
   */
  preferReachableUrl(url: string): string {
    if (!this.isNetworkFailed(googlevideoNetwork(url))) return url;
    const fallback = toFallbackUrl(url);
    return fallback && !this.isNetworkFailed(googlevideoNetwork(fallback))
      ? fallback
      : url;
  }

  /**
   * Asks the node's `generate_204` once per network and keeps the answer.
   * Any HTTP status proves the node is reachable; only a connection failure or
   * the timeout marks it failed.
   */
  probeNetwork(url: string): Promise<boolean> {
    const network = googlevideoNetwork(url);
    const host = googlevideoHost(url);
    const fetchImpl = this.#options.fetch ?? globalThis.fetch;
    if (!network || !host || !fetchImpl) return Promise.resolve(true);
    if (this.isNetworkFailed(network)) return Promise.resolve(false);
    if (this.#isVerified(network)) return Promise.resolve(true);

    const pending = this.#probes.get(network);
    if (pending) return pending;

    const timeoutMs = this.#options.probeTimeoutMs ?? PROBE_TIMEOUT_MS;
    const controller =
      typeof AbortController === "undefined"
        ? undefined
        : new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const probe = Promise.race([
      fetchImpl(`https://${host}/generate_204`, {
        method: "GET",
        signal: controller?.signal,
      }).then(() => true),
      new Promise<boolean>(resolve => {
        timer = setTimeout(() => {
          controller?.abort();
          resolve(false);
        }, timeoutMs);
      }),
    ])
      .catch(() => false)
      .then(reachable => {
        clearTimeout(timer);
        this.#probes.delete(network);
        if (reachable) {
          this.#verified.set(network, this.#now());
        } else {
          this.markNetworkFailed(network);
          // Reported here, once per probe, rather than by every request
          // that waited on it (the generated manifest loads several indexes
          // in parallel).
          const switched = this.preferReachableUrl(url);
          if (switched !== url) {
            this.#options.onFailover?.(
              host,
              googlevideoHost(switched) ?? switched,
              "probe failed",
            );
          }
        }
        return reachable;
      });

    this.#probes.set(network, probe);
    return probe;
  }

  /**
   * The URL to use for a request: the original when its node answers, the
   * fallback when it does not. URLs without a fallback are returned untouched
   * and not probed, because there would be nothing to switch to.
   */
  async ensureReachableUrl(url: string): Promise<string> {
    const fallback = toFallbackUrl(url);
    if (!fallback) return url;

    const preferred = this.preferReachableUrl(url);
    if (preferred !== url) return preferred;

    if (await this.probeNetwork(url)) return url;
    return this.preferReachableUrl(url);
  }

  /**
   * Wraps `fetch` so googlevideo media requests go to a reachable node and,
   * when a request fails with a connection error, are retried once on the
   * fallback node. Aborts by the caller are passed through unchanged.
   */
  wrapFetch<F extends FetchLike>(fetchImpl: F): F {
    const wrapped = async (input: unknown, init?: {signal?: AbortSignal}) => {
      const url = requestUrl(input);
      // Only plain string URLs are rewritten; a Request object carries its
      // own body and headers, and googlevideo is never asked that way here.
      if (typeof input !== "string" || !url || !googlevideoNetwork(url)) {
        return fetchImpl(input, init);
      }

      const target = await this.ensureReachableUrl(url);

      try {
        return await fetchImpl(target, init);
      } catch (error) {
        if (init?.signal?.aborted) throw error;

        const fallback = this.failover(target, error);
        if (!fallback) throw error;
        return fetchImpl(fallback, init);
      }
    };
    return wrapped as F;
  }

  /**
   * Records that a request to `url` failed with a connection error and
   * returns the URL to retry on, or `undefined` when there is no other node
   * left. For transports that are not a `fetch`, such as native downloads.
   * Do not call it for HTTP errors: an answer proves the node is reachable.
   */
  failover(url: string, error?: unknown): string | undefined {
    const network = googlevideoNetwork(url);
    if (!network) return undefined;

    this.markNetworkFailed(network);
    const fallback = this.preferReachableUrl(url);
    if (fallback === url) return undefined;

    this.#options.onFailover?.(
      googlevideoHost(url) ?? url,
      googlevideoHost(fallback) ?? fallback,
      error === undefined
        ? "request failed"
        : String((error as {message?: unknown})?.message ?? error),
    );
    return fallback;
  }
}
