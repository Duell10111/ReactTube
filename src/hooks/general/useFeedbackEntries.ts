import {useCallback, useEffect, useMemo, useState} from "react";
import {Alert} from "react-native";

import {useAccountContext} from "@/context/AccountContext";
import {useYoutubeTVContext} from "@/context/YoutubeContext";
import type {ElementData} from "@/extraction/Types";
import {
  type FeedbackEntry,
  getContextMenuPanel,
  getInlineFeedbackEntries,
  getPanelFeedbackEntries,
  isFeedbackProcessed,
} from "@/extraction/feedbackMenu";
import {useTranslation} from "@/localization";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {YTNodes} from "@/utils/Youtube";
import {notifyElementDismissed} from "@/utils/dismissedElements";

const LOGGER = Logger.extend("FEEDBACK");

/**
 * YouTube's own feedback for an element: "Not interested", "Don't recommend
 * channel", and "Remove from watch history". It belongs to the account, so it
 * goes through the TV session, the only signed-in one.
 */
export default function useFeedbackEntries(element: ElementData) {
  const youtube = useYoutubeTVContext();
  // Read from the session, so only a usable sign-in counts. `logged_in` is a
  // plain property and does not re-render; the account context does.
  useAccountContext();
  const signedIn = Boolean(youtube?.session.logged_in);
  const {t} = useTranslation();
  const inlineEntries = useMemo(
    () => (signedIn ? getInlineFeedbackEntries(element) : []),
    [element, signedIn],
  );
  const [loaded, setLoaded] = useState<{
    element: ElementData;
    entries: FeedbackEntry[];
  }>();

  useEffect(() => {
    const panel = signedIn ? getContextMenuPanel(element) : undefined;
    if (!panel || !youtube) {
      return;
    }

    let active = true;
    youtube.actions
      .execute("/get_panel", {...panel, client: "TV", parse: false})
      .then(response => {
        if (active) {
          setLoaded({
            element,
            entries: getPanelFeedbackEntries(response.data),
          });
        }
      })
      // The rest of the menu works without these entries.
      .catch(error => LOGGER.warn("Loading the context menu failed", error));

    return () => {
      active = false;
    };
  }, [element, signedIn, youtube]);

  const send = useCallback(
    async (entry: FeedbackEntry, onDone: () => void) => {
      try {
        if (!youtube) {
          throw new Error("No YouTube session");
        }
        const response = await new YTNodes.NavigationEndpoint({
          feedbackEndpoint: entry.endpoint,
        }).call(youtube.actions, {client: "TV", parse: false});
        if (!isFeedbackProcessed(response.data)) {
          throw new Error("YouTube did not process the feedback");
        }
        onDone();
        notifyElementDismissed(element);
        showMessage({
          type: "success",
          message: entry.successMessage ?? t("menu.feedbackSent"),
        });
      } catch (error) {
        LOGGER.warn("Sending feedback failed", error);
        showMessage({type: "warning", message: t("menu.feedbackError")});
      }
    },
    [element, t, youtube],
  );

  const sendFeedback = useCallback(
    (entry: FeedbackEntry, onDone: () => void) => {
      if (!entry.confirmation) {
        send(entry, onDone);
        return;
      }
      Alert.alert(entry.text, entry.confirmation.message, [
        {text: t("common.cancel"), style: "cancel"},
        {
          text: t("common.continue"),
          style: "destructive",
          onPress: () => {
            send(entry, onDone);
          },
        },
      ]);
    },
    [send, t],
  );

  const feedbackEntries =
    loaded?.element === element ? loaded.entries : inlineEntries;

  return {feedbackEntries, sendFeedback};
}
