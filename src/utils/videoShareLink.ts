/** Before this the position is not worth asking about. */
const minShareStartSeconds = 5;

export interface ShareableVideo {
  id: string;
  /** A running stream has no position that means the same to someone else. */
  livestream?: boolean;
}

/** The start time a shared link can offer, if any. */
export function getShareStartSeconds(
  video: ShareableVideo,
  positionSeconds: number,
): number | undefined {
  if (
    video.livestream ||
    !Number.isFinite(positionSeconds) ||
    positionSeconds < minShareStartSeconds
  ) {
    return undefined;
  }
  return Math.floor(positionSeconds);
}

export function getVideoShareUrl(
  videoId: string,
  startSeconds?: number,
): string {
  const url = `https://youtu.be/${encodeURIComponent(videoId)}`;
  return startSeconds ? `${url}?t=${startSeconds}` : url;
}
