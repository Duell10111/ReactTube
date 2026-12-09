import {useCallback, useRef, useState} from "react";

import {useOnReconnect} from "@/context/NetworkContext";

export interface FeedPagination {
  loadingMore: boolean;
  handleEndReached: () => void;
}

/**
 * Pagination guard for a feed list. `onEndReached` keeps firing while the end
 * of the list stays visible, so without the guard the same page is requested
 * several times in parallel and a footer loader would flicker.
 */
export function useFeedPagination(
  onEndReached: (() => void | Promise<unknown>) | undefined,
  hasItems: boolean,
): FeedPagination {
  const [loadingMore, setLoadingMore] = useState(false);
  const pending = useRef(false);
  // A list fires `onEndReached` once per content length. When that page
  // fails, the end of the list stays dead until something else changes it.
  const failed = useRef(false);

  const handleEndReached = useCallback(() => {
    if (!onEndReached || pending.current || !hasItems) {
      return;
    }

    pending.current = true;
    failed.current = false;
    setLoadingMore(true);

    Promise.resolve()
      .then(onEndReached)
      .catch(() => {
        failed.current = true;
      })
      .finally(() => {
        pending.current = false;
        setLoadingMore(false);
      });
  }, [hasItems, onEndReached]);

  // The usual reason for a failed page on the go is a lost connection, so the
  // page is requested again once it is back.
  useOnReconnect(() => {
    if (failed.current) {
      handleEndReached();
    }
  });

  return {loadingMore, handleEndReached};
}
