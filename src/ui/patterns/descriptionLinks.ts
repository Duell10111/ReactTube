export type DescriptionSegment =
  | {kind: "text"; text: string}
  | {kind: "link"; text: string; url: string}
  | {kind: "timestamp"; text: string; seconds: number}
  /** `tag` is the hashtag without its `#`. */
  | {kind: "hashtag"; text: string; tag: string};

export interface DescriptionSplitOptions {
  /** Also turns `1:23` and `1:02:03` into segments that seek the video. */
  timestamps?: boolean;
  /** Timestamps past the end of the video stay plain text, as on YouTube. */
  maxSeconds?: number;
  /** Also turns `#tag` into segments that search for the hashtag. */
  hashtags?: boolean;
}

export type DescriptionLinkTarget =
  | {kind: "video"; videoId: string; startSeconds?: number}
  | {kind: "playlist"; playlistId: string}
  | {kind: "channel"; channelId: string}
  | {kind: "hashtag"; tag: string}
  /** A YouTube page (handle, custom URL) whose id only the API can tell. */
  | {kind: "resolve"; url: string}
  | {kind: "external"; url: string};

// Bare domains are only picked up for YouTube, so ordinary words with a dot
// ("e.g.", "v1.2") never turn into links.
const linkPattern =
  /\b(?:https?:\/\/|www\.|(?:(?:m|music)\.)?youtube\.com\/|youtu\.be\/)[^\s<>"]+/gi;

// Punctuation that usually ends the sentence around a link, not the link.
const trailingPunctuation = /[.,;:!?'"]+$/;

/** Drops a closing bracket that has no opening partner inside the link. */
function trimUnbalancedClosers(link: string): string {
  let result = link;
  for (const [open, close] of [
    ["(", ")"],
    ["[", "]"],
  ] as const) {
    while (
      result.endsWith(close) &&
      result.split(close).length > result.split(open).length
    ) {
      result = result.slice(0, -1);
    }
  }
  return result;
}

function trimLink(raw: string): string {
  let link = raw;
  let previous: string;
  do {
    previous = link;
    link = trimUnbalancedClosers(link.replace(trailingPunctuation, ""));
  } while (link !== previous);
  return link;
}

// Not part of a longer number, ratio or version such as `1:2:3:4` or `v1.2:30`.
const timestampPattern =
  /(?<![\w:.])(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?![\w:])/g;

function timestampSeconds(match: RegExpMatchArray): number | undefined {
  const [, hours, minutes, seconds] = match;
  const minuteValue = parseInt(minutes, 10);
  const secondValue = parseInt(seconds, 10);
  if (secondValue >= 60 || (hours !== undefined && minuteValue >= 60)) {
    return undefined;
  }
  return (
    (hours ? parseInt(hours, 10) * 3600 : 0) + minuteValue * 60 + secondValue
  );
}

/**
 * Replaces every match of `pattern` in `text` that `toSegment` accepts with
 * that segment and keeps the text around it.
 */
function splitMatches(
  text: string,
  pattern: RegExp,
  toSegment: (match: RegExpMatchArray) => DescriptionSegment | undefined,
): DescriptionSegment[] {
  const segments: DescriptionSegment[] = [];
  let textStart = 0;

  for (const match of text.matchAll(pattern)) {
    const segment = toSegment(match);
    if (!segment) {
      continue;
    }
    const start = match.index ?? 0;
    if (start > textStart) {
      segments.push({kind: "text", text: text.slice(textStart, start)});
    }
    segments.push(segment);
    textStart = start + match[0].length;
  }

  if (textStart < text.length) {
    segments.push({kind: "text", text: text.slice(textStart)});
  }

  return segments;
}

// As on YouTube: letters, digits and underscores, at least one letter (so
// `#1` stays text), and not glued to a preceding word or entity like `&#39;`.
const hashtagPattern =
  /(?<![\p{L}\p{N}_&#/])#([\p{L}\p{M}\p{N}_]*\p{L}[\p{L}\p{M}\p{N}_]*)/gu;

/**
 * Splits a plain-text description into text runs, tappable links and, when
 * asked for, timestamps and hashtags.
 */
export function splitDescriptionLinks(
  description: string,
  options: DescriptionSplitOptions = {},
): DescriptionSegment[] {
  let segments = splitLinks(description);

  const refine = (
    pattern: RegExp,
    toSegment: (match: RegExpMatchArray) => DescriptionSegment | undefined,
  ) => {
    segments = segments.flatMap(segment =>
      segment.kind === "text"
        ? splitMatches(segment.text, pattern, toSegment)
        : [segment],
    );
  };

  if (options.timestamps) {
    refine(timestampPattern, match => {
      const seconds = timestampSeconds(match);
      if (
        seconds === undefined ||
        (options.maxSeconds && seconds > options.maxSeconds)
      ) {
        return undefined;
      }
      return {kind: "timestamp", text: match[0], seconds};
    });
  }

  if (options.hashtags) {
    refine(hashtagPattern, match => ({
      kind: "hashtag",
      text: match[0],
      tag: match[1],
    }));
  }

  return segments;
}

function splitLinks(description: string): DescriptionSegment[] {
  const segments: DescriptionSegment[] = [];
  let textStart = 0;

  for (const match of description.matchAll(linkPattern)) {
    const start = match.index ?? 0;
    const text = trimLink(match[0]);
    if (text.length === 0 || /^(?:https?:\/\/|www\.)$/i.test(text)) {
      continue;
    }

    if (start > textStart) {
      segments.push({kind: "text", text: description.slice(textStart, start)});
    }
    segments.push({
      kind: "link",
      text,
      url: /^https?:\/\//i.test(text) ? text : `https://${text}`,
    });
    textStart = start + text.length;
  }

  if (textStart < description.length) {
    segments.push({kind: "text", text: description.slice(textStart)});
  }

  return segments;
}

/** Reads `t=90`, `t=90s` or `t=1h2m3s` as seconds. */
export function parseStartTime(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  if (/^\d+s?$/.test(value)) {
    return parseInt(value, 10);
  }
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!parts) {
    return undefined;
  }
  const [, hours = "0", minutes = "0", seconds = "0"] = parts;
  return (
    parseInt(hours, 10) * 3600 +
    parseInt(minutes, 10) * 60 +
    parseInt(seconds, 10)
  );
}

export const youTubeHosts: ReadonlySet<string> = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);

// Single-segment YouTube paths that are pages, not legacy channel names.
const youTubePages = new Set([
  "about",
  "account",
  "feed",
  "gaming",
  "howyoutubeworks",
  "kids",
  "logout",
  "premium",
  "redirect",
  "results",
  "signin",
  "upload",
]);

const videoIdPattern = /^[\w-]{11}$/;

function videoTarget(
  videoId: string | undefined | null,
  url: URL,
): DescriptionLinkTarget | undefined {
  if (!videoId || !videoIdPattern.test(videoId)) {
    return undefined;
  }
  const startSeconds = parseStartTime(
    url.searchParams.get("t") ?? url.searchParams.get("start"),
  );
  return startSeconds
    ? {kind: "video", videoId, startSeconds}
    : {kind: "video", videoId};
}

/**
 * Decides where a description link leads: YouTube videos, playlists and
 * channels stay in the app, everything else opens outside it.
 */
export function resolveDescriptionLink(link: string): DescriptionLinkTarget {
  const external: DescriptionLinkTarget = {kind: "external", url: link};
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return external;
  }

  const host = url.hostname.toLowerCase();
  const path = url.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    return videoTarget(path[0], url) ?? external;
  }

  if (!youTubeHosts.has(host)) {
    return external;
  }

  const [first, second] = path;

  if (first === "watch") {
    return videoTarget(url.searchParams.get("v"), url) ?? external;
  }
  if (first === "shorts" || first === "live" || first === "embed") {
    return videoTarget(second, url) ?? external;
  }
  if (first === "playlist") {
    const playlistId = url.searchParams.get("list");
    return playlistId ? {kind: "playlist", playlistId} : external;
  }
  if (first === "hashtag" && second) {
    try {
      return {kind: "hashtag", tag: decodeURIComponent(second)};
    } catch {
      return external;
    }
  }
  if (first === "channel" && second?.startsWith("UC")) {
    return {kind: "channel", channelId: second};
  }
  if (first?.startsWith("@") || first === "c" || first === "user") {
    return {kind: "resolve", url: link};
  }
  // Legacy custom channel URLs such as youtube.com/AutoFocus.
  if (path.length === 1 && !youTubePages.has(first.toLowerCase())) {
    return {kind: "resolve", url: link};
  }

  return external;
}
