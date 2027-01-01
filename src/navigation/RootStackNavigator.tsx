import {NavigatorScreenParams} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  NativeStackNavigationProp,
} from "@react-navigation/native-stack";
import React, {useCallback, useEffect, useRef} from "react";
import {Platform} from "react-native";

import SettingsNavigator, {SettingsStackParamList} from "./SettingsNavigator";
import {navigationRef} from "./navigationRef";

import {VideoMenuScreen} from "@/components/general/VideoMenu";
import {PlaylistManagerContextMenu} from "@/components/playlists/tv/PlaylistManagerContextMenu";
import {HistoryScreen} from "@/components/screens/phone/HistoryScreen";
import {VideoSidePanelScreen} from "@/components/video/tv/VideoSidePanelScreen";
import {VideoPlayerLanguage} from "@/components/video/videoPlayer/settings/VideoPlayerLanguage";
import {VideoPlayerQuality} from "@/components/video/videoPlayer/settings/VideoPlayerQuality";
import {VideoPlayerResolution} from "@/components/video/videoPlayer/settings/VideoPlayerResolution";
import {VideoPlayerSettings} from "@/components/video/videoPlayer/settings/VideoPlayerSettings";
import {VideoPlayerSpeed} from "@/components/video/videoPlayer/settings/VideoPlayerSpeed";
import {VideoPlayerSponsorBlock} from "@/components/video/videoPlayer/settings/VideoPlayerSponsorBlock";
import {VideoPlayerSubtitles} from "@/components/video/videoPlayer/settings/VideoPlayerSubtitles";
import {useAccountContext} from "@/context/AccountContext";
import {opensInVideoSession} from "@/context/videoSessionModel";
import {ElementData} from "@/extraction/Types";
import type {SubscribedChannel} from "@/extraction/subscribedChannels";
import useAppInit from "@/hooks/general/useAppInit";
import {useTranslation} from "@/localization";
import ChannelScreen from "@/screens/ChannelScreen";
import HomeWrapperScreen from "@/screens/HomeWrapperScreen";
import LibraryScreen from "@/screens/LibraryScreen";
import LoadingScreen from "@/screens/LoadingScreen";
import LoginScreen from "@/screens/LoginScreen";
import PlaylistScreen from "@/screens/PlaylistScreen";
import SearchScreen from "@/screens/SearchScreen";
import SubscribedChannelsScreen from "@/screens/SubscribedChannelsScreen";
import {ActiveDownloadScreen} from "@/screens/phone/ActiveDownloadScreen";
import {LibraryPlaylistsScreen} from "@/screens/phone/LibraryPlaylistsScreen";
import {MusicAlbumScreen} from "@/screens/phone/MusicAlbumScreen";
import {MusicChannelScreen} from "@/screens/phone/MusicChannelScreen";
import {MusicLibraryScreen} from "@/screens/phone/MusicLibraryScreen";
import {MusicPlayerScreen} from "@/screens/phone/MusicPlayerScreen";
import {MusicPlaylistImportScreen} from "@/screens/phone/MusicPlaylistImportScreen";
import {MusicPlaylistScreen} from "@/screens/phone/MusicPlaylistScreen";
import {MusicSearchScreen} from "@/screens/phone/MusicSearchScreen";
import VideoScreenWrapper from "@/screens/phone/VideoScreenWrapper";
import {WatchLibraryScreen} from "@/screens/phone/WatchLibraryScreen";
import {LaunchAccountScreen} from "@/screens/tv/LaunchAccountScreen";
import TVVideoScreenWrapper from "@/screens/tv/VideoScreenWrapper";
import type {PrimaryRouteName} from "@/ui/navigation/destinations";
import {useAppTheme} from "@/ui/theme";
import {YTNodes} from "@/utils/Youtube";

