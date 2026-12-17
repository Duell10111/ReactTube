import {useEffect, useRef} from "react";
import {Platform} from "react-native";
import {hideMessage} from "react-native-flash-message";

import {useNetworkStatus} from "@/context/NetworkContext";
import {useTranslation} from "@/localization";
import {navigationRef} from "@/navigation/navigationRef";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

let noticeVisible = false;
let playerExpanded = false;

/**
 * The expanded phone player calls this: the notice sits over the player's
 * top controls (subtitles, settings), and a played download needs no
 * explanation. While the player is expanded the notice is hidden and not
 * shown again; other flash messages are left alone.
 */
export function setOfflineNoticeCovered(expanded: boolean) {
  playerExpanded = expanded;
  if (expanded && noticeVisible) {
    noticeVisible = false;
    hideMessage();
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
      if (playerExpanded) {
        return;
      }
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
      return;
    }
    if (shownRef.current) {
      shownRef.current = false;
      if (noticeVisible) {
        noticeVisible = false;
        hideMessage();
      }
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
