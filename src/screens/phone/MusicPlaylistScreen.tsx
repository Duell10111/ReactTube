import {useIsFocused} from "@react-navigation/native";
import {NativeStackScreenProps} from "@react-navigation/native-stack";
import React, {useCallback, useEffect, useMemo, useRef} from "react";
import {Platform, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import usePlaylistDetails from "../../hooks/music/useMusicPlaylistDetails";

import {MusicBottomPlayerBar} from "@/components/music/MusicBottomPlayerBar";
import {MusicPlaylistHeader} from "@/components/music/MusicPlaylistHeader";
import {WatchPlaylistMenu} from "@/components/music/WatchPlaylistMenu";
import {ImportLinkBanner} from "@/components/music/import/ImportLinkBanner";
import {MusicTrackList} from "@/components/music/sections/MusicTrackList";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {useWatchLibrary} from "@/context/WatchLibraryContext";
import {isLocalPlaylist} from "@/downloader/DBData";
import {
  normalizeTargetPlaylistId,
  usePlaylistImportLink,
} from "@/downloader/PlaylistImportDatabase";
import {VideoData} from "@/extraction/Types";
import {watchPlaylistId} from "@/extraction/navigationEndpoint";
import {addPlaylistChangeListener} from "@/hooks/playlist/playlistChangeEvents";
import {RootStackParamList} from "@/navigation/RootStackNavigator";
import {YTNodes} from "@/utils/Youtube";

type Props = NativeStackScreenProps<RootStackParamList, "MusicPlaylistScreen">;

export function MusicPlaylistScreen({navigation, route}: Props) {
  const {playlistId} = route.params;
  const {
    playlist,
    items,
    fetchMore,
    liked,
    togglePlaylistLike,
    deleteItemFromPlaylist,
    loading,
    error,
    reload,
  } = usePlaylistDetails(playlistId);
  const {bottom, left, right} = useSafeAreaInsets();
  const {setPlaylistViaEndpoint, setCurrentItem} = useMusikPlayerContext();
  // Playlists imported from Spotify, Amazon Music, a file or a list can be
  // synced with their source again (phone/tablet only).
  const importLink = usePlaylistImportLink(playlistId);

  // A sync or another screen may change this playlist while it is covered;
  // it then loads again once it is visible.
  const isFocused = useIsFocused();
  const focusedRef = useRef(isFocused);
  focusedRef.current = isFocused;
  const changedWhileAway = useRef(false);
  useEffect(
    () =>
      addPlaylistChangeListener(changedId => {
        if (
          !focusedRef.current &&
          normalizeTargetPlaylistId(changedId) ===
            normalizeTargetPlaylistId(playlistId)
        ) {
          changedWhileAway.current = true;
        }
      }),
    [playlistId],
  );
  useEffect(() => {
    if (isFocused && changedWhileAway.current) {
      changedWhileAway.current = false;
      reload();
    }
  }, [isFocused, reload]);

  // A locally stored playlist carries no play endpoint. Starting its first
  // track is equivalent: the player fills the queue from `localPlaylistId`.
  const firstTrack = useMemo(
    () => items.find((item): item is VideoData => item.type === "video"),
    [items],
  );

  const playAll = useCallback(() => {
    if (playlist?.playEndpoint) {
      setPlaylistViaEndpoint(playlist.playEndpoint);
    } else if (firstTrack && !isLocalPlaylist(playlistId)) {
      // The header's play button can come without an endpoint (see
      // `navigationEndpoint.ts`). Starting the first track inside the
      // playlist keeps YouTube's queue for it; the track alone would get a
      // radio of similar songs instead.
      setPlaylistViaEndpoint(
        new YTNodes.NavigationEndpoint({
          watchEndpoint: {
            videoId: firstTrack.id,
            playlistId: watchPlaylistId(playlistId),
          },
        }),
      );
    } else if (firstTrack) {
      setCurrentItem(firstTrack);
    } else {
      return;
    }
    navigation.navigate("MusicPlayerScreen");
  }, [
    firstTrack,
    navigation,
    playlist,
    playlistId,
    setCurrentItem,
    setPlaylistViaEndpoint,
  ]);

  // The header menu only holds Apple Watch actions. Without a watch it is
  // left out entirely: an empty `headerRight` still gets a native button
  // background on iOS that does nothing when tapped.
  const {available: watchAvailable} = useWatchLibrary();
  useEffect(() => {
    navigation.setOptions({
      headerRight: watchAvailable
        ? () => <WatchPlaylistMenu playlistId={playlistId} />
        : undefined,
    });
  }, [navigation, playlistId, watchAvailable]);

  return (
    <View
      style={{
        flex: 1,
        paddingBottom: bottom,
        paddingLeft: left,
        paddingRight: right,
      }}>
      <MusicTrackList
        editable={playlist?.editable}
        error={error}
        items={items}
        loading={loading}
        onEndReached={fetchMore}
        onRemoveItem={item => deleteItemFromPlaylist(item)}
        onRetry={reload}
        testID={"music-playlist-list"}
        ListHeaderComponent={
          playlist ? (
            <>
              <MusicPlaylistHeader
                description={playlist.description}
                image={playlist.thumbnailImage}
                saved={liked}
                subtitle={playlist.subtitle}
                title={playlist.title}
                onSavePress={togglePlaylistLike}
                onPlayPress={
                  playlist.playEndpoint || firstTrack ? playAll : undefined
                }
              />
              {importLink && !Platform.isTV ? (
                <ImportLinkBanner
                  link={importLink}
                  onSync={() =>
                    navigation.navigate("MusicPlaylistImportScreen", {
                      linkId: importLink.id,
                    })
                  }
                />
              ) : null}
            </>
          ) : null
        }
      />
      <MusicBottomPlayerBar />
    </View>
  );
}
