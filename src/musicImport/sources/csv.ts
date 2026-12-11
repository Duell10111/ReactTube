import type {ImportedPlaylist, ImportedTrack} from "../types.ts";

// A char code, because Prettier and the ESLint quote rule disagree on '"'.
const QUOTE = String.fromCharCode(34);

/** Splits CSV content into rows; handles quotes, escaped quotes and CRLF. */
export function parseCsvRows(content: string, delimiter: string): string[][] {
  const text = content.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === QUOTE) {
        if (text[i + 1] === QUOTE) {
          field += QUOTE;
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === QUOTE && field === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(r => r.some(cell => cell.trim() !== ""));
}

/** Picks `,`, `;` or tab, whichever splits the header line most often. */
export function detectDelimiter(content: string) {
  const header = content.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  const unquoted = header.replace(/"[^"]*"/g, "");
  const counts = [",", ";", "\t"].map(delimiter => ({
    delimiter,
    count: unquoted.split(delimiter).length - 1,
  }));
  counts.sort((a, b) => b.count - a.count);
  return counts[0].count > 0 ? counts[0].delimiter : ",";
}

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * Column names used by Exportify, TuneMyMusic and Soundiiz, compared after
 * `normalizeHeader`. Matching by synonyms instead of fixed formats keeps the
 * parser working when an export tool renames or reorders columns.
 */
const COLUMN_SYNONYMS = {
  title: [
    "trackname",
    "title",
    "song",
    "songname",
    "track",
    "name",
    "songtitle",
  ],
  artist: [
    "artistnames",
    "artistname",
    "artist",
    "artists",
    "trackartist",
    "trackartists",
    "performer",
  ],
  album: ["albumname", "album", "albumtitle"],
  durationMs: ["trackdurationms", "durationms", "duration"],
  isrc: ["isrc", "trackisrc"],
  uri: ["trackuri", "spotifyid", "spotifyuri", "uri", "asin", "trackid"],
  explicit: ["explicit", "isexplicit"],
  playlist: ["playlistname", "playlist"],
} as const;

type Column = keyof typeof COLUMN_SYNONYMS;

export function detectColumns(header: string[]) {
  const normalized = header.map(normalizeHeader);
  const columns: Partial<Record<Column, number>> = {};
  for (const [column, synonyms] of Object.entries(COLUMN_SYNONYMS) as [
    Column,
    readonly string[],
  ][]) {
    // Earlier synonyms are more specific; "name" must not win over "track name".
    for (const synonym of synonyms) {
      const index = normalized.indexOf(synonym);
      if (index >= 0 && !Object.values(columns).includes(index)) {
        columns[column] = index;
        break;
      }
    }
  }
  return columns;
}

/** "3:45", "1:02:03", "225000" (ms) or "225" (s) → milliseconds. */
export function parseDuration(value: string | undefined, header?: string) {
  const text = value?.trim();
  if (!text) {
    return undefined;
  }
  if (/^\d+(?::\d{1,2}){1,2}$/.test(text)) {
    return (
      text
        .split(":")
        .map(Number)
        .reduce((total, part) => total * 60 + part, 0) * 1000
    );
  }
  const number = Number(text);
  if (!Number.isFinite(number) || number <= 0) {
    return undefined;
  }
  const inMs = header ? /ms/.test(normalizeHeader(header)) : false;
  // Without a unit, values above an hour in seconds are milliseconds.
  return inMs || number > 3600 ? Math.round(number) : Math.round(number * 1000);
}

/**
 * Exportify joins several artists with "," (older exports) or ";". Names with
 * a comma such as "Tyler, The Creator" end up split, which matching tolerates
 * because any of the artists may match.
 */
export function splitArtists(value: string) {
  const separator = value.includes(";") ? ";" : ",";
  return value
    .split(separator)
    .map(artist => artist.trim())
    .filter(Boolean);
}

function parseExplicit(value: string | undefined) {
  const text = value?.trim().toLowerCase();
  if (text === "true" || text === "yes" || text === "1") {
    return true;
  }
  if (text === "false" || text === "no" || text === "0") {
    return false;
  }
  return undefined;
}

export class CsvImportError extends Error {
  readonly code: "noHeader" | "noTitleColumn" | "empty";

  constructor(code: CsvImportError["code"], message: string) {
    super(message);
    this.name = "CsvImportError";
    this.code = code;
  }
}

/** True when the text starts with a header row the CSV parser understands. */
export function looksLikeCsv(content: string) {
  const delimiter = detectDelimiter(content);
  const header = parseCsvRows(content.split(/\r?\n/, 1)[0] ?? "", delimiter)[0];
  if (!header || header.length < 2) {
    return false;
  }
  const columns = detectColumns(header);
  return columns.title !== undefined && columns.artist !== undefined;
}

/** Reads a playlist export; `fallbackName` is used when no column names it. */
export function parseCsvPlaylist(
  content: string,
  fallbackName: string,
): ImportedPlaylist {
  const delimiter = detectDelimiter(content);
  const rows = parseCsvRows(content, delimiter);
  if (rows.length === 0) {
    throw new CsvImportError("empty", "The file is empty");
  }
  const [header, ...body] = rows;
  const columns = detectColumns(header);
  if (columns.title === undefined) {
    throw new CsvImportError(
      "noTitleColumn",
      `No title column among: ${header.join(", ")}`,
    );
  }

  const cell = (row: string[], column: Column) => {
    const index = columns[column];
    return index === undefined ? undefined : row[index]?.trim();
  };

  let name: string | undefined;
  const tracks: ImportedTrack[] = [];
  for (const row of body) {
    const title = cell(row, "title");
    if (!title) {
      continue;
    }
    name ??= cell(row, "playlist") || undefined;
    const isrc = cell(row, "isrc")?.toUpperCase();
    const uri = cell(row, "uri");
    tracks.push({
      title,
      artists: splitArtists(cell(row, "artist") ?? ""),
      album: cell(row, "album") || undefined,
      durationMs: parseDuration(
        cell(row, "durationMs"),
        columns.durationMs === undefined
          ? undefined
          : header[columns.durationMs],
      ),
      isrc: isrc && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc) ? isrc : undefined,
      explicit: parseExplicit(cell(row, "explicit")),
      sourceUri: uri
        ? /^[A-Za-z0-9]{22}$/.test(uri)
          ? `spotify:track:${uri}`
          : uri
        : undefined,
    });
  }
  if (tracks.length === 0) {
    throw new CsvImportError("empty", "The file contains no tracks");
  }
  return {name: name ?? fallbackName, source: "csv", tracks};
}
