/**
 * TVs show no notifications from apps, and `expo-notifications` has no tvOS
 * native module, so nothing here may import it.
 */
import type {NewVideoNotificationStatus} from "./newVideoNotifications";

export type {NewVideoNotificationStatus};

export const newVideoNotificationsSupported = false;

export function defineNewVideoTask() {}

export async function getNewVideoNotificationStatus(): Promise<NewVideoNotificationStatus> {
  return "restricted";
}

export async function enableNewVideoNotifications(): Promise<boolean> {
  return false;
}

export async function disableNewVideoNotifications(): Promise<void> {}
