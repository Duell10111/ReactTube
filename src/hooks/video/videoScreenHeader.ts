export interface PlayerSettings {
  ownOverlayEnabled?: boolean;
  vlcEnabled?: boolean;
}

/**
 * Whether the touch video screen uses the app's own overlay player. VLC has no
 * controls of its own, so it always runs under the overlay.
 */
export function isOverlayPlayerEnabled(settings: PlayerSettings): boolean {
  return Boolean(settings.ownOverlayEnabled || settings.vlcEnabled);
}
