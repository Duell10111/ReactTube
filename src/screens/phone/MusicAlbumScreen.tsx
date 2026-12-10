import {NativeStackScreenProps} from "@react-navigation/native-stack";
import React, {useEffect} from "react";
import {View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {MusicBottomPlayerBar} from "@/components/music/MusicBottomPlayerBar";
import {MusicPlaylistHeader} from "@/components/music/MusicPlaylistHeader";
import {WatchPlaylistMenu} from "@/components/music/WatchPlaylistMenu";
import {MusicTrackList} from "@/components/music/sections/MusicTrackList";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {useWatchLibrary} from "@/context/WatchLibraryContext";
import useMusicAlbum from "@/hooks/music/useMusicAlbum";
import {RootStackParamList} from "@/navigation/RootStackNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "MusicAlbumScreen">;

export function MusicAlbumScreen({navigation, route}: Props) {
  const {albumId} = route.params;
  const {album, loading, error, reload} = useMusicAlbum(albumId);
  const {setPlaylistViaEndpoint} = useMusikPlayerContext();
  const {bottom, left, right} = useSafeAreaInsets();
  const playlistId = album?.playlistId;

  const {available: watchAvailable} = useWatchLibrary();

  // The watch syncs playlists, so the album is linked through its playlist id.
  // Without a watch the menu is left out: an empty `headerRight` still gets a
  // native button background on iOS that does nothing when tapped.
  useEffect(() => {
    navigation.setOptions({
      headerRight:
        playlistId && watchAvailable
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
        error={error}
        items={album?.data ?? []}
        loading={loading}
        onRetry={reload}
        testID={"music-album-list"}
        ListHeaderComponent={
          album ? (
            <MusicPlaylistHeader
              description={album.description}
              image={album.thumbnail}
              secondSubtitle={album.secondSubtitle}
              subtitle={album.subtitle}
              title={album.title}
              onPlayPress={
                album.playEndpoint
                  ? () => {
                      setPlaylistViaEndpoint(album.playEndpoint!);
                      navigation.navigate("MusicPlayerScreen");
                    }
                  : undefined
              }
            />
          ) : null
        }
      />
      <MusicBottomPlayerBar />
    </View>
  );
}
