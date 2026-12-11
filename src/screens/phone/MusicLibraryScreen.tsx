import {useNavigation} from "@react-navigation/native";
import React, {useCallback, useEffect, useLayoutEffect} from "react";
import {FlatList, ListRenderItem, Platform, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {MusicBottomPlayerBar} from "@/components/music/MusicBottomPlayerBar";
import {MusicLibraryListItem} from "@/components/music/MusicLibraryListItem";
import {ElementData} from "@/extraction/Types";
import useMusicLibrary from "@/hooks/music/useMusicLibrary";
import {useTranslation} from "@/localization";
import {RootNavProp} from "@/navigation/RootStackNavigator";
import {AppIconButton, EmptyState} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

export function MusicLibraryScreen() {
  const {data, fetchContinuation} = useMusicLibrary();
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  const {bottom, left, right} = useSafeAreaInsets();
  const navigation = useNavigation<RootNavProp>();

  // The import needs text or file input, so it is offered on phones and
  // tablets only.
  const openImport = useCallback(
    () => navigation.navigate("MusicPlaylistImportScreen"),
    [navigation],
  );
  useLayoutEffect(() => {
    if (Platform.isTV) {
      return;
    }
    navigation.setOptions({
      headerRight: () => (
        <AppIconButton
          accessibilityLabel={t("musicImport.open")}
          icon={"playlist-add"}
          testID={"music-library-import"}
          onPress={openImport}
        />
      ),
    });
  }, [navigation, openImport, t]);

  useEffect(() => {
    if (data) {
      fetchContinuation();
    }
  }, [data]);

  const renderItem = useCallback<ListRenderItem<ElementData>>(({item}) => {
    return <MusicLibraryListItem data={item} />;
  }, []);

  return (
    <View
      style={{
        flex: 1,
        paddingBottom: bottom,
        paddingLeft: left,
        paddingRight: right,
      }}>
      <FlatList
        ListEmptyComponent={
          <EmptyState
            actionLabel={Platform.isTV ? undefined : t("musicImport.open")}
            message={t("music.library.empty.message")}
            title={t("music.library.empty.title")}
            onAction={Platform.isTV ? undefined : openImport}
          />
        }
        contentContainerStyle={{
          flexGrow: 1,
          gap: theme.spacing.xs,
          padding: theme.spacing.md,
        }}
        data={data}
        renderItem={renderItem}
        onEndReached={fetchContinuation}
      />
      <MusicBottomPlayerBar />
    </View>
  );
}
