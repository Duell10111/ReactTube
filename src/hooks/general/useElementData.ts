import {useEffect, useState} from "react";

import {needsVideoMenuAuthorLookup} from "./videoMenuModel";

import {useYoutubeContext} from "@/context/YoutubeContext";
import {ElementData} from "@/extraction/Types";
import {getElementDataFromVideoInfo} from "@/extraction/YTElements";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("ELEMENT_DATA");

interface FetchedElementData {
  /** The element the lookup ran for, so a stale result is never shown. */
  source: ElementData;
  data: ElementData;
}

/**
 * Fills in the author of videos and shorts that arrive without an author
 * browse ID. `loading` stays true until that lookup has finished, so the menu
 * can keep a place for the channel entry instead of inserting it later.
 */
export default function useElementData(data: ElementData) {
  const youtube = useYoutubeContext();
  const [fetched, setFetched] = useState<FetchedElementData>();
  const needsLookup = needsVideoMenuAuthorLookup(data);

  useEffect(() => {
    if (!needsLookup || !youtube) {
      return;
    }

    let active = true;
    const target =
      data.type === "video" || data.type === "reel"
        ? (data.navEndpoint ?? data.id)
        : data.id;
    youtube
      .getInfo(target)
      .then(video => {
        if (active) {
          const author = getElementDataFromVideoInfo(video).author;
          setFetched({
            source: data,
            data: {...data, author: author ?? data.author},
          });
        }
      })
      .catch(error => {
        LOGGER.warn("Loading the video author failed", error);
        if (active) {
          setFetched({source: data, data});
        }
      });

    return () => {
      active = false;
    };
  }, [data, needsLookup, youtube]);

  if (!needsLookup) {
    return {data, loading: false};
  }
  if (fetched?.source === data) {
    return {data: fetched.data, loading: false};
  }
  return {data, loading: youtube !== undefined};
}
