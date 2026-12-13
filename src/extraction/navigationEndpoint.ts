/**
 * Guards against navigation endpoints youtubei.js builds from data that is
 * not there.
 *
 * Before youtubei.js 18.3.0-beta.3, a `MusicPlayButton` always got a
 * `NavigationEndpoint`, even when the response carried no
 * `playNavigationEndpoint` — signed-in YouTube Music responses do that for
 * curated playlists such as `RDCLAK5uy_…`. The result had neither a name nor
 * a payload, and calling it threw "Expected an api_url, but none was found."
 * Because the empty object was still defined, `overlayEndpoint ?? endpoint`
 * never reached the working fallback. The library now leaves that endpoint
 * undefined; this guard stays for other nodes that build an endpoint from
 * missing data the same way.
 */

interface EndpointLike {
  command?: unknown;
  metadata?: {api_url?: string};
}

/** Whether `endpoint.call()` can reach an API path. */
export function isCallableEndpoint(
  endpoint: EndpointLike | undefined | null,
): boolean {
  return !!endpoint && (!!endpoint.command || !!endpoint.metadata?.api_url);
}

/** The first endpoint that can be called, or `undefined` if none can. */
export function firstCallableEndpoint<T extends EndpointLike>(
  ...endpoints: (T | undefined | null)[]
): T | undefined {
  return endpoints.find((endpoint): endpoint is T =>
    isCallableEndpoint(endpoint),
  );
}

interface WrappedEndpointLike {
  name?: string;
  payload?: {commands?: unknown};
}

/**
 * The raw `watchEndpoint` that a `commandExecutorCommand` wraps, if any.
 *
 * Some signed-in TV home shelves ("New music videos this week") select a tile
 * through a command executor that runs a `watchEndpoint` plus a
 * `feedbackEndpoint`. youtubei.js keeps such an endpoint as is: it has no
 * `api_url` and no top-level `videoId`, so the player resolves it to "This
 * video is unavailable" on every client. The wrapped `watchEndpoint` plays.
 */
export function wrappedWatchEndpoint(
  endpoint: WrappedEndpointLike | undefined | null,
): Record<string, unknown> | undefined {
  if (endpoint?.name !== "commandExecutorCommand") {
    return undefined;
  }
  const commands = endpoint.payload?.commands;
  if (!Array.isArray(commands)) {
    return undefined;
  }
  for (const command of commands) {
    const watch = (command as {watchEndpoint?: unknown} | null)?.watchEndpoint;
    if (watch && typeof watch === "object") {
      return watch as Record<string, unknown>;
    }
  }
  return undefined;
}

/**
 * The `playlistId` a watch endpoint expects: browse ids of playlists carry a
 * `VL` prefix that the player does not know.
 */
export function watchPlaylistId(browseId: string): string {
  return browseId.startsWith("VL") ? browseId.slice(2) : browseId;
}
