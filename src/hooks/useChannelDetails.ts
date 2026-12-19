import {useCallback, useEffect, useMemo, useState} from "react";

import Logger from "../utils/Logger";
import {YT} from "../utils/Youtube";

import {useNetworkStatus} from "@/context/NetworkContext";
import {useYoutubeContext} from "@/context/YoutubeContext";
import {getElementDataFromYTChannel} from "@/extraction/YTElements";

const LOGGER = Logger.extend("CHANNEL");

export default function useChannelDetails(channelID: string) {
  const innerTube = useYoutubeContext();
  const [channel, setChannel] = useState<YT.Channel>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();
  const {offline, connectionLost, reconnectCount} = useNetworkStatus();
  const networkDown = offline || connectionLost;

  const parsedChannel = useMemo(
    () => (channel ? getElementDataFromYTChannel(channel) : undefined),
    [channel],
  );

  const load = useCallback(() => {
    if (!innerTube) {
      return;
    }

    if (!channelID) {
      return;
    }

    // Offline the request can only fail; skipping it keeps a played download
    // free of network requests. A reconnect loads again.
    if (networkDown) {
      setError(new TypeError("Network request failed"));
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(undefined);
    innerTube
      .getChannel(channelID)
      .then(data => {
        setChannel(data);
      })
      .catch(loadError => {
        setError(loadError);
        LOGGER.warn(loadError);
      })
      .finally(() => setLoading(false));
    // reconnectCount reloads after a reconnect.
  }, [innerTube, channelID, networkDown, reconnectCount]);

  useEffect(() => {
    load();
  }, [load]);

  return {channel, parsedChannel, loading, error, reload: load};
}
