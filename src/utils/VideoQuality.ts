/**
 * Fixed video quality ("1080p" instead of automatic), as in YouTube's own
 * quality menu.
 *
 * AVPlayer offers no way to pin an HLS variant: `preferredPeakBitRate` and
 * `preferredMaximumResolution` are only upper bounds, and the adaptive logic
 * still drops below them on a slow connection. The only reliable pin is a
 * manifest that contains nothing else, so the master playlist is reduced to
 * the chosen tier before it reaches the player. SABR and VLC already play a
 * single format; for them the quality is an upper bound on that choice.
 *
 * The tier is the YouTube quality label, not the raw pixel height: portrait
 * shorts (1080x1920) and letterboxed films (3840x1608) keep the label YouTube
 * shows for them.
 */
import {qualityTierHeight} from "./PlaybackSize.ts";

import type {AppSettings} from "@/context/AppDataContext";

/** Tiers offered in the menus, highest first. */
export const VIDEO_QUALITY_HEIGHTS = [2160, 1440, 1080, 720, 480, 360] as const;

export type FixedVideoQuality = (typeof VIDEO_QUALITY_HEIGHTS)[number];
export type VideoQuality = "auto" | FixedVideoQuality;

export const videoQualityOptions: readonly VideoQuality[] = [
  "auto",
  ...VIDEO_QUALITY_HEIGHTS,
];

type VideoQualitySettings = Pick<AppSettings, "videoQuality">;

/** The stored quality; unknown or missing values mean automatic. */
export function parseVideoQuality(
  settings: VideoQualitySettings,
): VideoQuality {
  const stored = settings.videoQuality;
  return (VIDEO_QUALITY_HEIGHTS as readonly number[]).includes(stored as number)
    ? (stored as FixedVideoQuality)
    : "auto";
}

/** The pinned tier, or `undefined` for automatic quality. */
export function fixedVideoHeight(
  settings: VideoQualitySettings,
): FixedVideoQuality | undefined {
  const quality = parseVideoQuality(settings);
  return quality === "auto" ? undefined : quality;
}

/** The quality tier of a stream with the given frame size. */
export function streamQualityTier(width?: number, height?: number): number {
  if (!height) return 0;
  if (!width) return height;
  return qualityTierHeight({width, height});
}

/**
 * The tier that plays for a wanted quality: the wanted one when the video has
 * it, otherwise the next lower one, and the lowest tier if the video only has
 * higher ones.
 */
export function pickQualityTier(
  available: readonly number[],
  wanted: number,
): number | undefined {
  const tiers = [...new Set(available.filter(tier => tier > 0))].sort(
    (a, b) => b - a,
  );
  return tiers.find(tier => tier <= wanted) ?? tiers[tiers.length - 1];
}

/** Whether a stream fits under a wanted quality (no wanted quality: always). */
export function fitsVideoQuality(
  stream: {width?: number; height?: number},
  wanted?: number,
): boolean {
  return !wanted || streamQualityTier(stream.width, stream.height) <= wanted;
}

/**
 * The quality tiers a video offers, from its stream formats, highest first.
 * Formats without a picture (audio-only) or a size are skipped.
 */
export function availableQualityTiers(
  formats: readonly {has_video?: boolean; width?: number; height?: number}[],
): number[] {
  const tiers = formats
    .filter(format => format.has_video !== false)
    .map(format => streamQualityTier(format.width, format.height))
    .filter(tier => tier > 0);
  return [...new Set(tiers)].sort((a, b) => b - a);
}

/**
 * The menu options for the video in the player: automatic plus the tiers the
 * video has, so a 1080p video does not offer 4K. Without known tiers (still
 * loading, or no sizes in the formats) every option stays.
 */
export function videoQualityOptionsFor(
  available?: readonly number[],
): readonly VideoQuality[] {
  const offered = VIDEO_QUALITY_HEIGHTS.filter(tier =>
    available?.includes(tier),
  );
  return offered.length > 0 ? ["auto", ...offered] : videoQualityOptions;
}

/**
 * The option to mark as selected in a filtered menu. A saved 4K preference on
 * a 1080p video plays 1080p (see `pickQualityTier`), so 1080p is marked.
 */
export function selectedVideoQualityOption(
  quality: VideoQuality,
  options: readonly VideoQuality[],
): VideoQuality {
  if (quality === "auto" || options.includes(quality)) return quality;
  const tiers = options.filter(
    (option): option is FixedVideoQuality => option !== "auto",
  );
  return (pickQualityTier(tiers, quality) as FixedVideoQuality) ?? quality;
}

interface MasterVariant {
  /** Index of the `#EXT-X-STREAM-INF` line. */
  infoLine: number;
  /** Index of the URI line that belongs to it. */
  uriLine: number;
  tier: number;
}

function parseVariants(lines: readonly string[]): MasterVariant[] {
  const variants: MasterVariant[] = [];
  lines.forEach((line, index) => {
    if (!line.startsWith("#EXT-X-STREAM-INF")) return;
    let uriLine = index + 1;
    while (
      uriLine < lines.length &&
      (lines[uriLine].trim() === "" || lines[uriLine].startsWith("#"))
    ) {
      uriLine++;
    }
    const resolution = /RESOLUTION=(\d+)x(\d+)/.exec(line);
    variants.push({
      infoLine: index,
      uriLine,
      tier: resolution
        ? streamQualityTier(Number(resolution[1]), Number(resolution[2]))
        : 0,
    });
  });
  return variants;
}

