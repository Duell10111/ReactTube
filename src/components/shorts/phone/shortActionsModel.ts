/**
 * Like count shown while the rating may have changed since the video info was
 * fetched. The fetched count already includes a like given before, so only
 * the difference to that rating is applied.
 */
export function getShortLikeCount(
  fetchedCount: number | undefined,
  likedWhenFetched: boolean,
  liked: boolean,
): number | undefined {
  if (fetchedCount === undefined) {
    return undefined;
  }

  return Math.max(
    0,
    fetchedCount + (liked ? 1 : 0) - (likedWhenFetched ? 1 : 0),
  );
}

/** The link the share action hands to the system share sheet. */
export function getShortShareUrl(videoId: string): string {
  return `https://www.youtube.com/shorts/${encodeURIComponent(videoId)}`;
}

/** Most of a short's width or height that filling the screen may cut off. */
const maxCoverCrop = 0.2;

/**
 * Whether a short fills the screen instead of fitting into it. A portrait
 * short on a taller phone loses a little at its sides, which is what the
 * YouTube app accepts to avoid bands above and below; a landscape short would
 * lose most of its picture, so it keeps fitting. On a viewport wider than the
 * short (a rotated tablet or phone), filling would scale it to the full width
 * and cut off its top and bottom, so it fits with bands at the sides instead.
 */
export function shouldShortFillScreen(
  video: {width?: number; height?: number} | undefined,
  viewport: {width: number; height: number},
): boolean {
  const {width, height} = video ?? {};
  if (!width || !height || viewport.width <= 0 || viewport.height <= 0) {
    return false;
  }

  const videoAspect = width / height;
  const viewportAspect = viewport.width / viewport.height;
  if (videoAspect >= 1) {
    return false;
  }

  // Cover cuts the sides of a wider video and the top and bottom of a
  // narrower one.
  const crop =
    videoAspect > viewportAspect
      ? 1 - viewportAspect / videoAspect
      : 1 - videoAspect / viewportAspect;
  return crop <= maxCoverCrop;
}

/**
 * Narrowest overlay that still fits the channel row, title and action rail.
 * A fitted short on a rotated phone is narrower than that, so the overlay
 * spills a little past the picture rather than squeezing its controls.
 */
const minOverlayWidth = 360;

/**
 * The horizontal band the overlay covers: the picture of a short that fits
 * with bands at its sides, otherwise the whole viewport.
 */
export function getShortOverlayFrame(
  video: {width?: number; height?: number} | undefined,
  viewport: {width: number; height: number},
  fill: boolean,
): {left: number; width: number} {
  const full = {left: 0, width: viewport.width};
  const {width, height} = video ?? {};
  if (fill || !width || !height || viewport.height <= 0) {
    return full;
  }

  const pictureWidth = (viewport.height * width) / height;
  const frameWidth = Math.min(
    viewport.width,
    Math.max(pictureWidth, minOverlayWidth),
  );
  return {left: (viewport.width - frameWidth) / 2, width: frameWidth};
}
