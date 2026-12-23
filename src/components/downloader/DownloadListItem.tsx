import {useNavigation} from "@react-navigation/native";
import {useState} from "react";
import {StyleSheet, View} from "react-native";
import {IconButton, Menu} from "react-native-paper";

import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {useWatchLibrary} from "@/context/WatchLibraryContext";
import {deleteVideo} from "@/downloader/DBData";
import {ElementData} from "@/extraction/Types";
import useOpenVideo from "@/hooks/video/useOpenVideo";
import {useTranslation} from "@/localization";
import {NativeStackProp} from "@/navigation/types";
import {MediaRow} from "@/ui/patterns";
import {useAppTheme} from "@/ui/theme";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

interface DownloadListItemProps {
  data: ElementData;
  /** Video downloads open the video player, music the music player. */
  kind?: "audio" | "video";
}

export function DownloadListItem({
  data,
  kind = "audio",
}: DownloadListItemProps) {
  const {available: watchAvailable, transferVideos} = useWatchLibrary();
  const {setCurrentItem} = useMusikPlayerContext();
  const navigation = useNavigation<NativeStackProp>();
  const openVideo = useOpenVideo();
  const [showMenu, setShowMenu] = useState(false);
  const {theme} = useAppTheme();
  const {t} = useTranslation();

  const open = () => {
    if (data.type === "video" && kind === "video") {
      openVideo({videoId: data.id});
    } else if (data.type === "video") {
      setCurrentItem(data);
      navigation.navigate("MusicPlayerScreen");
    } else if (data.type === "playlist") {
      navigation.navigate("MusicPlaylistScreen", {playlistId: data.id});
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <MediaRow element={data} onPress={open} />
      </View>
      {data.type === "video" && data.originalNode.type === "Local" ? (
        <Menu
          visible={showMenu}
          onDismiss={() => setShowMenu(false)}
          anchor={
            <IconButton
              accessibilityLabel={t("media.moreOptions")}
              icon={"dots-vertical"}
              iconColor={theme.colors.textPrimary}
              size={24}
              onPress={() => setShowMenu(true)}
            />
          }>
          {watchAvailable && kind === "audio" ? (
            <Menu.Item
              onPress={() => {
                setShowMenu(false);
                const started = transferVideos([data.id]);
                showMessage(
                  started > 0
                    ? {type: "success", message: t("watch.uploadStarted")}
                    : {type: "warning", message: t("watch.uploadFailed")},
                );
              }}
              title={t("downloads.upload")}
              leadingIcon={"upload"}
            />
          ) : null}
          <Menu.Item
            onPress={() => {
              setShowMenu(false);
              deleteVideo(data.id).catch(console.warn);
            }}
            title={t("downloads.remove")}
            leadingIcon={"delete"}
          />
        </Menu>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
  },
  row: {
    flex: 1,
  },
});
