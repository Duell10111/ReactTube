import * as Notifications from "expo-notifications";
import {useEffect, useState} from "react";

import {navigationRef} from "./navigationRef";

import {useVideoSession} from "@/context/VideoSessionContext";
import useOpenVideo from "@/hooks/video/useOpenVideo";
import {parseNotificationData} from "@/notifications/newVideoModel";

/** The root stack only offers its screens once the app finished starting. */
function isAppReady(): boolean {
  return (
    navigationRef.isReady() &&
    !!navigationRef.getRootState()?.routeNames?.includes("Home")
  );
}

/**
 * Opens what a tapped notification is about. Renders nothing; it sits in the
 * navigation container beside the navigator, like the watch host.
 */
export default function NotificationHost() {
  const response = Notifications.useLastNotificationResponse();
  const openVideo = useOpenVideo();
  const {minimize} = useVideoSession();
  const [ready, setReady] = useState(isAppReady);

  useEffect(() => {
    const update = () => setReady(isAppReady());
    // Effects of children run before the container reports ready, so both
    // events are needed to catch every order.
    const unsubscribe = [
      navigationRef.addListener("ready", update),
      navigationRef.addListener("state", update),
    ];
    update();
    return () => unsubscribe.forEach(stop => stop());
  }, []);

  useEffect(() => {
    if (!response || !ready) {
      return;
    }
    // Native keeps the last tap; without this, a remounted app would open the
    // video a second time.
    Notifications.clearLastNotificationResponse();
    const target = parseNotificationData(
      response.notification.request.content.data,
    );
    if (target?.kind === "video") {
      // A short would play on underneath the video.
      if (
        navigationRef.getCurrentRoute()?.name === "VideoScreen" &&
        navigationRef.canGoBack()
      ) {
        navigationRef.goBack();
      }
      openVideo({videoId: target.videoId});
    } else if (target?.kind === "subscriptions") {
      minimize();
      navigationRef.navigate("Home", {screen: "Subscriptions"});
    }
  }, [minimize, openVideo, ready, response]);

  return null;
}
