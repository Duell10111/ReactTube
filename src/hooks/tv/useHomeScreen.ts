import {useCallback, useEffect, useRef, useState} from "react";
import {DeviceEventEmitter} from "react-native";

import {useAccountContext} from "@/context/AccountContext";
import {useYoutubeTVContext} from "@/context/YoutubeContext";
import {parseArrayHorizontalData} from "@/extraction/ArrayExtraction";
import {HorizontalData} from "@/extraction/ShelfExtraction";
import useDismissedElements from "@/hooks/general/useDismissedElements";
import Logger from "@/utils/Logger";
import {YTTV} from "@/utils/Youtube";

const LOGGER = Logger.extend("HOOKS");

export default function useHomeScreen() {
  const youtube = useYoutubeTVContext();
  const homePage = useRef<YTTV.HomeFeed>(undefined);
  const [content, setContent] = useState<HorizontalData[]>([]);
  useDismissedElements(setContent);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();

  // Only the newest request may write the feed: a signed-out answer that
  // arrives late must not replace the signed-in one requested after it.
  const requestIdRef = useRef(0);

  const fetchHomeContent = useCallback(() => {
    if (youtube) {
      setError(undefined);
      const requestId = ++requestIdRef.current;
      youtube.tv
        .getHomeFeed()
        .then(value => {
          if (requestId !== requestIdRef.current) return;
          LOGGER.debug("Fetched HomeFeed");
          homePage.current = value;
          if (value.sections) {
            setContent(parseArrayHorizontalData(value.sections));
          }
        })
        .catch(reason => {
          if (requestId !== requestIdRef.current) return;
          LOGGER.warn("Error fetching HomeFeed: ", reason);
          setError(reason);
        })
        .finally(() => {
          if (requestId !== requestIdRef.current) return;
          setRefreshing(false);
          setLoading(false);
        });
    } else {
      LOGGER.warn("Innertube undefined");
      // Nothing was requested, so nothing would end the pull-to-refresh
      // spinner; the first fetch follows once the session exists.
      setRefreshing(false);
    }
  }, [youtube]);

  useEffect(() => {
    fetchHomeContent();
  }, [youtube]);

  // The feed may have been requested before the stored account was signed in
  // (for example when the session only came up after an offline start); it
  // then holds the signed-out feed. `session.logged_in` is a plain property
  // and does not re-render, so the account state drives the refetch.
  const {loginSuccess} = useAccountContext();
  useEffect(() => {
    if (loginSuccess) {
      fetchHomeContent();
    }
  }, [loginSuccess]);

  const fetchMore = useCallback(async () => {
    // Bound to onEndReached, which fires on mount while the list is still empty
    // and again once the feed has no further pages. Neither is exceptional, so
    // return quietly instead of throwing an unhandled rejection at the list.
    if (!homePage.current) {
      LOGGER.debug("Home feed not loaded yet, skipping fetchMore");
      return;
    }
    if (!homePage.current.has_continuation) {
      LOGGER.debug("Home feed has no continuation, skipping fetchMore");
      return;
    }
    const nextContent = await homePage.current.getContinuation();
    homePage.current = nextContent;
    if (nextContent.sections) {
      setContent(prevState => {
        return [
          ...prevState,
          ...parseArrayHorizontalData(nextContent.sections!),
        ];
      });
    } else {
      LOGGER.warn("No Homepage continuation content available!");
    }
  }, [content]);

  // Listen for refresh events
  useEffect(() => {
    const listener = DeviceEventEmitter.addListener("HomeScreenRefresh", () =>
      fetchHomeContent(),
    );
    return listener.remove();
  }, [fetchHomeContent]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    fetchHomeContent();
  }, [fetchHomeContent]);

  return {
    homePage,
    content,
    fetchMore,
    refresh,
    refreshing,
    // The first fetch only starts once the Innertube session exists, so the
    // feed stays in its loading state until then instead of showing "empty".
    loading: loading || !youtube,
    error,
  };
}
