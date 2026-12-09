import {DeviceType, deviceType} from "expo-device";
import * as ScreenOrientation from "expo-screen-orientation";
import {DeviceMotion} from "expo-sensors";
import {useCallback, useEffect, useRef, useState} from "react";
import {BackHandler, Platform, useWindowDimensions} from "react-native";

import {
  FULLSCREEN_FADE_MS,
  FULLSCREEN_ROTATION_TIMEOUT_MS,
  classifyDeviceOrientation,
  getPresentedFullscreen,
  getTabletPresentedFullscreen,
  getRotationFullscreenAction,
  type GravityVector,
  initialRotationState,
  smoothGravity,
  updateRotation,
} from "@/components/video/phone/phoneRotationModel";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("PLAYER_FULLSCREEN");

/**
 * Dense enough for the low-pass filter to react quickly, and only sampled
 * while the player is expanded.
 */
const MOTION_INTERVAL_MS = 50;

const isPhone = !Platform.isTV && deviceType !== DeviceType.TABLET;

interface PlayerFullscreenOptions {
  /**
   * Turning the phone opens and closes full screen, as on YouTube. Only for
   * the overlay player: the native controls bring their own full screen.
   */
  followRotation?: boolean;
  /**
   * Whether the player is expanded. The mini player never goes full screen
   * and does not follow the rotation; minimizing leaves full screen.
   */
  active?: boolean;
}

/**
 * Full screen of the phone/tablet overlay player.
 *
 * The player itself only grows to fill the screen; this hook handles what
 * belongs to the screen around it: the hardware back button leaves full
 * screen first, and a phone turns to landscape. The status bar and the
 * Android navigation bar are hidden declaratively by the watch view. On a
 * phone, the returned `fullscreen` follows the interface orientation so the
 * layout switches together with the turn rather than before it; on a tablet
 * it follows the fade of the details around the player. A tablet
 * keeps its orientation — it has room for a 16:9 player either way, and
 * forcing a rotation there would be surprising.
 */
export default function usePlayerFullscreen({
  followRotation = false,
  active = true,
}: PlayerFullscreenOptions = {}) {
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenRef = useRef(fullscreen);
  fullscreenRef.current = fullscreen;

  // The requested state for which the wait has run out: the rotation timeout
  // on a phone (`getPresentedFullscreen`), the fade on a tablet
  // (`getTabletPresentedFullscreen`). It starts settled, so a phone that is
  // already in landscape when the player opens does not show the full screen
  // layout.
  const [timedOutFor, setTimedOutFor] = useState(fullscreen);
  const {width, height} = useWindowDimensions();
  const presentedFullscreen = isPhone
    ? getPresentedFullscreen(
        fullscreen,
        width > height,
        timedOutFor === fullscreen,
      )
    : getTabletPresentedFullscreen(fullscreen, timedOutFor === fullscreen);

  useEffect(() => {
    const timer = setTimeout(
      () => setTimedOutFor(fullscreen),
      isPhone
        ? // Entering starts the turn only after the fade; see below.
          (fullscreen ? FULLSCREEN_FADE_MS : 0) + FULLSCREEN_ROTATION_TIMEOUT_MS
        : FULLSCREEN_FADE_MS,
    );
    return () => clearTimeout(timer);
  }, [fullscreen]);

  const toggleFullscreen = useCallback(
    () => setFullscreen(value => !value),
    [],
  );

  // A minimized player, for instance once a channel opened from an end card,
  // must not keep the landscape lock.
  useEffect(() => {
    if (!active) {
      setFullscreen(false);
    }
  }, [active]);

  useEffect(() => {
    if (!fullscreen) {
      return;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setFullscreen(false);
      return true;
    });
    return () => sub.remove();
  }, [fullscreen]);

  useEffect(() => {
    if (!fullscreen || !isPhone) {
      return;
    }
    // The lock in place before, usually the portrait lock of the home
    // screen. It is put back on leaving, so the rest of the app keeps it.
    const previousLock = ScreenOrientation.getOrientationLockAsync()
      .then(restorableLock, () => ScreenOrientation.OrientationLock.PORTRAIT_UP)
      .then(async lock => {
        // The watch view fades the details around the player out first, so
        // the still image iOS turns shows only the player on black.
        await new Promise(resolve => setTimeout(resolve, FULLSCREEN_FADE_MS));
        await ScreenOrientation.lockAsync(
          ScreenOrientation.OrientationLock.LANDSCAPE,
        );
        return lock;
      });
    previousLock.catch(LOGGER.warn);

    return () => {
      previousLock
        .then(lock => ScreenOrientation.lockAsync(lock))
        .catch(LOGGER.warn);
    };
  }, [fullscreen]);

  // The phone stays locked to portrait outside full screen (the home screen
  // holds that lock), so the interface never turns and reports no rotation.
  // Gravity still shows how the phone is held.
  useEffect(() => {
    if (!followRotation || !active || !isPhone) {
      return;
    }
    let listening = true;
    let subscription: {remove: () => void} | undefined;
    let rotation = initialRotationState;
    let gravity: GravityVector | undefined;

    DeviceMotion.isAvailableAsync()
      .then(available => {
        if (!available || !listening) {
          return;
        }
        DeviceMotion.setUpdateInterval(MOTION_INTERVAL_MS);
        subscription = DeviceMotion.addListener(measurement => {
          const sample = measurement.accelerationIncludingGravity;
          if (!sample) {
            return;
          }
          gravity = smoothGravity(gravity, sample);
          const result = updateRotation(
            rotation,
            classifyDeviceOrientation(gravity.x, gravity.y, gravity.z),
            Date.now(),
          );
          rotation = result.state;
          if (!result.changed) {
            return;
          }
          const action = getRotationFullscreenAction(
            result.changed,
            fullscreenRef.current,
          );
          if (action) {
            setFullscreen(action === "enter");
          }
        });
      })
      .catch(LOGGER.warn);

    return () => {
      listening = false;
      subscription?.remove();
    };
  }, [active, followRotation]);

  return {
    fullscreen: presentedFullscreen,
    /**
     * Full screen as the user asked for it. It changes before `fullscreen`
     * while a phone is still turning, which is when the watch view fades the
     * details around the player.
     */
    requestedFullscreen: fullscreen,
    setFullscreen,
    toggleFullscreen,
  };
}

/** `OTHER` and `UNKNOWN` cannot be passed back to `lockAsync`. */
function restorableLock(
  lock: ScreenOrientation.OrientationLock,
): ScreenOrientation.OrientationLock {
  if (
    lock === ScreenOrientation.OrientationLock.OTHER ||
    lock === ScreenOrientation.OrientationLock.UNKNOWN
  ) {
    return ScreenOrientation.OrientationLock.PORTRAIT_UP;
  }
  return lock;
}
