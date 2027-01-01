# Notifications about new videos

Phones and tablets can notify about new videos of subscribed channels
(**Settings → New videos**, off by default). There is no server and no push
service: the app checks by itself in the background and shows local
notifications.

## How it works

1. `defineNewVideoTask()` (`src/notifications/newVideoNotifications.ts`) runs
   while the bundle loads, because the system may start the app only for the
   check, without rendering anything.
2. The check (`newVideoCheck.ts`) creates its own YouTube session from the
   stored account and loads the first page of the subscriptions feed: one
   request for all channels.
3. `newVideoModel.ts` compares it with the videos already known. The first check
   after switching on, or after changing the account or channel, only collects
   them. Opening the subscriptions tab marks its videos as known, too.
4. Up to three new videos get a notification each, more are summarized in one.
   Shorts are left out.
5. `NotificationHost` opens the video, or the subscriptions tab, on a tap.

## Limits

- The system decides when a check runs. The app asks for at least 60 minutes
  between two checks. iOS uses background processing tasks, which mostly run
  while the device is idle, so notifications can arrive many hours late there.
- iOS runs no checks after the app was closed in the app switcher until it is
  opened again, nor with Background App Refresh turned off.
- iOS simulators run no background tasks.
- Apple TV and Android TV are not supported.

## Free Apple accounts

`enableRemoteNotifications` is `false` in `app.json`. Otherwise the config plugin
adds the push entitlement (`aps-environment`), which free Apple accounts cannot
sign. Local notifications do not need it. Keep it off for sideloading.

## Testing on Android

A forced job does not skip the waiting time; WorkManager only schedules it
again. For a test, shorten the delay in `BackgroundTaskScheduler.kt` of
`expo-background-task` and build that package from source
(`expo.autolinking.android.buildFromSource` in `package.json`). Then switch the
setting on, leave the app, wait for the delay and run the job:

```sh
adb shell dumpsys jobscheduler | grep "JOB androidx.work.*reacttube"
adb shell cmd jobscheduler run -f -n androidx.work.systemjobscheduler \
  com.duell10111.reacttube <job id>
```
