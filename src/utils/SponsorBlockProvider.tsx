import {useEffect, useMemo, useRef, useState} from "react";

import Logger from "./Logger";
import {showMessage} from "./ShowFlashMessageHelper";
import {
  activeSponsorBlockCategories,
  findSegmentSkip,
  parseSkipSegments,
  sponsorBlockUrl,
  type SkipSegment,
} from "./sponsorBlockModel";

import {useAppData} from "@/context/AppDataContext";
import {useNetworkStatus} from "@/context/NetworkContext";
import {useTranslation} from "@/localization";

const LOGGER = Logger.extend("SPONSORBLOCK");

async function fetchSkipSegments(videoID: string): Promise<SkipSegment[]> {
  const response = await fetch(sponsorBlockUrl(videoID));

  // The API answers 404 for a video without segments.
  if (response.status === 404) {
    return [];
  }
  if (!response.ok) {
    throw new Error(`SponsorBlock answered with ${response.status}`);
  }
  return parseSkipSegments(await response.json());
}

/** Skips the segment categories chosen in the settings during playback. */
export function useSponsorBlock(
  videoID: string,
  currentTime: number,
  duration: number,
  seek: (seconds: number) => void,
) {
  const {t} = useTranslation();
  const {appSettings} = useAppData();
  // Remembers which video the segments belong to, so those of the previous
  // video never apply to the next one.
  const [loaded, setLoaded] = useState<{
    videoID: string;
    segments: SkipSegment[];
  }>();
  const handledIds = useRef(new Set<string>());
  const {offline, connectionLost} = useNetworkStatus();
  const networkDown = offline || connectionLost;

  const categories = useMemo(
    () => activeSponsorBlockCategories(appSettings),
    [appSettings],
  );
  const active = categories.length > 0;

  useEffect(() => {
    handledIds.current.clear();
  }, [videoID]);

  useEffect(() => {
    // Offline the request can only fail; it runs once the connection is back.
    if (!videoID || !active || networkDown) return;

    let current = true;
    fetchSkipSegments(videoID)
      .then(segments => {
        if (current) {
          setLoaded({videoID, segments});
        }
      })
      .catch(error => LOGGER.warn("Loading segments failed: ", error));
    return () => {
      current = false;
    };
  }, [videoID, active, networkDown]);

  const segments = useMemo(
    () =>
      loaded?.videoID === videoID
        ? loaded.segments.filter(segment =>
            categories.includes(segment.category),
          )
        : [],
    [categories, loaded, videoID],
  );

  useEffect(() => {
    const skip = findSegmentSkip(
      segments,
      currentTime,
      duration,
      handledIds.current,
    );
    if (!skip) return;

    LOGGER.debug(`Skipping ${skip.category} to ${skip.target}`);
    skip.ids.forEach(id => handledIds.current.add(id));
    showMessage({
      message: t("sponsorBlock.skipping", {
        category: t(`sponsorBlock.category.${skip.category}`),
      }),
    });
    seek(skip.target);
  }, [currentTime, duration, seek, segments, t]);
}
