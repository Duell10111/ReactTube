import {NavigationContainer} from "@react-navigation/native";
import React from "react";
import {StyleSheet, View} from "react-native";

import AccountSwitchHost from "./AccountSwitchHost";
import DeepLinkHost from "./DeepLinkHost";
import NotificationHost from "./NotificationHost";
import RootStackNavigator from "./RootStackNavigator";
import {navigationRef} from "./navigationRef";

import PhoneWatchHost from "@/components/video/phone/PhoneWatchHost";
import {PlaylistManagerContext} from "@/context/PlaylistManagerContext";
import {VideoDownloadSheetProvider} from "@/context/VideoDownloadSheetContext";
import {VideoMenuProvider} from "@/context/VideoMenuContext";
import {useVideoSession} from "@/context/VideoSessionContext";
import {navigationTheme} from "@/ui/theme";

export default function Navigation() {
  const {session} = useVideoSession();
  // The expanded player covers every screen; screen readers must not reach
  // the screens underneath it.
  const covered = session?.presentation === "expanded";

  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme}>
      {/*
       * Inside the container on purpose: the manager renders its bottom sheet
       * next to the navigator, and the playlist rows in it are media rows that
       * navigate. Above the container they had no navigation object and saving
       * a video crashed. The video menu sits inside it for the same reason and
       * because it opens the manager's playlist picker. The watch host is in
       * there as well: its watch-next feed, channel links, and menus navigate.
       */}
      <PlaylistManagerContext>
        {/* Outside the video menu, whose entry opens the download sheet. */}
        <VideoDownloadSheetProvider>
          <VideoMenuProvider>
            <View
              accessibilityElementsHidden={covered}
              importantForAccessibility={
                covered ? "no-hide-descendants" : "auto"
              }
              style={styles.navigator}>
              <RootStackNavigator />
            </View>
            <PhoneWatchHost />
            <NotificationHost />
            <AccountSwitchHost />
            <DeepLinkHost />
          </VideoMenuProvider>
        </VideoDownloadSheetProvider>
      </PlaylistManagerContext>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  navigator: {
    flex: 1,
  },
});
