import {StackActions} from "@react-navigation/native";
import * as Linking from "expo-linking";
import {useCallback, useEffect, useState} from "react";
import {Platform} from "react-native";

import {type DeepLinkTarget, parseDeepLink} from "./deepLinks";
import {navigationRef} from "./navigationRef";

import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {useYoutubeContext} from "@/context/YoutubeContext";
import useOpenVideo from "@/hooks/video/useOpenVideo";
import {useTranslation} from "@/localization";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {YTNodes} from "@/utils/Youtube";

const LOGGER = Logger.extend("DEEP_LINK");

const MESSAGE_DURATION_MS = 4_000;

/** The root stack only offers its screens once the app finished starting. */
function isAppReady(): boolean {
  return (
    navigationRef.isReady() &&
    !!navigationRef.getRootState()?.routeNames?.includes("Home")
  );
}

function useAppReady(): boolean {
  const [ready, setReady] = useState(isAppReady);

  useEffect(() => {
    const update = () => setReady(isAppReady());
    // Effects of children run before the container reports ready, so both the
    // `ready` and the `state` event are needed to catch every order.
    const unsubscribe = [
      navigationRef.addListener("ready", update),
      navigationRef.addListener("state", update),
    ];
    update();
    return () => unsubscribe.forEach(stop => stop());
  }, []);

  return ready;
}

function watchEndpoint(videoId: string, playlistId?: string) {
  return new YTNodes.NavigationEndpoint({
    watchEndpoint: {videoId, playlistId},
  });
}

/**
 * Opens YouTube links the system hands to the app: shared to it, opened with
 * the `reacttube://` scheme, or tapped on Android. Renders nothing; it sits in
 * the navigation container beside the navigator, like the watch host.
 */
export default function DeepLinkHost() {
  const {t} = useTranslation();
  const appReady = useAppReady();
  const youtube = useYoutubeContext();
  const openVideo = useOpenVideo();
  const {setPlaylistViaEndpoint} = useMusikPlayerContext();
  // Only the latest link counts; one that arrives while the app starts waits
  // here until the screens and, where needed, the YouTube session exist.
  const [pending, setPending] = useState<DeepLinkTarget>();

  useEffect(() => {
    const receive = (url: string | null) => {
      if (!url) {
        return;
      }
      // Native keeps the last link; without this, a remounted app (Android
      // back and reopen) would open it a second time.
      Linking.clearInitialURL();
      const target = parseDeepLink(url);
      LOGGER.debug(`Received link: ${target?.kind ?? "ignored"}`);
      if (target) {
        setPending(target);
      }
    };

    const subscription = Linking.addEventListener("url", ({url}) =>
      receive(url),
    );
    receive(Linking.getLinkingURL());
    return () => subscription.remove();
  }, []);

  const open = useCallback(
    async (target: DeepLinkTarget) => {
      // Pushed, not navigated to: on a screen of the same kind `navigate`
      // would only swap its params and leave an expanded player on top.
      const push = (...args: Parameters<typeof StackActions.push>) =>
        navigationRef.dispatch(StackActions.push(...args));
      // Music has no screens of its own on TV.
      const music = "music" in target && !!target.music && !Platform.isTV;

      switch (target.kind) {
        case "video": {
          const {videoId, playlistId, startSeconds, reel} = target;
          if (music) {
            setPlaylistViaEndpoint(watchEndpoint(videoId, playlistId));
            navigationRef.navigate("MusicPlayerScreen");
            return;
          }
          // A short keeps its route; it would play on underneath the video.
          if (
            !Platform.isTV &&
            !reel &&
            navigationRef.getCurrentRoute()?.name === "VideoScreen" &&
            navigationRef.canGoBack()
          ) {
            navigationRef.goBack();
          }
          openVideo(
            {
              videoId,
              startSeconds,
              reel,
              navEndpoint: playlistId
                ? watchEndpoint(videoId, playlistId)
                : undefined,
            },
            {seekIfPlaying: true},
          );
          return;
        }
        case "playlist":
          push(music ? "MusicPlaylistScreen" : "PlaylistScreen", {
            playlistId: target.playlistId,
          });
          return;
        case "channel":
          if (music) {
            push("MusicChannelScreen", {artistId: target.channelId});
          } else {
            push("ChannelScreen", {channelId: target.channelId});
          }
          return;
        case "album":
          push("MusicAlbumScreen", {albumId: target.albumId});
          return;
        case "search":
          push(music ? "MusicSearchScreen" : "Search", {
            initialQuery: target.query,
          });
          return;
        case "resolve": {
          const endpoint = await youtube?.resolveURL(target.url);
          const browseId = endpoint?.payload?.browseId;
          if (typeof browseId !== "string" || !browseId.startsWith("UC")) {
            throw new Error("The address does not lead to a channel");
          }
          push("ChannelScreen", {channelId: browseId});
          return;
        }
        case "unsupported":
          showMessage({
            type: "warning",
            message: t("deepLink.unsupported"),
            description: t("deepLink.unsupported.hint"),
            duration: MESSAGE_DURATION_MS,
          });
      }
    },
    [openVideo, setPlaylistViaEndpoint, t, youtube],
  );

  useEffect(() => {
    if (!pending || !appReady) {
      return;
    }
    const needsSession =
      pending.kind === "resolve" ||
      (pending.kind === "video" && !!pending.music && !Platform.isTV);
    if (needsSession && !youtube) {
      return;
    }
    setPending(undefined);
    open(pending).catch(error => {
      LOGGER.warn(error);
      showMessage({
        type: "danger",
        message: t("deepLink.failed"),
        description: error,
        duration: MESSAGE_DURATION_MS,
      });
    });
  }, [appReady, open, pending, t, youtube]);

  return null;
}
