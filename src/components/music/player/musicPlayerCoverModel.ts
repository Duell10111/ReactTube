export interface CoverSize {
  width: number;
  height: number;
}

/** Thumbnails without usable dimensions are drawn as square album art. */
export function getCoverAspectRatio(
  thumbnail: {width?: number; height?: number} | undefined,
): number {
  const width = thumbnail?.width ?? 0;
  const height = thumbnail?.height ?? 0;
  return width > 0 && height > 0 ? width / height : 1;
}

/**
 * Largest size with the cover's aspect ratio that fits the area left between
 * the mode picker and the controls. Sizing the image itself (instead of letting
 * `contain` letterbox it in the area) keeps rounded corners on the visible art
 * and the surrounding padding as real distance to the neighbours.
 */
export function fitCover(
  area: CoverSize,
  aspectRatio: number,
): CoverSize | undefined {
  if (!(area.width > 0) || !(area.height > 0) || !(aspectRatio > 0)) {
    return undefined;
  }
  const width = Math.min(area.width, area.height * aspectRatio);
  return {width, height: width / aspectRatio};
}
