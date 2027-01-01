import {useCallback, useEffect, useState} from "react";
import {Alert} from "react-native";

import {useAccountContext} from "@/context/AccountContext";
import {useYoutubeTVContext} from "@/context/YoutubeContext";
import {
  type HistoryAction,
  historyActionPaths,
  isWatchHistoryPaused,
} from "@/extraction/historyControls";
import {useTranslation} from "@/localization";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

const LOGGER = Logger.extend("HISTORY");

const successKeys = {
  pause: "history.paused",
  resume: "history.resumed",
  clear: "history.cleared",
} as const satisfies Record<HistoryAction, string>;

/**
 * Pauses, resumes, and clears the watch history of the signed-in account.
 * `paused` stays undefined, and the controls hidden, until YouTube has told
 * the current state.
 */
export default function useHistoryControls(onCleared: () => void) {
  const youtube = useYoutubeTVContext();
  // Read from the session, so only a usable sign-in counts. `logged_in` is a
  // plain property and does not re-render; the account context does.
  useAccountContext();
  const signedIn = Boolean(youtube?.session.logged_in);
  const {t} = useTranslation();
  const [paused, setPaused] = useState<boolean>();
  const [busy, setBusy] = useState(false);

  const loadPaused = useCallback(async () => {
    if (!youtube || !signedIn) {
      return undefined;
    }
    // YouTube.js drops the page's buttons, so the raw response is read.
    const response = await youtube.actions.execute("/browse", {
      browseId: "FEhistory",
      client: "TV",
      parse: false,
    });
    return isWatchHistoryPaused(response.data);
  }, [signedIn, youtube]);

  useEffect(() => {
    let active = true;
    loadPaused()
      .then(value => {
        if (active) {
          setPaused(value);
        }
      })
      .catch(error => LOGGER.warn("Loading the history state failed", error));
    return () => {
      active = false;
    };
  }, [loadPaused]);

  const run = useCallback(
    async (action: HistoryAction) => {
      if (!youtube) {
        return;
      }
      setBusy(true);
      try {
        const response = await youtube.actions.execute(
          historyActionPaths[action],
          {client: "TV", parse: false},
        );
        if (!response.success) {
          throw new Error(`YouTube answered ${response.status_code}`);
        }
        if (action === "clear") {
          onCleared();
        } else {
          // Asked again instead of assumed: a wrong state would leave the user
          // believing that nothing is recorded.
          const next = await loadPaused();
          setPaused(next);
          if (next !== (action === "pause")) {
            throw new Error("YouTube did not change the history state");
          }
        }
        showMessage({type: "success", message: t(successKeys[action])});
      } catch (error) {
        LOGGER.warn(`History action ${action} failed`, error);
        showMessage({type: "warning", message: t("history.actionError")});
      } finally {
        setBusy(false);
      }
    },
    [loadPaused, onCleared, t, youtube],
  );

  const togglePaused = useCallback(() => {
    run(paused ? "resume" : "pause");
  }, [paused, run]);

  const confirmClear = useCallback(() => {
    Alert.alert(t("history.clear.title"), t("history.clear.message"), [
      {text: t("common.cancel"), style: "cancel"},
      {
        text: t("history.clear.confirm"),
        style: "destructive",
        onPress: () => {
          run("clear");
        },
      },
    ]);
  }, [run, t]);

  return {
    available: signedIn && paused !== undefined,
    paused: paused === true,
    busy,
    togglePaused,
    confirmClear,
  };
}
