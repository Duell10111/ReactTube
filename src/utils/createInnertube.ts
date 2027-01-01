import {
  clearInnertubeSessionCache,
  fetchVisitorData,
  getStoredVisitorData,
  storeVisitorData,
} from "@/utils/InnertubeSession";
import Logger from "@/utils/Logger";
import {Innertube, UniversalCache} from "@/utils/Youtube";
import {
  API_REQUEST_TIMEOUT_MS,
  withDeadline,
  withRequestTimeout,
} from "@/utils/network/connectivity";
import {withGooglevideoFailover} from "@/utils/network/googlevideoFailover";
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

/**
 * InnerTube API requests give up instead of hanging on a dead connection;
 * googlevideo requests (segment indexes of the generated manifest) move to the
 * fallback node when theirs is unreachable.
 */
export const sessionFetch = withGooglevideoFailover(withRequestTimeout(fetch));

/**
 * Creates a signed-out session. Every account gets one of its own, so requests
 * and token refreshes of one account never end up in another.
 */
export async function createInnertube(
  language: string,
  fetchFunction: typeof fetch = sessionFetch,
): Promise<Innertube> {
  const visitor = await resolveVisitorData();
  const instance = await Innertube.create({
    lang: language,
    // Keeps the player script across app launches.
    cache: new UniversalCache(true),
    visitor_data: visitor.value,
    fetch: fetchFunction,
    // cookie: "SOCS=CAISEwgDEgk2NjUyNDgyNDcaAmRlIAEaBgiAuY-2Bg",
  });

  LOGGER.debug(
    `Innertube ready · player sts ${instance.session.player?.signature_timestamp ?? "?"} · ` +
      `visitorData ${visitor.source} (${instance.session.context.client.visitorData?.slice(0, 16) ?? "?"}…)`,
  );
  return instance;
}
