import {CsvImportError} from "./sources/csv.ts";
import {SpotifyEmbedError} from "./sources/spotifyEmbed.ts";

/** Problems the import screen explains to the user (see `musicImport.error.*`). */
export type ImportErrorCode =
  | "amazonLink"
  | "spotifyNotFound"
  | "spotifyUnavailable"
  | "spotifyFormat"
  | "csvNoTitle"
  | "noTracks"
  | "loadFailed"
  | "notSignedIn"
  | "saveFailed"
  | "otherAccount"
  | "targetMissing"
  | "syncFailed";

export class ImportError extends Error {
  readonly code: ImportErrorCode;

  constructor(code: ImportErrorCode, message: string = code) {
    super(message);
    this.name = "ImportError";
    this.code = code;
  }
}

/** Maps errors from loading a source to what the user is told. */
export function importErrorCodeOf(
  error: unknown,
  fallback: ImportErrorCode,
): ImportErrorCode {
  if (error instanceof ImportError) {
    return error.code;
  }
  if (error instanceof SpotifyEmbedError) {
    return error.code === "notFound"
      ? "spotifyNotFound"
      : error.code === "unavailable"
        ? "spotifyUnavailable"
        : "spotifyFormat";
  }
  if (error instanceof CsvImportError) {
    return error.code === "noTitleColumn" ? "csvNoTitle" : "noTracks";
  }
  if (error instanceof Error && error.name === "ImportTargetMissingError") {
    return "targetMissing";
  }
  return fallback;
}
