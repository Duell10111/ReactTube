import {useCallback, useEffect, useState} from "react";
import {AppState} from "react-native";

import {useAccountContext} from "@/context/AccountContext";
import {useAppData} from "@/context/AppDataContext";
import {useTranslation} from "@/localization";
import {
  disableNewVideoNotifications,
  enableNewVideoNotifications,
  getNewVideoNotificationStatus,
  type NewVideoNotificationStatus,
} from "@/notifications/newVideoNotifications";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

const LOGGER = Logger.extend("NEW_VIDEOS");

type Problem = Exclude<NewVideoNotificationStatus, "ready"> | "signedOut";

export default function useNewVideoNotificationSettings() {
  const {appSettings, updateSettings} = useAppData();
  const {loginData} = useAccountContext();
  const {t} = useTranslation();
  const [status, setStatus] = useState<NewVideoNotificationStatus>("ready");
  // A refused request leaves the switch off, but still needs an explanation.
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const enabled = !!appSettings.newVideoNotificationsEnabled;
  const signedIn = (loginData.accounts?.length ?? 0) > 0;

  useEffect(() => {
    const update = () => {
      getNewVideoNotificationStatus()
        .then(next => {
          setStatus(next);
          if (next !== "denied") {
            setRefused(false);
          }
        })
        .catch(error => LOGGER.warn("Reading the status failed: ", error));
    };
    update();
    // The user may come back from the system settings.
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") {
        update();
      }
    });
    return () => subscription.remove();
  }, [enabled]);

  const setEnabled = useCallback(
    async (next: boolean) => {
      setBusy(true);
      try {
        if (!next) {
          updateSettings({newVideoNotificationsEnabled: false});
          await disableNewVideoNotifications();
        } else if (signedIn) {
          const granted = await enableNewVideoNotifications();
          setRefused(!granted);
          updateSettings({newVideoNotificationsEnabled: granted});
        }
      } catch (error) {
        LOGGER.warn("Changing the notifications failed: ", error);
        showMessage({
          type: "danger",
          message: t("settings.newVideos.failed"),
        });
      } finally {
        setBusy(false);
      }
    },
    [signedIn, t, updateSettings],
  );

  let problem: Problem | undefined;
  if (!signedIn) {
    problem = "signedOut";
  } else if (refused) {
    problem = "denied";
  } else if (enabled && status !== "ready") {
    problem = status;
  }

  return {enabled, busy, setEnabled, problem};
}