export type RootStackParamList = {
  LoadingScreen: undefined;
  /** TV only: asks who is watching before any other screen exists. */
  LaunchAccountScreen: undefined;
  /** `screen` picks a tab of the phone and tablet tab bar. */
  Home: {screen: PrimaryRouteName} | undefined;
  VideoScreen: {
    videoId: string;
    navEndpoint?: YTNodes.NavigationEndpoint;
    reel?: boolean;
    startSeconds?: number;
  };
  ChannelScreen: {channelId: string};
  PlaylistScreen: {playlistId: string};
  Search: {initialQuery?: string} | undefined;
  SubscriptionScreen: undefined;
  SubscribedChannelsScreen: {channels: SubscribedChannel[]};
  History: undefined;
  LibraryScreen: undefined;
  LibraryPlaylists: undefined;
  SettingsScreen: NavigatorScreenParams<SettingsStackParamList> | undefined;
  LoginScreen: undefined;
  // TV
  VideoMenuContext: {element: ElementData};
  PlaylistManagerContextMenu: {videoId: string};
  VideoPlayerSettings: undefined;
  VideoPlayerInfo: undefined;
  VideoPlayerPlaySpeed: undefined;
  VideoPlayerLanguage: undefined;
  VideoPlayerResolution: undefined;
  VideoPlayerQuality: undefined;
  VideoPlayerSubtitles: undefined;
  VideoPlayerSponsorBlock: undefined;
  // Downloads
  ActiveDownloadScreen: undefined;
  WatchLibraryScreen:
    | {tab?: "downloads" | "playlists" | "transfers"}
    | undefined;
  DownloadPlayer: {id: string};
  // Music Screens
  MusicPlaylistScreen: {playlistId: string};
  MusicChannelScreen: {artistId: string};
  MusicAlbumScreen: {albumId: string};
  MusicSearchScreen: {initialQuery?: string} | undefined;
  MusicLibraryScreen: undefined;
  MusicPlayerScreen: undefined;
  /** Phone/tablet only; `linkId` syncs an imported playlist again. */
  MusicPlaylistImportScreen: {linkId?: string} | undefined;
};

