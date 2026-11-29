import {
  type MusicLyrics,
  findLyricsBrowseId,
  parseTimedLyricsPage,
} from "./Lyrics";

/**
 * Synced lyrics are only served to the YouTube Music Android app, and youtubei.js
 * neither parses them nor accepts a current ANDROID_MUSIC version (its bundled
 * 5.x version is rejected with HTTP 400). The two requests are therefore sent
 * directly. They need no sign-in, so no account cookies are attached.
 */
const ANDROID_MUSIC_VERSION = "8.47.54";
const ANDROID_MUSIC_USER_AGENT = `com.google.android.apps.youtube.music/${ANDROID_MUSIC_VERSION} (Linux; U; Android 14) gzip`;
const ENDPOINT = "https://music.youtube.com/youtubei/v1";
const REQUEST_TIMEOUT_MS = 10_000;

export interface TimedLyricsSession {
  visitorData?: string;
  hl?: string;
  gl?: string;
}

async function post(
  path: "next" | "browse",
  session: TimedLyricsSession,
  body: Record<string, unknown>,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${ENDPOINT}/${path}?prettyPrint=false`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": ANDROID_MUSIC_USER_AGENT,
        "X-YouTube-Client-Name": "21",
        "X-YouTube-Client-Version": ANDROID_MUSIC_VERSION,
        ...(session.visitorData
          ? {"X-Goog-Visitor-Id": session.visitorData}
          : {}),
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "ANDROID_MUSIC",
            clientVersion: ANDROID_MUSIC_VERSION,
            androidSdkVersion: 34,
            osName: "Android",
            osVersion: "14",
            hl: session.hl ?? "en",
            gl: session.gl ?? "US",
            visitorData: session.visitorData,
          },
        },
        ...body,
      }),
    });
    if (!response.ok) {
      throw new Error(`ANDROID_MUSIC /${path} failed: HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Loads the lyrics the Android app sees. Resolves undefined when the track has
 * no lyrics tab or the page holds no lines; callers then fall back to the web
 * client, which also decides whether the track has lyrics at all.
 */
export async function fetchTimedLyrics(
  videoId: string,
  session: TimedLyricsSession,
): Promise<MusicLyrics | undefined> {
  const next = await post("next", session, {videoId});
  const browseId = findLyricsBrowseId(next);
  if (!browseId) {
    return undefined;
  }
  return parseTimedLyricsPage(await post("browse", session, {browseId}));
}
