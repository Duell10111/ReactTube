import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import {AndroidImportance} from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import {Platform} from "react-native";

import {checkForNewVideos, resetNewVideoState} from "./newVideoCheck";
import {type FeedVideo, type NewVideoNotice, toNotices} from "./newVideoModel";

import {getSettings} from "@/context/AppDataContext";
import {getUILanguageFromSettings, translate} from "@/localization/translation";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("NEW_VIDEOS");

const TASK_NAME = "new-subscription-videos";
const CHANNEL_ID = "new-videos";
/** A lower bound; the system decides when a check really runs. */
const CHECK_INTERVAL_MINUTES = 60;

export type NewVideoNotificationStatus =
  | "ready"
  /** The user turned notifications off for the app. */
  | "denied"
  /** The system does not run background tasks for the app. */
  | "restricted";

export const newVideoNotificationsSupported = true;

function toContent(
  notice: NewVideoNotice,
): Notifications.NotificationContentInput {
  if (notice.kind === "video") {
    const {id, title, channel} = notice.video;
    return {
      title: channel ?? title,
      body: channel ? title : undefined,
      data: {kind: "video", videoId: id},
    };
  }
  return {
    title: translate(
      getUILanguageFromSettings(getSettings() ?? {}),
      "notifications.newVideos.summary",
      {count: notice.count},
    ),
    body: notice.channels.join(", "),
    data: {kind: "subscriptions"},
  };
}

async function announce(videos: FeedVideo[]) {
  LOGGER.debug(`${videos.length} new videos`);
  // Reversed, so the newest one ends up on top.
  for (const notice of toNotices(videos).reverse()) {
    await Notifications.scheduleNotificationAsync({
      // One entry per video even if a check has to repeat.
      identifier: notice.kind === "video" ? notice.video.id : TASK_NAME,
      content: toContent(notice),
      trigger: Platform.OS === "android" ? {channelId: CHANNEL_ID} : null,
    });
  }
}

/**
 * Defines the background check. Has to run while the bundle loads: the system
 * may start the app only for this task, without rendering anything.
 */
export function defineNewVideoTask() {
  TaskManager.defineTask(TASK_NAME, async () => {
    try {
      if (getSettings()?.newVideoNotificationsEnabled) {
        await checkForNewVideos(announce);
      }
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error) {
      LOGGER.warn("Checking for new videos failed: ", error);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function getNewVideoNotificationStatus(): Promise<NewVideoNotificationStatus> {
  if (!(await Notifications.getPermissionsAsync()).granted) {
    return "denied";
  }
  return (await BackgroundTask.getStatusAsync()) ===
    BackgroundTask.BackgroundTaskStatus.Restricted
    ? "restricted"
    : "ready";
}

/** Asks for the permission and schedules the check; false if it was refused. */
export async function enableNewVideoNotifications(): Promise<boolean> {
  if (Platform.OS === "android") {
    // Android 13+ asks for the permission only once a channel exists.
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: translate(
        getUILanguageFromSettings(getSettings() ?? {}),
        "settings.newVideos",
      ),
      importance: AndroidImportance.DEFAULT,
    });
  }
  const {granted} = await Notifications.requestPermissionsAsync({
    ios: {allowAlert: true, allowSound: true},
  });
  if (!granted) {
    return false;
  }
  resetNewVideoState();
  await BackgroundTask.registerTaskAsync(TASK_NAME, {
    minimumInterval: CHECK_INTERVAL_MINUTES,
  });
  // The videos of now are the starting point; without this the first check in
  // the background would only collect them.
  checkForNewVideos(async () => {}).catch(error =>
    LOGGER.warn("Loading the known videos failed: ", error),
  );
  return true;
}

export async function disableNewVideoNotifications(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(TASK_NAME)) {
    await BackgroundTask.unregisterTaskAsync(TASK_NAME);
  }
  resetNewVideoState();
}