/**
 * Reduces an HLS master playlist to the variants of one quality tier.
 *
 * Audio and subtitle renditions (`#EXT-X-MEDIA`) and I-frame playlists stay:
 * they do not change the picture quality, and dropping them would cost the
 * language menu and the scrubbing previews.
 *
 * @returns The playlist unchanged (`tier` undefined) when no variant carries
 *   a resolution — there is nothing to pin against then.
 */
export function pinHlsMasterToQuality(
  master: string,
  wanted: number,
): {master: string; tier?: number; variants: number} {
  const lines = master.split("\n");
  const variants = parseVariants(lines);
  const tier = pickQualityTier(
    variants.map(variant => variant.tier),
    wanted,
  );
  if (tier === undefined) {
    return {master, variants: variants.length};
  }

  const dropped = new Set<number>();
  let kept = 0;
  for (const variant of variants) {
    if (variant.tier === tier) {
      kept++;
      continue;
    }
    dropped.add(variant.infoLine);
    dropped.add(variant.uriLine);
  }

  return {
    master: lines.filter((_, index) => !dropped.has(index)).join("\n"),
    tier,
    variants: kept,
  };
}

/**
 * Makes the URIs of a remote master absolute, so it still resolves once it is
 * handed to the player as a `data:` URI without a base.
 */
export function absolutizeHlsMaster(master: string, baseUrl: string): string {
  const base = baseUrl.split("?")[0].replace(/[^/]*$/, "");
  const absolute = (uri: string) =>
    /^[a-z][a-z0-9+.-]*:/i.test(uri) ? uri : base + uri.replace(/^\.?\//, "");
  return master
    .split("\n")
    .map(line => {
      if (line.startsWith("#")) {
        return line.replace(
          /URI="([^"]+)"/,
          (_, uri) => `URI="${absolute(uri)}"`,
        );
      }
      return line.trim() === "" ? line : absolute(line.trim());
    })
    .join("\n");
}

export type DataUriEncoding = "percent" | "base64";

/**
 * The player source for a master playlist, as the generated HLS uses it.
 *
 * AVFoundation takes the percent-encoded form. Android needs base64: media3's
 * `DataSchemeDataSource` decodes the URI before it splits header and payload
 * at ",", so every encoded comma of the playlist (`CODECS`, `EXT-X-MEDIA`
 * attributes) makes it reject the URI as "Unexpected URI format". The base64
 * alphabet has neither commas nor percent signs.
 */
export function hlsMasterDataUri(
  master: string,
  encoding: DataUriEncoding = "percent",
): string {
  if (encoding === "base64") {
    return `data:application/vnd.apple.mpegurl;base64,${utf8Base64(master)}`;
  }
  return `data:application/vnd.apple.mpegurl,${encodeURIComponent(master)}`;
}

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 of the UTF-8 bytes; track names can contain non-ASCII letters. */
function utf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += BASE64_ALPHABET[(triple >> 18) & 63];
    out += BASE64_ALPHABET[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_ALPHABET[(triple >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? BASE64_ALPHABET[triple & 63] : "=";
  }
  return out;
}

/**
 * Loads YouTube's own HLS master and pins it to the wanted quality.
 *
 * @param encoding - The form the platform's player accepts, see
 *   `hlsMasterDataUri`.
 * @returns A `data:` URI with only the chosen tier, or `undefined` when the
 *   manifest cannot be loaded or offers nothing to pin — the caller then keeps
 *   the original URL and the player stays adaptive.
 */
export async function pinRemoteHlsMaster(
  url: string,
  wanted: number,
  encoding: DataUriEncoding,
  signal?: AbortSignal,
): Promise<{uri: string; tier: number} | undefined> {
  const response = await fetch(url, {signal});
  if (!response.ok) return undefined;
  const text = await response.text();
  if (!text.startsWith("#EXTM3U")) return undefined;
  const pinned = pinHlsMasterToQuality(text, wanted);
  if (pinned.tier === undefined || pinned.variants === 0) return undefined;
  return {
    uri: hlsMasterDataUri(absolutizeHlsMaster(pinned.master, url), encoding),
    tier: pinned.tier,
  };
}

/**
 * Translation key and values for a quality option's label.
 *
 * @param options.short - The compact form for a row value next to its label
 *   (settings row, player sheet subtitle). The long automatic label pushed the
 *   row label out on phones.
 */
export function videoQualityLabel(
  quality: VideoQuality,
  options?: {short?: boolean},
): {
  key:
    | "settings.videoQuality.auto"
    | "settings.videoQuality.autoShort"
    | "settings.videoQuality.tier"
    | "settings.videoQuality.uhd";
  values?: {height: number};
} {
  if (quality === "auto") {
    return {
      key: options?.short
        ? "settings.videoQuality.autoShort"
        : "settings.videoQuality.auto",
    };
  }
  return {
    key:
      quality >= 2160
        ? "settings.videoQuality.uhd"
        : "settings.videoQuality.tier",
    values: {height: quality},
  };
}
