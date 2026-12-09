import {useEffect, useRef} from "react";
import {hideMessage} from "react-native-flash-message";

import {useNetworkStatus} from "@/context/NetworkContext";
import {useTranslation} from "@/localization";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

/**
 * Tells the user when the connection drops and when it returns. The offline
 * notice stays until the connection is back or the user dismisses it, so a
 * spinner that waits for the network is never left unexplained.
 */
export default function OfflineNotice() {
  const {offline} = useNetworkStatus();
  const {t} = useTranslation();
  const shownRef = useRef(false);

  useEffect(() => {
    if (offline) {
      shownRef.current = true;
      showMessage({
        type: "warning",
        message: t("network.offline.title"),
        description: t("network.offline.message"),
        autoHide: false,
        hideOnPress: true,
        icon: "warning",
      });
      return;
    }
    if (shownRef.current) {
      shownRef.current = false;
      hideMessage();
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
