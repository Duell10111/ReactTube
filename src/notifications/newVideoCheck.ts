import {createMMKV} from "react-native-mmkv";

import {
  accountFingerprint,
  type FeedVideo,
  findNewVideos,
  type NewVideoState,
  rememberVideos,
} from "./newVideoModel";

import {getSettings} from "@/context/AppDataContext";
import {parseObservedArrayHorizontalData} from "@/extraction/ArrayExtraction";
import {getStoredVisitorData} from "@/utils/InnertubeSession";
import {parseLanguage} from "@/utils/YTLanguages";
import {Innertube, UniversalCache, type YTTV} from "@/utils/Youtube";
import {
  applyChannel,
  readStoredAccount,
  toSessionCredentials,
} from "@/utils/accountSession";
import {withRequestTimeout} from "@/utils/network/connectivity";

const storage = createMMKV({id: "new-video-notifications"});
const stateKey = "state";

function readState(): NewVideoState | undefined {
  const value = storage.getString(stateKey);
  return value ? (JSON.parse(value) as NewVideoState) : undefined;
}

function currentAccount(): string | undefined {
  const stored = readStoredAccount();
  return stored
    ? accountFingerprint(stored.credentials.refresh_token, stored.pageId)
    : undefined;
}

function toFeedVideos(feed: YTTV.SubscriptionsFeed): FeedVideo[] {
  return parseObservedArrayHorizontalData(feed.items)
    .flatMap(shelf => shelf.parsedData)
    .flatMap(entry =>
      entry.type === "video" || entry.type === "reel"
        ? [
            {
              id: entry.id,
              title: entry.title,
              channel: entry.author?.name,
              short: entry.type === "reel",
            },
          ]
        : [],
    );
}

function remember(account: string, videos: readonly FeedVideo[]) {
  const state = rememberVideos(
    readState(),
    account,
    videos.map(video => video.id),
  );
  storage.set(stateKey, JSON.stringify(state));
}

/**
 * Marks the videos of a loaded subscriptions feed as known, so nothing the
 * user already saw in the app is announced later.
 */
export function rememberSubscriptionsFeed(feed: YTTV.SubscriptionsFeed) {
  const account = currentAccount();
  if (account && getSettings()?.newVideoNotificationsEnabled) {
    remember(account, toFeedVideos(feed));
  }
}

/** Forgets the known videos; the next feed becomes the new starting point. */
export function resetNewVideoState() {
  storage.remove(stateKey);
}

/**
 * A session of its own: the background task runs without the React tree. A
 * refreshed access token is not stored; the app refreshes its own when needed.
 */
async function createSignedInSession(
  account: NonNullable<ReturnType<typeof readStoredAccount>>,
): Promise<Innertube> {
  const youtube = await Innertube.create({
    lang: parseLanguage(getSettings() ?? {}).key,
    cache: new UniversalCache(true),
    visitor_data: getStoredVisitorData(),
    fetch: withRequestTimeout(fetch),
    // Only playback needs the player script.
    retrieve_player: false,
  });
  applyChannel(youtube, account.pageId);
  await youtube.session.signIn(toSessionCredentials(account.credentials));
  return youtube;
}

/**
 * Loads the subscriptions feed and hands videos published since the last check
 * to `announce`. They count as known only after it succeeded, so a failure
 * announces them again next time.
 */
export async function checkForNewVideos(
  announce: (videos: FeedVideo[]) => Promise<void>,
): Promise<void> {
  const stored = readStoredAccount();
  const account = currentAccount();
  if (!stored || !account) {
    return;
  }
  const youtube = await createSignedInSession(stored);
  const videos = toFeedVideos(await youtube.tv.getSubscriptionsFeed());
  await announce(findNewVideos(readState(), account, videos));
  remember(account, videos);
}
