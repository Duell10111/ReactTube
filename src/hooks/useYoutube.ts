import {useCallback, useEffect, useRef, useState} from "react";

import {Innertube, UniversalCache} from "../utils/Youtube";
import {withGooglevideoFailover} from "../utils/network/googlevideoFailover";

import {useAppData} from "@/context/AppDataContext";
import {useNetworkStatus, useOnReconnect} from "@/context/NetworkContext";
import {
  clearInnertubeSessionCache,
  fetchVisitorData,
  getStoredVisitorData,
  storeVisitorData,
} from "@/utils/InnertubeSession";
import Logger from "@/utils/Logger";
import {parseLanguage} from "@/utils/YTLanguages";
import {
  API_REQUEST_TIMEOUT_MS,
  retryDelayMs,
  withDeadline,
  withRequestTimeout,
} from "@/utils/network/connectivity";
import {shareInFlight} from "@/utils/shareInFlight";

const LOGGER = Logger.extend("INNERTUBE");

/**
 * Obtains the session identity — plan phase 1.6.
 *
 * `visitorData` must be **server-issued**; a self-generated one makes the
 * HLS-capable clients answer with `LOGIN_REQUIRED`. It is therefore fetched
 * explicitly here instead of being left to the configuration request — and the
 * youtubei.js session cache is discarded when no own value exists, because it
 * would otherwise restore an old identity.
 *
 * The app creates two sessions at the same time. They share one request:
 * otherwise each would fetch its own identity on the first launch, and only the
 * one stored last would survive the next restart.
 */
const resolveVisitorData = shareInFlight(
  async (): Promise<{
    value?: string;
    source: "stored" | "fetched" | "unavailable";
  }> => {
    const stored = getStoredVisitorData();

    if (stored) {
      return {value: stored, source: "stored"};
    }

    await clearInnertubeSessionCache();

    try {
      const fetched = await withDeadline(
        fetchVisitorData(),
        API_REQUEST_TIMEOUT_MS,
        "visitor_id",
      );

      if (fetched) {
        storeVisitorData(fetched);
        return {value: fetched, source: "fetched"};
      }
    } catch (error) {
      LOGGER.warn("visitorData could not be fetched: ", error);
    }

    // Without an own value, youtubei.js obtains one during the configuration
    // request.
    return {source: "unavailable"};
  },
);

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
}

/** Retry interval for the session while the device reports being offline. */
const OFFLINE_RETRY_MS = 30_000;

/**
 * InnerTube API requests give up instead of hanging on a dead connection;
 * googlevideo requests (segment indexes of the generated manifest) move to the
 * fallback node when theirs is unreachable.
 */
const sessionFetch = withGooglevideoFailover(withRequestTimeout(fetch));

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

    resolveVisitorData()
      .then(async visitor => {
        const instance = await Innertube.create({
          lang: language.key,
          // Keeps the player script across app launches.
          cache: new UniversalCache(true),
          visitor_data: visitor.value,
          fetch: sessionFetch,
          // cookie: "SOCS=CAISEwgDEgk2NjUyNDgyNDcaAmRlIAEaBgiAuY-2Bg",
        });

        LOGGER.debug(
          `Innertube ready · player sts ${instance.session.player?.signature_timestamp ?? "?"} · ` +
            `visitorData ${visitor.source} (${instance.session.context.client.visitorData?.slice(0, 16) ?? "?"}…)`,
        );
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

  return {instance: youtube, status, error, retry};
}
