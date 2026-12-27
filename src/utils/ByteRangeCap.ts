/**
 * Detects streams YouTube only serves the beginning of.
 *
 * Measured on 2026-12-27: for part of the anonymous sessions the direct file
 * URLs of `VISIONOS` answer HTTP 403 for everything after about 60 s of media,
 * whatever range is asked for (9 of 20 fresh sessions). The group sticks to
 * the session's `visitorData`, so no client can be called uncapped in general.
 * Whether a file is served completely has to be asked for each response.
 *
 * YouTube's own HLS manifest is not affected.
 */

/** The parts of a youtubei.js format the check needs. */
export interface ProbeFormat<Player> {
  content_length?: number;
  decipher: (player: Player) => Promise<string | undefined> | string;
}

const PROBE_BYTES = 1024;
const PROBE_TIMEOUT_MS = 4_000;

type Fetch = (
  url: string,
  init: {headers: Record<string, string>; signal: AbortSignal},
) => Promise<{status: number}>;

async function isForbidden(
  url: string,
  start: number,
  fetchRange: Fetch,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetchRange(url, {
      headers: {Range: `bytes=${start}-${start + PROBE_BYTES - 1}`},
      signal: controller.signal,
    });
    return response.status === 403;
  } catch {
    // A network problem says nothing about the source.
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const results = new WeakMap<object, Promise<boolean>>();

export interface ByteRangeCapOptions {
  fetchRange?: Fetch;
  /**
   * Picks the URL to ask, before the time limit of the check starts. The app
   * passes the googlevideo failover here (see `isFileCapped`).
   */
  resolveUrl?: (url: string) => Promise<string>;
}

/**
 * Whether the server refuses the first or the last bytes of the file. Only a
 * clear HTTP 403 counts; when in doubt the source is used as before.
 *
 * The answer is kept per format object, so several users of one player
 * response share a single check.
 */
export function isByteRangeCapped<Player>(
  format: ProbeFormat<Player> | undefined,
  player: Player,
  {fetchRange = fetch, resolveUrl}: ByteRangeCapOptions = {},
): Promise<boolean> {
  const length = Number(format?.content_length);
  if (!format || !(length > 0)) return Promise.resolve(false);

  const known = results.get(format);
  if (known) return known;

  const result = (async () => {
    let url: string | undefined;
    try {
      url = await format.decipher(player);
      if (url && resolveUrl) url = await resolveUrl(url);
    } catch {
      // Reported where the URL is actually needed.
    }
    if (!url) return false;
    const target = url;
    const forbidden = await Promise.all(
      [0, Math.max(0, length - PROBE_BYTES)].map(start =>
        isForbidden(target, start, fetchRange),
      ),
    );
    return forbidden.includes(true);
  })();
  results.set(format, result);
  return result;
}

/**
 * Clients that turned out to be capped since the app started. The cap belongs
 * to the session, so asking them first again would only cost time.
 */
const cappedClients = new Set<string>();

export function resetCappedClients() {
  cappedClients.clear();
}

export interface FullFileResult<Source> {
  source: Source;
  /** `false`: every client that answered is capped, this is the first of them. */
  complete: boolean;
}

/**
 * Asks the clients one after another until one serves complete files.
 *
 * @returns `undefined` when no client delivered a usable source at all.
 */
export async function findFullFileSource<Client extends string, Source>(
  clients: readonly Client[],
  resolve: (client: Client) => Promise<Source | undefined>,
  isCapped: (source: Source) => Promise<boolean>,
): Promise<FullFileResult<Source> | undefined> {
  const order = [
    ...clients.filter(client => !cappedClients.has(client)),
    ...clients.filter(client => cappedClients.has(client)),
  ];
  const capped = new Map<Client, Source>();

  for (const client of order) {
    const source = await resolve(client);
    if (!source) continue;
    if (!(await isCapped(source))) return {source, complete: true};
    cappedClients.add(client);
    capped.set(client, source);
  }

  // In the original order: the first client is the one with a HLS manifest.
  const first = clients.find(client => capped.has(client));
  return first ? {source: capped.get(first)!, complete: false} : undefined;
}
