import {useEffect, useMemo, useRef, useState} from "react";

import Logger from "./Logger";
import {showMessage} from "./ShowFlashMessageHelper";
import {
  activeSponsorBlockCategories,
  findSegmentOffer,
  findSegmentSkip,
  getSegmentMarks,
  isOfferVisible,
  isUndoVisible,
  parseSkipSegments,
  sponsorBlockMode,
  sponsorBlockUrl,
  type SegmentMark,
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

/** A button the player shows for a segment. */
export interface SponsorBlockPrompt {
  kind: "skip" | "undo";
  label: string;
  run: () => void;
}

/**
 * Skips the segment categories chosen in the settings during playback, and
 * offers a button for those the user wants to be asked about. `marks` shows
 * the segments on the seek bar.
 */
export function useSponsorBlock(
  videoID: string,
  currentTime: number,
  duration: number,
  seek: (seconds: number) => void,
  controlsVisible: boolean,
): {prompt?: SponsorBlockPrompt; marks: SegmentMark[]} {
  const {t} = useTranslation();
  const {appSettings} = useAppData();
  // Remembers which video the segments belong to, so those of the previous
  // video never apply to the next one.
  const [loaded, setLoaded] = useState<{
    videoID: string;
    segments: SkipSegment[];
  }>();
  const [undo, setUndo] = useState<{
    videoID: string;
    from: number;
    target: number;
  }>();
  const undoShown = useRef(false);
  const [offerEntry, setOfferEntry] = useState<{
    target: number;
    enteredAt: number;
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
  const marks = useMemo(
    () => getSegmentMarks(segments, duration),
    [duration, segments],
  );
  const autoSegments = useMemo(
    () =>
      segments.filter(
        segment => sponsorBlockMode(appSettings, segment.category) === "auto",
      ),
    [appSettings, segments],
  );

  useEffect(() => {
    const skip = findSegmentSkip(
      autoSegments,
      currentTime,
      duration,
      handledIds.current,
    );
    if (!skip) return;

    LOGGER.debug(`Skipping ${skip.category} to ${skip.target}`);
    skip.ids.forEach(id => handledIds.current.add(id));
    undoShown.current = false;
    setUndo({videoID, from: currentTime, target: skip.target});
    showMessage({
      message: t("sponsorBlock.skipping", {
        category: t(`sponsorBlock.category.${skip.category}`),
      }),
    });
    seek(skip.target);
  }, [autoSegments, currentTime, duration, seek, t, videoID]);

  const undoVisible =
    undo?.videoID === videoID && isUndoVisible(undo.target, currentTime);

  // The offer ends for good once playback moved on, instead of returning when
  // the user seeks back to the same place later.
  useEffect(() => {
    if (undoVisible) {
      undoShown.current = true;
    } else if (undoShown.current) {
      undoShown.current = false;
      setUndo(undefined);
    }
  }, [undoVisible]);

  const offer = findSegmentOffer(
    segments,
    currentTime,
    duration,
    handledIds.current,
  );
  // Remembers where playback entered the segment, which decides how long the
  // button stays.
  if (offer?.target !== offerEntry?.target) {
    setOfferEntry(offer && {target: offer.target, enteredAt: currentTime});
  }

  let prompt: SponsorBlockPrompt | undefined;
  if (
    offer &&
    sponsorBlockMode(appSettings, offer.category) === "ask" &&
    isOfferVisible(
      offerEntry?.enteredAt ?? currentTime,
      currentTime,
      controlsVisible,
    )
  ) {
    prompt = {
      kind: "skip",
      label: t("sponsorBlock.skip", {
        category: t(`sponsorBlock.category.${offer.category}`),
      }),
      run: () => seek(offer.target),
    };
  } else if (undo && undoVisible) {
    prompt = {
      kind: "undo",
      label: t("sponsorBlock.undo"),
      run: () => {
        setUndo(undefined);
        seek(undo.from);
      },
    };
  }
  return {prompt, marks};
}
