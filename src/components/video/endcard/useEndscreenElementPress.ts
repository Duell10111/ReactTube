import {useNavigation} from "@react-navigation/native";
import * as Linking from "expo-linking";
import {useCallback} from "react";
import {DeviceEventEmitter, Platform} from "react-native";

import {PausePlayerEvent} from "@/components/video/videoPlayer/VideoPlayer";
import type {YTEndscreenElement} from "@/extraction/Types";
import useOpenVideo from "@/hooks/video/useOpenVideo";
import type {RootNavProp} from "@/navigation/RootStackNavigator";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("VIDEO_ENDCARD");

/** Opens what an end card points at: a video, a playlist, a channel, or a site. */
export function useEndscreenElementPress() {
  const navigation = useNavigation<RootNavProp>();
  const openVideo = useOpenVideo();

  return useCallback(
    (element: YTEndscreenElement) => {
      switch (element.style) {
        case "CHANNEL":
          navigation.navigate("ChannelScreen", {
            channelId: element.navEndpoint.payload.browseId,
          });
          // On TV the channel screen sits on top of the player, which keeps
          // running. The phone player shrinks into the mini player instead
          // and plays on, as on YouTube.
          if (Platform.isTV) {
            DeviceEventEmitter.emit(PausePlayerEvent);
          }
          return;
        case "VIDEO":
          openVideo({
            navEndpoint: element.navEndpoint,
            videoId: element.navEndpoint?.payload?.videoId,
          });
          return;
        case "PLAYLIST":
          if (element.navEndpoint?.payload?.videoId) {
            openVideo({
              navEndpoint: element.navEndpoint,
              videoId: element.navEndpoint.payload.videoId,
            });
          } else if (element.navEndpoint?.payload?.playlistId) {
            navigation.navigate("PlaylistScreen", {
              playlistId: element.navEndpoint.payload.playlistId,
            });
          }
          return;
        case "WEBSITE":
          Linking.openURL(element.navEndpoint.payload.url).catch(LOGGER.warn);
          return;
        default:
          LOGGER.warn(`Unknown end card type ${element.style}`);
      }
    },
    [navigation, openVideo],
  );
}