export type RootNavProp = NativeStackNavigationProp<RootStackParamList>;

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function RootStackNavigator() {
  const {init} = useAppInit();
  const {launchChoicePending, finishLaunchChoice} = useAccountContext();
  const openAccountsRef = useRef(false);

  const manageAccounts = useCallback(() => {
    openAccountsRef.current = true;
    finishLaunchChoice();
  }, [finishLaunchChoice]);

  useEffect(() => {
    // The account list exists only once the question is gone.
    if (!launchChoicePending && openAccountsRef.current) {
      openAccountsRef.current = false;
      navigationRef.navigate("LoginScreen");
    }
  }, [launchChoicePending]);

  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <Stack.Navigator screenOptions={Platform.isTV ? {headerShown: false} : {}}>
      {!init ? (
        <Stack.Screen
          name={"LoadingScreen"}
          component={LoadingScreen}
          options={{headerShown: false}}
        />
      ) : launchChoicePending ? (
        <Stack.Screen
          name={"LaunchAccountScreen"}
          options={{headerShown: false}}>
          {() => <LaunchAccountScreen onManageAccounts={manageAccounts} />}
        </Stack.Screen>
      ) : (
        <>
          <Stack.Screen
            name={"Home"}
            component={HomeWrapperScreen}
            options={!Platform.isTV ? {headerShown: false} : undefined}
          />
          <Stack.Screen
            name={"VideoScreen"}
            component={
              Platform.isTV ? TVVideoScreenWrapper : VideoScreenWrapper
            }
            options={({route}) => ({
              title: t("navigation.video"),
              // On phones and tablets the route only hands the video to the
              // watch host and disappears again, so it shows nothing and does
              // not animate; see `VideoScreenWrapper`.
              ...(opensInVideoSession({
                isTV: Platform.isTV,
                reel: route.params.reel,
              })
                ? {headerShown: false, animation: "none" as const}
                : {}),
            })}
          />
          <Stack.Screen
            name={"ChannelScreen"}
            component={ChannelScreen}
            options={{title: t("navigation.channel")}}
          />
          <Stack.Screen
            name={"SubscribedChannelsScreen"}
            component={SubscribedChannelsScreen}
            options={{title: t("subscriptions.channels.all")}}
          />
          <Stack.Screen
            name={"PlaylistScreen"}
            component={PlaylistScreen}
            options={{title: t("navigation.playlist")}}
          />
          <Stack.Screen
            name={"Search"}
            component={SearchScreen}
            options={{title: t("navigation.search")}}
          />
          {Platform.isTV ? (
            <>
              <Stack.Screen
                name={"VideoMenuContext"}
                component={VideoMenuScreen}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"PlaylistManagerContextMenu"}
                component={PlaylistManagerContextMenu}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerSettings"}
                component={VideoPlayerSettings}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerInfo"}
                component={VideoSidePanelScreen}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerPlaySpeed"}
                component={VideoPlayerSpeed}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerLanguage"}
                component={VideoPlayerLanguage}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerResolution"}
                component={VideoPlayerResolution}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerQuality"}
                component={VideoPlayerQuality}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerSubtitles"}
                component={VideoPlayerSubtitles}
                options={{presentation: "transparentModal"}}
              />
              <Stack.Screen
                name={"VideoPlayerSponsorBlock"}
                component={VideoPlayerSponsorBlock}
                options={{presentation: "transparentModal"}}
              />
            </>
          ) : null}
          <Stack.Screen
            name={"History"}
            component={HistoryScreen}
            options={{title: t("navigation.history")}}
          />
          <Stack.Screen
            name={"LibraryScreen"}
            component={LibraryScreen}
            options={{title: t("navigation.library")}}
          />
          <Stack.Screen
            name={"LibraryPlaylists"}
            component={LibraryPlaylistsScreen}
            options={{title: t("navigation.playlists")}}
          />
          <Stack.Screen
            name={"SettingsScreen"}
            component={SettingsNavigator}
            // The nested settings stack renders its own header.
            options={{headerShown: false}}
          />
          <Stack.Screen
            name={"LoginScreen"}
            component={LoginScreen}
            options={{title: t("navigation.login")}}
          />
          {/* Download Screens*/}
          <Stack.Screen
            name={"ActiveDownloadScreen"}
            component={ActiveDownloadScreen}
            options={{headerTitle: t("navigation.activeDownloads")}}
          />
          <Stack.Screen
            name={"WatchLibraryScreen"}
            component={WatchLibraryScreen}
            options={{headerTitle: t("navigation.watchLibrary")}}
          />
          {/* Music Screens*/}
          <Stack.Screen
            name={"MusicLibraryScreen"}
            component={MusicLibraryScreen}
            options={{title: t("navigation.musicLibrary")}}
          />
          <Stack.Screen
            name={"MusicSearchScreen"}
            component={MusicSearchScreen}
            options={{title: t("navigation.musicSearch")}}
          />
          <Stack.Screen
            name={"MusicPlaylistScreen"}
            component={MusicPlaylistScreen}
            options={{title: t("navigation.musicPlaylist")}}
          />
          {!Platform.isTV ? (
            <Stack.Screen
              name={"MusicPlaylistImportScreen"}
              component={MusicPlaylistImportScreen}
              options={{title: t("navigation.musicPlaylistImport")}}
            />
          ) : null}
          <Stack.Screen
            name={"MusicChannelScreen"}
            component={MusicChannelScreen}
            options={{title: t("navigation.musicChannel")}}
          />
          <Stack.Screen
            name={"MusicAlbumScreen"}
            component={MusicAlbumScreen}
            options={{title: t("navigation.musicChannel")}}
          />
          <Stack.Screen
            name={"MusicPlayerScreen"}
            component={MusicPlayerScreen}
            options={{
              title: t("navigation.musicPlayer"),
              contentStyle: {backgroundColor: theme.colors.surfaceRaised},
              headerStyle: {backgroundColor: theme.colors.surfaceRaised},
            }}
          />
        </>
      )}
    </Stack.Navigator>
  );
}
