import {useCallback, useEffect, useRef, useState} from "react";

import {useAppData} from "@/context/AppDataContext";
import {useNetworkStatus, useOnReconnect} from "@/context/NetworkContext";
import Logger from "@/utils/Logger";
import {parseLanguage} from "@/utils/YTLanguages";
import type {Innertube} from "@/utils/Youtube";
import {createInnertube} from "@/utils/createInnertube";
import {retryDelayMs} from "@/utils/network/connectivity";

const LOGGER = Logger.extend("INNERTUBE");

export type YoutubeSessionStatus = "loading" | "ready" | "failed";

export interface YoutubeSession {
  instance?: Innertube;
  /**
   * "failed" means the last attempt failed and another one is scheduled — the
   * session keeps retrying in the background and on every reconnect.
   */
  status: YoutubeSessionStatus;
  error?: unknown;
  retry: () => void;
  /** Continues with another session, e.g. the one of another account. */
  replace: (instance: Innertube) => void;
}

/** Retry interval for the session while the device reports being offline. */
const OFFLINE_RETRY_MS = 30_000;

export default function useYoutube(): YoutubeSession {
  const [youtube, setYoutube] = useState<Innertube>();
  const [status, setStatus] = useState<YoutubeSessionStatus>("loading");
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const {appSettings} = useAppData();
  const language = parseLanguage(appSettings);
  const {offline} = useNetworkStatus();
  const failuresRef = useRef(0);

  const retry = useCallback(() => {
    setAttempt(previous => previous + 1);
  }, []);

  useEffect(() => {
    if (youtube) {
      return;
    }
    let active = true;
    setStatus("loading");

    createInnertube(language.key)
      .then(instance => {
        if (!active) return;
        failuresRef.current = 0;
        setError(undefined);
        setStatus("ready");
        setYoutube(instance);
      })
      .catch(e => {
        LOGGER.warn("Innertube creation failed: ", e);
        if (!active) return;
        setError(e);
        setStatus("failed");
      });

    return () => {
      active = false;
    };
    // The language is read once at creation, as before; a change applies on
    // the next launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, youtube]);

  // Without a session the app has nothing to show but downloads, so a failed
  // creation is retried with a growing delay, and at once on a reconnect.
  useEffect(() => {
    if (status !== "failed") {
      return;
    }
    // Offline, a slow attempt still runs: if the platform's offline report is
    // wrong, the session would otherwise never be created.
    const delay = offline
      ? OFFLINE_RETRY_MS
      : retryDelayMs(failuresRef.current++);
    const timer = setTimeout(retry, delay);
    return () => clearTimeout(timer);
  }, [status, offline, retry]);

  useOnReconnect(() => {
    if (status === "failed") {
      failuresRef.current = 0;
      retry();
    }
  });

  const replace = useCallback((instance: Innertube) => {
    failuresRef.current = 0;
    setError(undefined);
    setStatus("ready");
    setYoutube(instance);
  }, []);

  return {instance: youtube, status, error, retry, replace};
}
