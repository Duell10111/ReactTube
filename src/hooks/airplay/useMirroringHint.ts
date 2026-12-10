import {useEffect} from "react";
import {Alert} from "react-native";

import {useTranslation} from "@/localization";

/**
 * Stage 2 of the AirPlay fallback: the video stays on the phone, and screen
 * mirroring is the way to get it onto the TV. Mirroring cannot be started
 * from the app, so the user is told where to start it.
 *
 * @param show the guard's `showMirroringHint`
 * @param visible the player is on screen (not minimized), so the dialog has
 *   a context
 */
export function useMirroringHint(
  show: boolean,
  visible: boolean,
  onDismiss: () => void,
) {
  const {t} = useTranslation();

  useEffect(() => {
    if (!show || !visible) {
      return;
    }
    Alert.alert(
      t("video.player.airplay.mirroringHint.title"),
      t("video.player.airplay.mirroringHint.message"),
      [{text: t("common.close"), onPress: onDismiss}],
      {cancelable: true, onDismiss},
    );
    // The language is read when the dialog opens; switching it must not open
    // the dialog a second time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, visible, onDismiss]);
}
