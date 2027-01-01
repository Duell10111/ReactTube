import {
  resolveDescriptionLink,
  splitDescriptionLinks,
  youTubeHosts,
} from "../ui/patterns/descriptionLinks.ts";

/** The app's own URL scheme, declared as `scheme` in `app.json`. */
const APP_SCHEME = "reacttube:";

export type DeepLinkTarget =
  | {
      kind: "video";
      videoId: string;
      startSeconds?: number;
      /** Plays the video inside this playlist or mix. */
      playlistId?: string;
      reel?: boolean;
      music?: boolean;
    }
  | {kind: "playlist"; playlistId: string; music?: boolean}
  | {kind: "channel"; channelId: string; music?: boolean}
  | {kind: "album"; albumId: string}
  | {kind: "search"; query: string; music?: boolean}
  /** A YouTube page (handle, custom URL) whose id only the API can tell. */
  | {kind: "resolve"; url: string}
  /** Meant for the app, but nothing it can show. */
  | {kind: "unsupported"};

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function isYouTubeHost(host: string): boolean {
  return (
    youTubeHosts.has(host) || host === "youtu.be" || host === "www.youtu.be"
  );
}

/** The first YouTube link in a shared text such as "Title https://youtu.be/…". */
function findYouTubeUrl(text: string): URL | undefined {
  for (const segment of splitDescriptionLinks(text)) {
    const url = segment.kind === "link" ? parseUrl(segment.url) : undefined;
    if (url && isYouTubeHost(url.hostname.toLowerCase())) {
      return url;
    }
  }
  return undefined;
}

/**
 * The YouTube address behind a link of the app's own scheme:
 * - `reacttube://open?url=<encoded link or shared text>`, sent by the iOS share
 *   extension and the Android share target;
 * - `reacttube://www.youtube.com/watch?v=…`, a YouTube link with its scheme
 *   swapped, which is easy to build in shortcuts and automations.
 */
function unwrapAppLink(link: string, url: URL): URL | undefined {
  if (url.hostname.toLowerCase() === "open") {
    return findYouTubeUrl(url.searchParams.get("url") ?? "");
  }
  return findYouTubeUrl(link.replace(/^reacttube:\/*/i, "https://"));
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}

function resolveYouTubeUrl(url: URL): DeepLinkTarget {
  const [first, second] = url.pathname.split("/").filter(Boolean);
  const music = url.hostname.toLowerCase() === "music.youtube.com" || undefined;
  const listId = url.searchParams.get("list") || undefined;

  if (first === "results" || (music && first === "search")) {
    const query = url.searchParams.get(music ? "q" : "search_query")?.trim();
    return query
      ? withoutUndefined({kind: "search", query, music})
      : {kind: "unsupported"};
  }
  if (music && first === "browse" && second) {
    if (second.startsWith("MPREb_")) {
      return {kind: "album", albumId: second};
    }
    if (second.startsWith("VL")) {
      return {kind: "playlist", playlistId: second.slice(2), music};
    }
    if (second.startsWith("UC")) {
      return {kind: "channel", channelId: second, music};
    }
    return {kind: "unsupported"};
  }
  // "Play all" links name only the playlist.
  if (first === "watch" && !url.searchParams.get("v") && listId) {
    return withoutUndefined({kind: "playlist", playlistId: listId, music});
  }

  const target = resolveDescriptionLink(url.toString());
  switch (target.kind) {
    case "video":
      return withoutUndefined({
        ...target,
        playlistId: listId,
        reel: first === "shorts" || undefined,
        music,
      });
    case "playlist":
    case "channel":
      return withoutUndefined({...target, music});
    case "hashtag":
      return {kind: "search", query: `#${target.tag}`};
    case "resolve":
      return target;
    case "external":
      return {kind: "unsupported"};
  }
}

/**
 * Decides what a URL the system handed to the app opens. Returns nothing for
 * URLs that are none of its business, such as those of the dev client, and for
 * a bare `reacttube://`, which only brings the app to the front.
 */
export function parseDeepLink(link: string): DeepLinkTarget | undefined {
  const url = parseUrl(link);
  if (!url) {
    return undefined;
  }

  if (url.protocol === APP_SCHEME) {
    if (/^reacttube:\/*$/i.test(link)) {
      return undefined;
    }
    const unwrapped = unwrapAppLink(link, url);
    return unwrapped ? resolveYouTubeUrl(unwrapped) : {kind: "unsupported"};
  }

  if (
    (url.protocol === "https:" || url.protocol === "http:") &&
    isYouTubeHost(url.hostname.toLowerCase())
  ) {
    return resolveYouTubeUrl(url);
  }
  return undefined;
}
