import {Alert, Platform, Share} from "react-native";

import {
  getShareStartSeconds,
  getVideoShareUrl,
  type ShareableVideo,
} from "./videoShareLink";

import {formatPlaybackTime} from "@/components/video/phone/phoneOverlayGestures";
import type {Translate} from "@/ui/patterns/mediaCardModel";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("SHARE");

function shareUrl(url: string) {
  Share.share(Platform.OS === "ios" ? {url} : {message: url}).catch(
    LOGGER.warn,
  );
}

/**
 * Hands the video's YouTube link to the system share sheet. Once the video has
 * played a little, it asks whether the link starts at the current position.
 */
export function shareVideo(
  video: ShareableVideo,
  positionSeconds: number,
  translate: Translate,
) {
  const startSeconds = getShareStartSeconds(video, positionSeconds);
  if (startSeconds === undefined) {
    shareUrl(getVideoShareUrl(video.id));
    return;
  }

  Alert.alert(translate("video.share.title"), undefined, [
    {
      text: translate("video.share.fromStart"),
      onPress: () => shareUrl(getVideoShareUrl(video.id)),
    },
    {
      text: translate("video.share.fromPosition", {
        time: formatPlaybackTime(startSeconds),
      }),
      onPress: () => shareUrl(getVideoShareUrl(video.id, startSeconds)),
    },
    {text: translate("common.cancel"), style: "cancel"},
  ]);
}
