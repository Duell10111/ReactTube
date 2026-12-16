import type {ImportedPlaylist, ImportedTrack} from "../types.ts";

/** "1.", "01)", "#3", "4 -" at the start of a line. */
const NUMBERING = /^\s*(?:#?\d{1,4}\s*[.):-]\s+|#\d{1,4}\s+)/;

/**
 * Reads one track per line. Understood formats:
 * - `Artist - Title` (hyphen with spaces; the most common export format),
 * - `Title – Artist` / `Title — Artist` (dash: copied from track listings),
 * - `Title by Artist`,
 * - a bare title.
 */
export function parseTrackLine(line: string): ImportedTrack | undefined {
  const text = line.replace(NUMBERING, "").replace(/\s+/g, " ").trim();
  if (!text) {
    return undefined;
  }

  const dash = text.match(/^(.+?)\s[–—]\s(.+)$/);
  if (dash) {
    return {
      title: dash[1].trim(),
      artists: [dash[2].trim()],
      orderUncertain: true,
    };
  }
  const hyphen = text.match(/^(.+?)\s-\s(.+)$/);
  if (hyphen) {
    return {
      title: hyphen[2].trim(),
      artists: [hyphen[1].trim()],
      orderUncertain: true,
    };
  }
  const by = text.match(/^(.+?)\sby\s(.+)$/i);
  if (by) {
    return {title: by[1].trim(), artists: [by[2].trim()]};
  }
  return {title: text, artists: []};
}

export function parsePlainTextPlaylist(
  text: string,
  name: string,
): ImportedPlaylist {
  const tracks = text
    .split(/\r?\n/)
    .map(parseTrackLine)
    .filter((track): track is ImportedTrack => !!track);
  return {name, source: "text", tracks};
}
