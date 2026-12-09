import {StackActions, useNavigation} from "@react-navigation/native";
import * as Linking from "expo-linking";
import {useCallback, useMemo} from "react";

import {useYoutubeContext} from "@/context/YoutubeContext";
import useOpenVideo from "@/hooks/video/useOpenVideo";
import type {RootNavProp} from "@/navigation/RootStackNavigator";
import {
  type DescriptionLinkTarget,
  resolveDescriptionLink,
} from "@/ui/patterns/descriptionLinks";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("DESCRIPTION_LINK");

export interface DescriptionLinkOptions {
  /** The video whose description holds the link. */
  currentVideoId?: string;
  /** Seeks the current video; a link to it then jumps instead of reloading. */
  onSeek?: (seconds: number) => void;
}

/**
 * Opens a link from a description: YouTube videos, playlists and channels in
 * the app, any other address in the system browser. Hashtags open a search for
 * the tag.
 */
export function useDescriptionLinkPress({
  currentVideoId,
  onSeek,
}: DescriptionLinkOptions = {}) {
  const navigation = useNavigation<RootNavProp>();
  const openVideo = useOpenVideo();
  const innerTube = useYoutubeContext();

  const openExternal = useCallback((url: string) => {
    Linking.openURL(url).catch(LOGGER.warn);
  }, []);

  // The app has no hashtag page, so a hashtag searches for itself instead.
  // Pushed rather than navigated to: when the video was opened from search,
  // `navigate` would only update that screen underneath the expanded player,
  // which then has no new route to make room for. Dispatched as an action
  // because the watch host sits outside the stack and its navigation object
  // has no `push`.
  const openHashtag = useCallback(
    (tag: string) =>
      navigation.dispatch(
        StackActions.push("Search", {initialQuery: `#${tag}`}),
      ),
    [navigation],
  );

  const openTarget = useCallback(
    (target: DescriptionLinkTarget) => {
      switch (target.kind) {
        case "video":
          if (onSeek && target.videoId === currentVideoId) {
            onSeek(target.startSeconds ?? 0);
            return;
          }
          openVideo({
            videoId: target.videoId,
            startSeconds: target.startSeconds,
          });
          return;
        case "playlist":
          navigation.navigate("PlaylistScreen", {
            playlistId: target.playlistId,
          });
          return;
        case "channel":
          navigation.navigate("ChannelScreen", {channelId: target.channelId});
          return;
        case "hashtag":
          openHashtag(target.tag);
          return;
        case "resolve":
          if (!innerTube) {
            openExternal(target.url);
            return;
          }
          // Handles and custom channel URLs carry no id; the API maps them.
          innerTube
            .resolveURL(target.url)
            .then(endpoint => {
              const browseId = endpoint.payload?.browseId;
              if (typeof browseId === "string" && browseId.startsWith("UC")) {
                navigation.navigate("ChannelScreen", {channelId: browseId});
              } else {
                openExternal(target.url);
              }
            })
            .catch(error => {
              LOGGER.warn(error);
              openExternal(target.url);
            });
          return;
        case "external":
          openExternal(target.url);
      }
    },
    [
      currentVideoId,
      innerTube,
      navigation,
      onSeek,
      openExternal,
      openHashtag,
      openVideo,
    ],
  );

  const openLink = useCallback(
    (url: string) => openTarget(resolveDescriptionLink(url)),
    [openTarget],
  );

  return useMemo(() => ({openLink, openHashtag}), [openHashtag, openLink]);
}
