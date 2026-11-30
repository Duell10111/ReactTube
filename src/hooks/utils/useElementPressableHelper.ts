import {ElementData, VideoData} from "@/extraction/Types";
import useOpenVideo from "@/hooks/video/useOpenVideo";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("ELEMENT_PRESSABLE_HELPER");

export default function useElementPressableHelper() {
  const openVideo = useOpenVideo();

  const onPress = (element: ElementData) => {
    if (
      element.type === "video" ||
      element.type === "reel" ||
      element.type === "mix"
    ) {
      const startDuration = getStartTimeIfNeeded(element);
      LOGGER.debug("Nav Endpoint: ", element.navEndpoint);
      LOGGER.debug(`Start duration: ${startDuration}`);

      openVideo({
        videoId: element.id,
        navEndpoint: element.navEndpoint,
        reel: element.type === "reel",
        startSeconds: startDuration,
      });
    } else {
      LOGGER.warn("Unsupported ElementData used: ", element);
    }
  };

  return {
    onPress,
  };
}

// Calculate resume time as not provided in Nav Endpoint most of the time
function getStartTimeIfNeeded(element: VideoData) {
  if (element.thumbnailOverlays?.videoProgress) {
    if (element.durationSeconds) {
      return element.durationSeconds * element.thumbnailOverlays?.videoProgress;
    } else if (element.duration) {
      return (
        secondsToReadableString(element.duration) *
        element.thumbnailOverlays?.videoProgress
      );
    }
  }
}

function secondsToReadableString(string: string) {
  const [seconds, minutes, hours] = string
    .trim()
    .split(":")
    .map(Number)
    .reverse();

  // Convert everything to seconds
  return (hours ?? 0) * 3600 + (minutes ?? 0) * 60 + (seconds ?? 0);
}
