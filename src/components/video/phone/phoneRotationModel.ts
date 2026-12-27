/**
 * How the phone is physically held, read from gravity, and what that means
 * for full screen. Kept free of React Native so it can be tested on its own.
 *
 * The orientation APIs cannot be used for this: while the app is locked to
 * portrait, both iOS and Android report the orientation of the interface,
 * which never changes. Gravity reports the device itself.
 */

export type DeviceOrientation = "portrait" | "landscape";

/**
 * Below 30° from upright counts as portrait, above 60° as landscape. The band
 * in between keeps the previous reading, so a phone held at an angle does not
 * flip back and forth.
 */
const PORTRAIT_MAX_DEGREES = 30;
const LANDSCAPE_MIN_DEGREES = 60;

/**
 * Lying nearly flat, gravity points through the screen and says nothing about
 * how the phone is turned. The share of gravity left in the screen plane has
 * to be at least this large: 0.35 allows tilting the phone back by about 70°,
 * as when watching on the sofa, close to what the system rotation accepts.
 */
const MIN_PLANAR_SHARE = 0.35;

/**
 * How long a new reading has to hold before it counts. The smoothing below
 * already removes most jitter, so this only has to reject a swing.
 */
export const ROTATION_SETTLE_MS = 250;

/**
 * Weight of a new sample in the low-pass filter. The accelerometer reports
 * gravity plus the movement of the hand, which spikes while the phone is
 * turned or carried. At the 50 ms sample interval of the player this gives a
 * time constant of about 120 ms.
 */
export const GRAVITY_SMOOTHING = 0.3;

export interface GravityVector {
  x: number;
  y: number;
  z: number;
}

/** Low-pass filters gravity samples; the first sample is taken as it is. */
export function smoothGravity(
  previous: GravityVector | undefined,
  sample: GravityVector,
): GravityVector {
  if (!previous) {
    return sample;
  }
  return {
    x: previous.x + GRAVITY_SMOOTHING * (sample.x - previous.x),
    y: previous.y + GRAVITY_SMOOTHING * (sample.y - previous.y),
    z: previous.z + GRAVITY_SMOOTHING * (sample.z - previous.z),
  };
}

/**
 * Classifies a gravity sample. Only magnitudes are used: the sign conventions
 * differ between iOS and Android, and left versus right or upside down do not
 * matter here.
 */
export function classifyDeviceOrientation(
  x: number,
  y: number,
  z: number,
): DeviceOrientation | undefined {
  const planar = Math.hypot(x, y);
  const total = Math.hypot(x, y, z);
  if (!(total > 0) || planar / total < MIN_PLANAR_SHARE) {
    return undefined;
  }
  const degreesFromUpright =
    (Math.atan2(Math.abs(x), Math.abs(y)) * 180) / Math.PI;
  if (degreesFromUpright <= PORTRAIT_MAX_DEGREES) {
    return "portrait";
  }
  if (degreesFromUpright >= LANDSCAPE_MIN_DEGREES) {
    return "landscape";
  }
  return undefined;
}

export interface RotationState {
  /** The settled orientation; missing until the first one has settled. */
  settled?: DeviceOrientation;
  candidate?: DeviceOrientation;
  candidateSince?: number;
}

export const initialRotationState: RotationState = {};

/**
 * Feeds one classified sample in. A change is reported once, after the new
 * orientation held for `ROTATION_SETTLE_MS`, so a phone swung through
 * landscape on its way to a table does not open full screen.
 */
export function updateRotation(
  state: RotationState,
  sample: DeviceOrientation | undefined,
  now: number,
): {
  state: RotationState;
  changed?: {from?: DeviceOrientation; to: DeviceOrientation};
} {
  if (sample === undefined) {
    // Flat or in between: a pending candidate stays pending.
    return {state};
  }
  if (sample === state.settled) {
    // Back where it was: the candidate was only a swing.
    return {state: {settled: state.settled}};
  }
  if (sample !== state.candidate || state.candidateSince === undefined) {
    return {state: {...state, candidate: sample, candidateSince: now}};
  }
  if (now - state.candidateSince < ROTATION_SETTLE_MS) {
    return {state};
  }
  return {
    state: {settled: sample},
    changed: {from: state.settled, to: sample},
  };
}

/**
 * The state to continue with after the app was away, e.g. with the screen
 * locked. The settled orientation is kept, so a phone locked in landscape and
 * unlocked upright counts as turned. A pending candidate is dropped: its time
 * would include the time away and settle on the first sample.
 */
export function resumeRotation(state: RotationState): RotationState {
  return {settled: state.settled};
}

/**
 * YouTube's rule: turning the phone to landscape opens full screen, turning
 * it back to portrait closes it. Only an actual turn counts, never the
 * orientation the phone already had: after the full screen button was used,
 * the player follows the button until the phone is turned again. The first
 * reading after opening the video is no turn either.
 */
export function getRotationFullscreenAction(
  change: {from?: DeviceOrientation; to: DeviceOrientation},
  fullscreen: boolean,
): "enter" | "exit" | undefined {
  if (change.from === undefined) {
    return undefined;
  }
  if (change.to === "landscape" && !fullscreen) {
    return "enter";
  }
  if (change.to === "portrait" && fullscreen) {
    return "exit";
  }
  return undefined;
}

/**
 * How long the full screen layout waits for the interface to turn. The
 * rotation normally arrives within a few hundred milliseconds; the timeout
 * only keeps the layout from getting stuck when an orientation lock fails.
 */
export const FULLSCREEN_ROTATION_TIMEOUT_MS = 1000;

/**
 * How long the details around the player fade out before the interface turns
 * to full screen. iOS turns a still image of the screen as it was, so without
 * the fade the portrait watch page shows up sideways until the full screen
 * layout has been drawn.
 */
export const FULLSCREEN_FADE_MS = 150;

/** How long the player takes to grow into, or shrink out of, full screen. */
export const FULLSCREEN_RESIZE_MS = 250;

/**
 * Whether a phone shows the full screen layout.
 *
 * Full screen on a phone is two steps: the layout grows the player and the
 * orientation lock turns the interface. Switching the layout right away shows
 * the full screen player squeezed into portrait for a moment before the turn,
 * and leaving shows the portrait watch page stretched across landscape. So the
 * layout follows the interface: it enters once the window is landscape and
 * leaves once it is portrait again, or when the turn takes too long
 * (`timedOut`).
 */
export function getPresentedFullscreen(
  requested: boolean,
  landscape: boolean,
  timedOut: boolean,
): boolean {
  if (requested) {
    return landscape || timedOut;
  }
  return landscape && !timedOut;
}

/**
 * Whether a tablet shows the full screen layout. A tablet does not turn, but
 * switching the layout at once cut the details away mid-fade, so entering
 * waits for the fade (`faded`); leaving switches back at once and the details
 * fade in around the shrinking player.
 */
export function getTabletPresentedFullscreen(
  requested: boolean,
  faded: boolean,
): boolean {
  return requested && faded;
}
