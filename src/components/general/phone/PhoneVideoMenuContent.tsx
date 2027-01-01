import {MaterialIcons} from "@expo/vector-icons";
import {BottomSheetView} from "@gorhom/bottom-sheet";
import {Image} from "expo-image";
import React from "react";
import {StyleSheet, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import type {VideoDownloadTarget} from "@/components/downloader/VideoDownloadSheetContent";
import type {ElementData} from "@/extraction/Types";
import useFeedbackEntries from "@/hooks/general/useFeedbackEntries";
import useVideoMenuActions from "@/hooks/general/useVideoMenuActions";
import type {VideoMenuAction} from "@/hooks/general/videoMenuModel";
import {useTranslation} from "@/localization";
import {AppListItem, AppText, Divider} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

type IconName = React.ComponentProps<typeof MaterialIcons>["name"];

function actionIcon(action: VideoMenuAction): IconName | undefined {
  const type = action.kind === "youtube" ? action.entry.type : action.kind;
  switch (type) {
    case "addToPlaylist":
      return "playlist-add";
    case "addToWatchLater":
      return "watch-later";
    default:
      return undefined;
  }
}

interface PhoneVideoMenuContentProps {
  element: ElementData;
  onOpenChannel: (channelId: string) => void;
  onAddToPlaylist: (videoId: string) => void;
  onClose: () => void;
  /**
   * Opens the download sheet. Passed in rather than read from context: the
   * sheet renders in the bottom sheet portal host, above the download sheet
   * provider, so the context is not reachable here.
   */
  onDownload?: (target: VideoDownloadTarget) => void;
}

/**
 * Body of the phone video menu sheet. The entries match the TV side panel
 * (`VideoMenu`), only laid out as a touch action list.
 */
export function PhoneVideoMenuContent({
  element,
  onOpenChannel,
  onAddToPlaylist,
  onClose,
  onDownload,
}: PhoneVideoMenuContentProps) {
  const {data, actions, showChannel, openChannel, actionTitle, runAction} =
    useVideoMenuActions(element);
  const {feedbackEntries, sendFeedback} = useFeedbackEntries(element);
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <BottomSheetView
      style={{paddingBottom: insets.bottom + theme.spacing.md}}
      testID={"phone-video-menu"}>
      <View
        style={[
          styles.header,
          {
            gap: theme.spacing.md,
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.md,
          },
        ]}>
        <Image
          accessibilityIgnoresInvertColors
          contentFit={"cover"}
          source={
            data.thumbnailImage?.url
              ? {uri: data.thumbnailImage.url}
              : undefined
          }
          style={[
            styles.thumbnail,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderRadius: theme.radii.card,
            },
          ]}
        />
        <View style={styles.headerText}>
          <AppText numberOfLines={2} variant={"titleSmall"}>
            {data.title}
          </AppText>
          {data.author?.name ? (
            <AppText
              color={"textSecondary"}
              numberOfLines={1}
              variant={"bodySmall"}>
              {data.author.name}
            </AppText>
          ) : null}
        </View>
      </View>
      <Divider />
      {showChannel ? (
        <AppListItem
          icon={"account-circle"}
          onPress={() => openChannel(onOpenChannel)}
          title={t("menu.channel")}
        />
      ) : null}
      {actions.map((action, index) => (
        <AppListItem
          icon={actionIcon(action)}
          key={action.kind + index}
          onPress={() => runAction(action, {onDone: onClose, onAddToPlaylist})}
          title={actionTitle(action)}
        />
      ))}
      {onDownload && element.type === "video" ? (
        <AppListItem
          icon={"download"}
          onPress={() => {
            onClose();
            onDownload({
              videoId: data.id,
              title: data.title,
              thumbnailUrl: data.thumbnailImage?.url,
            });
          }}
          title={t("video.action.download")}
        />
      ) : null}
      {/* Last, because they may load after the sheet has opened. */}
      {feedbackEntries.map(entry => (
        <AppListItem
          icon={"not-interested"}
          key={entry.text}
          onPress={() => sendFeedback(entry, onClose)}
          title={entry.text}
        />
      ))}
    </BottomSheetView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
  },
  thumbnail: {
    width: 112,
    aspectRatio: 16 / 9,
  },
  headerText: {
    flex: 1,
  },
});
