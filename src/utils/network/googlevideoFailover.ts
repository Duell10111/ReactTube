/**
 * The app-wide googlevideo host health: one shared memory of failed edge
 * nodes for the session fetch (segment indexes of the generated manifest),
 * the SABR transport and the direct stream URLs. See `googlevideoHosts.ts`.
 */
import {isByteRangeCapped, type ProbeFormat} from "@/utils/ByteRangeCap";
import Logger from "@/utils/Logger";
import {GooglevideoHostHealth} from "@/utils/network/googlevideoHosts";

const LOGGER = Logger.extend("PLAYBACK");

export const googlevideoHostHealth = new GooglevideoHostHealth({
  onFailover: (from, to, reason) =>
    LOGGER.warn(
      `googlevideo node ${from} unreachable (${reason}); using ${to}`,
    ),
});

/** The URL on a reachable node; probes the node once per network. */
export function ensureReachableGooglevideoUrl(url: string): Promise<string> {
  return googlevideoHostHealth.ensureReachableUrl(url);
}

/** Synchronous variant for text written after a probe already ran. */
export function preferReachableGooglevideoUrl(url: string): string {
  return googlevideoHostHealth.preferReachableUrl(url);
}

/** Wraps a fetch with probing and the fallback-node retry. */
export function withGooglevideoFailover<F extends (...args: any[]) => any>(
  fetchImpl: F,
): F {
  return googlevideoHostHealth.wrapFetch(fetchImpl);
}

/**
 * After a connection error on `url`: the URL to retry on, or `undefined` when
 * no other node is left.
 */
export function failoverGooglevideoUrl(
  url: string,
  error?: unknown,
): string | undefined {
  return googlevideoHostHealth.failover(url, error);
}

/**
 * Whether YouTube only serves the beginning of the file, asked on a reachable
 * node: an unreachable one gives no answer, so the cap would go unnoticed.
 */
export function isFileCapped<Player>(
  format: ProbeFormat<Player> | undefined,
  player: Player,
): Promise<boolean> {
  return isByteRangeCapped(format, player, {
    resolveUrl: ensureReachableGooglevideoUrl,
  });
}
