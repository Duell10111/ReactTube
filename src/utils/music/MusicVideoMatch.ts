/**
 * Finds the official music video of a song among YouTube Music video search
 * results. Signed-out requests never carry YouTube Music's own song/video
 * counterpart, so the match is made from title, artist, video type and
 * duration. It errs on the side of "no video": a wrong video is worse than a
 * disabled Video button.
 */

export interface SongReference {
  id: string;
  title: string;
  artist?: string;
  durationSeconds?: number;
}

export interface MusicVideoCandidate {
  id: string;
  title: string;
  artists: string[];
  durationSeconds?: number;
  musicVideoType?: string;
}

/**
 * Words that mark another rendition of the song. A candidate containing one is
 * only accepted when the song title contains it too (e.g. a live recording).
 */
const VARIANT_WORDS = [
  "8d",
  "acapella",
  "acoustic",
  "audio",
  "bootleg",
  "cover",
  "edit",
  "instrumental",
  "karaoke",
  "letra",
  "live",
  "lyric",
  "lyrics",
  "mashup",
  "mix",
  "nightcore",
  "piano",
  "reaction",
  "remix",
  "reverb",
  "slowed",
  "sped",
  "tutorial",
  "visualiser",
  "visualizer",
];

/** Allowed difference between song and video, at least this many seconds… */
const MIN_DURATION_TOLERANCE_SECONDS = 30;
/** …or this share of the song length. Longer intros would break the position. */
const DURATION_TOLERANCE_SHARE = 0.2;

export function normalizeMusicText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Artist names without YouTube's channel suffixes. */
function normalizeArtist(artist: string): string {
  return normalizeMusicText(
    artist.replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, ""),
  );
}

/** The individual artists of a credit like "Luis Fonsi & Daddy Yankee". */
function splitArtists(artist: string): string[] {
  return artist
    .split(/\s*(?:,|&|\/|\bx\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\band\b)\s*/i)
    .map(normalizeArtist)
    .filter(Boolean);
}

/** Title without bracketed additions and featured artists. */
function coreTitle(title: string): string {
  return normalizeMusicText(
    title
      .replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, " ")
      .replace(/\s(?:feat\.?|ft\.?|featuring)\s.*$/i, " "),
  );
}

/**
 * Core titles a candidate may stand for. Uploads are often titled
 * "Artist - Title", so the part after the dash counts as well when the part
 * before it names one of the song's artists.
 */
function candidateCoreTitles(title: string, songArtists: string[]): string[] {
  const titles = [coreTitle(title)];
  const dash = title.indexOf(" - ");
  if (dash > 0) {
    const before = splitArtists(title.slice(0, dash));
    if (before.some(name => songArtists.includes(name))) {
      titles.push(coreTitle(title.slice(dash + 3)));
    }
  }
  return titles;
}

function containsWord(text: string, word: string): boolean {
  return ` ${text} `.includes(` ${word} `);
}

function isOtherRendition(candidateTitle: string, songTitle: string): boolean {
  const candidate = normalizeMusicText(candidateTitle);
  const song = normalizeMusicText(songTitle);
  return VARIANT_WORDS.some(
    word => containsWord(candidate, word) && !containsWord(song, word),
  );
}

function durationsMatch(song?: number, video?: number): boolean {
  if (!song || !video) {
    return true;
  }
  const tolerance = Math.max(
    MIN_DURATION_TOLERANCE_SECONDS,
    song * DURATION_TOLERANCE_SHARE,
  );
  return Math.abs(song - video) <= tolerance;
}

export function isMusicVideoMatch(
  song: SongReference,
  candidate: MusicVideoCandidate,
): boolean {
  if (
    candidate.id === song.id ||
    candidate.musicVideoType !== "MUSIC_VIDEO_TYPE_OMV"
  ) {
    return false;
  }

  const songArtists = song.artist ? splitArtists(song.artist) : [];
  const candidateArtists = candidate.artists.flatMap(splitArtists);
  if (
    songArtists.length === 0 ||
    !candidateArtists.some(name => songArtists.includes(name))
  ) {
    return false;
  }

  const songTitle = coreTitle(song.title);
  return (
    songTitle !== "" &&
    candidateCoreTitles(candidate.title, songArtists).includes(songTitle) &&
    !isOtherRendition(candidate.title, song.title) &&
    durationsMatch(song.durationSeconds, candidate.durationSeconds)
  );
}

/** The first acceptable candidate in search order, which is relevance order. */
export function pickMusicVideo(
  song: SongReference,
  candidates: readonly MusicVideoCandidate[],
): MusicVideoCandidate | undefined {
  return candidates.find(candidate => isMusicVideoMatch(song, candidate));
}

/** The search text YouTube Music answers best for "this song's video". */
export function musicVideoSearchQuery(song: SongReference): string {
  return [song.title, song.artist?.replace(/\s*-\s*topic$/i, "")]
    .filter(Boolean)
    .join(" ");
}

/** The fields of a youtubei.js search row that the match needs. */
export interface SearchItemLike {
  type?: string;
  item_type?: string;
  id?: string;
  title?: unknown;
  authors?: {name?: string}[];
  artists?: {name?: string}[];
  duration?: {seconds?: number};
  overlay?: {content?: {endpoint?: {payload?: unknown}}};
}

function musicVideoTypeOf(item: SearchItemLike): string | undefined {
  const payload = item.overlay?.content?.endpoint?.payload as
    | {
        watchEndpointMusicSupportedConfigs?: {
          watchEndpointMusicConfig?: {musicVideoType?: string};
        };
      }
    | undefined;
  return payload?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig
    ?.musicVideoType;
}

/** Video rows of a YouTube Music search, in result order. */
export function toMusicVideoCandidates(
  items: readonly SearchItemLike[],
): MusicVideoCandidate[] {
  return items.flatMap(item => {
    if (
      item.type !== "MusicResponsiveListItem" ||
      item.item_type !== "video" ||
      !item.id
    ) {
      return [];
    }
    const artists = (item.authors ?? item.artists ?? [])
      .map(artist => artist.name)
      .filter((name): name is string => Boolean(name));
    return [
      {
        id: item.id,
        title: String(item.title ?? ""),
        artists,
        durationSeconds: item.duration?.seconds,
        musicVideoType: musicVideoTypeOf(item),
      },
    ];
  });
}
