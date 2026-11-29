/**
 * App-facing model of the lyrics YouTube Music shows in its "Lyrics" tab.
 *
 * Kept free of `youtubei.js` and React Native imports so the parsing rules stay
 * testable in Node; responses are read structurally.
 */
export interface LyricLine {
  text: string;
  /** Present on synced lyrics only. */
  startMs?: number;
  endMs?: number;
}

export interface MusicLyrics {
  /** Lyric lines in display order; on plain lyrics empty strings separate stanzas. */
  lines: LyricLine[];
  /** True when every line carries a start time, so playback can follow it. */
  synced: boolean;
  /** Attribution provided by YouTube, e.g. "Source: Musixmatch". */
  source?: string;
}

interface TextLike {
  toString(): string;
}

/** Structural subset of `MusicDescriptionShelf` that the lyrics need. */
export interface LyricsShelfLike {
  description?: TextLike;
  footer?: TextLike;
}

function cleanSource(value: string | undefined): string | undefined {
  const source = value?.trim();
  return source ? source : undefined;
}

/** Parses the plain-text shelf of the web client; undefined when it is empty. */
export function parseMusicLyrics(
  shelf: LyricsShelfLike | undefined,
): MusicLyrics | undefined {
  const text = shelf?.description?.toString().replace(/\r\n?/g, "\n").trim();
  if (!text) {
    return undefined;
  }

  // Collapse runs of blank lines so stanza gaps render with a uniform height.
  const lines = text
    .split("\n")
    .map(line => line.trimEnd())
    .filter((line, index, all) => line !== "" || all[index - 1] !== "")
    .map(line => ({text: line}));

  return {
    lines,
    synced: false,
    source: cleanSource(shelf?.footer?.toString()),
  };
}

/** Depth-first search for the first value stored under `key`. */
function findValue(node: unknown, key: string): unknown {
  if (!node || typeof node !== "object") {
    return undefined;
  }
  if (!Array.isArray(node) && key in node) {
    return (node as Record<string, unknown>)[key];
  }
  for (const value of Object.values(node)) {
    const found = findValue(value, key);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/** Visits every object in a JSON tree until `visit` returns a value. */
function findInTree<T>(
  node: unknown,
  visit: (value: Record<string, unknown>) => T | undefined,
): T | undefined {
  if (!node || typeof node !== "object") {
    return undefined;
  }
  if (!Array.isArray(node)) {
    const result = visit(node as Record<string, unknown>);
    if (result !== undefined) {
      return result;
    }
  }
  for (const value of Object.values(node)) {
    const found = findInTree(value, visit);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/** Finds the lyrics tab's browse id in a raw YouTube Music `/next` response. */
export function findLyricsBrowseId(nextResponse: unknown): string | undefined {
  return findInTree(nextResponse, value => {
    const endpoint = value.browseEndpoint as
      | {
          browseId?: unknown;
          browseEndpointContextSupportedConfigs?: {
            browseEndpointContextMusicConfig?: {pageType?: unknown};
          };
        }
      | undefined;
    const pageType =
      endpoint?.browseEndpointContextSupportedConfigs
        ?.browseEndpointContextMusicConfig?.pageType;
    return pageType === "MUSIC_PAGE_TYPE_TRACK_LYRICS" &&
      typeof endpoint?.browseId === "string"
      ? endpoint.browseId
      : undefined;
  });
}

interface RawTimedLine {
  lyricLine?: unknown;
  cueRange?: {startTimeMilliseconds?: unknown; endTimeMilliseconds?: unknown};
}

/** The API sends milliseconds as decimal strings. */
function toMilliseconds(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") {
    return undefined;
  }
  const parsed = Number(value);
  return value !== "" && Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Parses the lyrics page of the Android Music client, the only client whose
 * response carries per-line timing (`timedLyricsData[].cueRange`). Tracks
 * without timing come back with the same lines but no cue ranges.
 */
export function parseTimedLyricsPage(
  browseResponse: unknown,
): MusicLyrics | undefined {
  const data = findValue(browseResponse, "lyricsData") as
    | {timedLyricsData?: unknown; sourceMessage?: unknown}
    | undefined;
  if (!data || !Array.isArray(data.timedLyricsData)) {
    return undefined;
  }

  const lines: LyricLine[] = (data.timedLyricsData as RawTimedLine[])
    .filter(line => typeof line?.lyricLine === "string")
    .map(line => ({
      text: (line.lyricLine as string).trimEnd(),
      startMs: toMilliseconds(line.cueRange?.startTimeMilliseconds),
      endMs: toMilliseconds(line.cueRange?.endTimeMilliseconds),
    }));
  if (lines.every(line => line.text.trim() === "")) {
    return undefined;
  }

  const synced = lines.every(line => line.startMs !== undefined);
  return {
    // Drop partial timing so consumers can rely on `synced` alone.
    lines: synced ? lines : lines.map(({text}) => ({text})),
    synced,
    source: cleanSource(
      typeof data.sourceMessage === "string" ? data.sourceMessage : undefined,
    ),
  };
}

/**
 * Index of the line being sung at `timeMs`, or -1 before the first line. A line
 * stays active through the pause up to the next one, like YouTube Music does.
 * Runs on the UI thread inside a Reanimated reaction.
 */
export function findActiveLyricIndex(
  startTimesMs: readonly number[],
  timeMs: number,
): number {
  "worklet";
  let low = 0;
  let high = startTimesMs.length - 1;
  let active = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (startTimesMs[middle] <= timeMs) {
      active = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return active;
}

/**
 * youtubei.js reports "this track has no lyrics" by throwing: either the watch
 * page has no lyrics tab, or the tab answers with a Message whose error `info`
 * is the requested video id. Those cases are an empty state, not a failure.
 */
export function isLyricsUnavailableError(
  error: unknown,
  videoId: string,
): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const info = (error as Error & {info?: unknown}).info;
  return (
    info === videoId || error.message.startsWith("Could not find target tab")
  );
}
