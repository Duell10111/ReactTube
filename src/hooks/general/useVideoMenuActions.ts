import {useCallback, useEffect, useMemo, useRef} from "react";

import {
  getVideoMenuActions,
  resolveVideoMenuChannelId,
  type VideoMenuAction,
} from "./videoMenuModel";

import {useAccountContext} from "@/context/AccountContext";
import type {ElementData} from "@/extraction/Types";
import {watchLaterPlaylistId} from "@/extraction/libraryShelf";
import useElementData from "@/hooks/general/useElementData";
import usePlaylistManager from "@/hooks/playlist/usePlaylistManager";
import {useTranslation} from "@/localization";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

const LOGGER = Logger.extend("VIDEOMENU");

interface VideoMenuActionHandlers {
  /** Called once the action went through and the menu can close. */
  onDone: () => void;
  /** Opens the playlist picker; TV and phone show it differently. */
  onAddToPlaylist: (videoId: string) => void;
}

/**
 * Data and actions of the video menu, shared by the TV side panel and the
 * phone bottom sheet so both offer the same entries.
 */
export default function useVideoMenuActions(element: ElementData) {
  const {data, loading} = useElementData(element);
  const {executeNavEndpoint, saveVideoToPlaylist} = usePlaylistManager();
  const {loginData} = useAccountContext();
  const {t} = useTranslation();
  const signedIn = loginData.accounts.length > 0;

  const actions = useMemo(
    () => getVideoMenuActions(data, {signedIn}),
    [data, signedIn],
  );
  const channelId = useMemo(() => resolveVideoMenuChannelId(data), [data]);
  // The channel entry keeps its place while the author is looked up, so the
  // entries below it do not shift and TV focus starts on the first entry.
  const showChannel = channelId !== undefined || loading;
  const pendingOpenChannel = useRef<(channelId: string) => void>(undefined);

  useEffect(() => {
    const open = pendingOpenChannel.current;
    if (channelId && open) {
      pendingOpenChannel.current = undefined;
      open(channelId);
    }
  }, [channelId]);

  /** Opens the channel now, or once the author lookup has found it. */
  const openChannel = useCallback(
    (onOpen: (channelId: string) => void) => {
      if (channelId) {
        onOpen(channelId);
      } else {
        pendingOpenChannel.current = onOpen;
      }
    },
    [channelId],
  );

  const actionTitle = useCallback(
    (action: VideoMenuAction) => {
      switch (action.kind) {
        case "addToPlaylist":
          return t("menu.addToPlaylist");
        case "addToWatchLater":
          return t("menu.addToWatchLater");
        case "youtube":
          return action.entry.text;
      }
    },
    [t],
  );

  const runAction = useCallback(
    (action: VideoMenuAction, handlers: VideoMenuActionHandlers) => {
      if (action.kind === "addToPlaylist") {
        handlers.onAddToPlaylist(data.id);
      } else if (action.kind === "addToWatchLater") {
        saveVideoToPlaylist([data.id], watchLaterPlaylistId)
          .then(() => {
            handlers.onDone();
            showMessage({type: "success", message: t("menu.watchLaterAdded")});
          })
          .catch(error => {
            LOGGER.warn("Saving to Watch later failed", error);
            showMessage({
              type: "warning",
              message: t("menu.watchLaterError"),
              description: error,
            });
          });
      } else if (action.entry.type === "addToPlaylist") {
        handlers.onAddToPlaylist(data.id);
      } else if (action.entry.navEndpoint) {
        executeNavEndpoint(action.entry.navEndpoint)
          .then(() => {
            LOGGER.debug("Executed nav endpoint for menu", action.entry.type);
            handlers.onDone();
          })
          .catch(LOGGER.warn);
      } else {
        LOGGER.warn("No supported type");
      }
    },
    [data.id, executeNavEndpoint, saveVideoToPlaylist, t],
  );

  return {data, actions, showChannel, openChannel, actionTitle, runAction};
}
