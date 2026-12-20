import {useEffect, useRef} from "react";
import {Platform} from "react-native";
import {hideMessage} from "react-native-flash-message";

import {useNetworkStatus} from "@/context/NetworkContext";
import {useTranslation} from "@/localization";
import {navigationRef} from "@/navigation/navigationRef";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

let noticeVisible = false;
let playerExpanded = false;
/** The expanded player hid the notice or held it back; it returns after. */
let noticePending = false;
/** Shows the offline notice; set only while the app is offline. */
let showOfflineNotice: (() => void) | undefined;

/**
 * The expanded phone player calls this: the notice sits over the player's
 * top controls (subtitles, settings), and a played download needs no
 * explanation. While the player is expanded the notice is hidden; once the
 * player is collapsed or closed it returns if the app is still offline.
 * A notice the user dismissed stays dismissed, and other flash messages are
 * left alone.
 */
export function setOfflineNoticeCovered(expanded: boolean) {
  playerExpanded = expanded;
  if (expanded) {
    if (noticeVisible) {
      noticeVisible = false;
      noticePending = true;
      hideMessage();
    }
    return;
  }
  if (noticePending) {
    noticePending = false;
    showOfflineNotice?.();
  }
}

/**
 * Tells the user when the connection drops and when it returns. The offline
 * notice stays until the connection is back or the user dismisses it, so a
 * spinner that waits for the network is never left unexplained. The expanded
 * player is the exception, see `setOfflineNoticeCovered`.
 */
export default function OfflineNotice() {
  const {offline} = useNetworkStatus();
  const {t} = useTranslation();
  const shownRef = useRef(false);

  useEffect(() => {
    if (offline) {
      shownRef.current = true;
      showOfflineNotice = () => {
        noticeVisible = true;
        showMessage({
          type: "warning",
          message: t("network.offline.title"),
          description: t(
            Platform.isTV
              ? "network.offline.message"
              : "network.offline.messageDownloads",
          ),
          autoHide: false,
          hideOnPress: true,
          onHide: () => {
            noticeVisible = false;
          },
          icon: "warning",
          // Touch devices keep their downloads in a tab; the notice leads there.
          onPress: Platform.isTV
            ? undefined
            : () => {
                if (navigationRef.isReady()) {
                  // @ts-ignore The tab route is nested in the root "Home" route.
                  navigationRef.navigate("Home", {screen: "Download"});
                }
              },
        });
      };
      if (playerExpanded) {
        noticePending = true;
        return;
      }
      showOfflineNotice();
      return;
    }
    showOfflineNotice = undefined;
    noticePending = false;
    if (shownRef.current) {
      shownRef.current = false;
      // The toast replaces the notice in place. A `hideMessage()` first would
      // start a hide animation whose completion, cut short by the new message,
      // still clears it, so the toast never showed.
      noticeVisible = false;
      showMessage({
        type: "success",
        message: t("network.online.title"),
        duration: 2_000,
      });
    }
    // The language does not change while the notice is shown often enough to
    // re-announce it; only the connection state drives the notice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline]);

  return null;
}
