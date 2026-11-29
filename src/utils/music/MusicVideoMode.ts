/**
 * YouTube Music marks every track with the kind of video behind it:
 * - `MUSIC_VIDEO_TYPE_ATV`: an "art track", audio over a still cover image.
 * - `MUSIC_VIDEO_TYPE_OMV`: an official music video.
 * - `MUSIC_VIDEO_TYPE_UGC`: a user-uploaded video, e.g. a live recording.
 * Other values (podcast episodes, uploads, ...) are treated as audio-only.
 */
const VIDEO_TYPES: ReadonlySet<string> = new Set([
  "MUSIC_VIDEO_TYPE_OMV",
  "MUSIC_VIDEO_TYPE_UGC",
]);

/**
 * Whether the track itself is a video worth showing. Its audio stream then
 * belongs to the very same video id, so switching between song and video keeps
 * the position exactly. Songs get their video from a search instead.
 */
export function hasMusicVideo(musicVideoType: string | undefined): boolean {
  return musicVideoType !== undefined && VIDEO_TYPES.has(musicVideoType);
}

export type MusicPlaybackOwner = "audio" | "video";

/**
 * Where playback continues when the video surface releases a track: only the
 * track that is still selected resumes as audio. A release caused by a track
 * change must not restart the previous track.
 */
export function shouldResumeAudioAfterVideo(
  releasedTrackId: string,
  selectedTrackId: string | undefined,
): boolean {
  return releasedTrackId === selectedTrackId;
}

/**
 * A song and its separately found video are not equally long. The other
 * rendition continues at the same second, but a second before its end at most,
 * so switching near the end does not end the track at once.
 */
export function clampPlaybackPosition(
  seconds: number,
  durationSeconds: number | undefined,
): number {
  const position = Math.max(0, seconds);
  return durationSeconds && durationSeconds > 1
    ? Math.min(position, durationSeconds - 1)
    : position;
}
