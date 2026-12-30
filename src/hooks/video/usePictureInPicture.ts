import {useEffect, useRef, useState} from "react";
import {DeviceEventEmitter, Platform} from "react-native";

/** Sent by the activity, see `plugins/android/withPictureInPicture.js`. */
const CHANGED_EVENT = "ReactTubePictureInPictureChanged";
/** Sent by the patched react-native-video for the button in the window. */
const PAUSED_EVENT = "RNVPictureInPicturePaused";

interface PictureInPictureChange {
  active: boolean;
  /** The window was closed instead of expanded back into the app. */
  closed: boolean;
}

/**
 * Whether the app is shown in Android's picture-in-picture window. There the
 * whole activity shrinks, so the player has to fill it on its own. Always
 * false on iOS, where the system shows only the video.
 */
export function usePictureInPicture(): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "android" || Platform.isTV) {
      return;
    }
    const subscription = DeviceEventEmitter.addListener(
      CHANGED_EVENT,
      (change: PictureInPictureChange) => setActive(change.active),
    );
    return () => subscription.remove();
  }, []);

  return active;
}

/**
 * Follows play and pause pressed in the picture-in-picture window. Closing the
 * window pauses as well: nothing would show that the video still plays.
 */
export function usePictureInPicturePause(
  onPausedChange: (paused: boolean) => void,
) {
  const handler = useRef(onPausedChange);
  handler.current = onPausedChange;

  useEffect(() => {
    if (Platform.OS !== "android" || Platform.isTV) {
      return;
    }
    const subscriptions = [
      DeviceEventEmitter.addListener(PAUSED_EVENT, (paused: boolean) =>
        handler.current(paused),
      ),
      DeviceEventEmitter.addListener(
        CHANGED_EVENT,
        (change: PictureInPictureChange) => {
          if (change.closed) {
            handler.current(true);
          }
        },
      ),
    ];
    return () => subscriptions.forEach(subscription => subscription.remove());
  }, []);
}
