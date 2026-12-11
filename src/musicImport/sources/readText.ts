import type {ImportedPlaylist} from "../types.ts";
import {looksLikeCsv, parseCsvPlaylist} from "./csv.ts";
import {parsePlainTextPlaylist} from "./plainText.ts";

/** Pasted or loaded text: a CSV export when it has a known header row. */
export function readTextSource(
  text: string,
  fallbackName: string,
): ImportedPlaylist {
  return looksLikeCsv(text)
    ? parseCsvPlaylist(text, fallbackName)
    : parsePlainTextPlaylist(text, fallbackName);
}
