import {StackActions} from "@react-navigation/native";
import {NativeStackScreenProps} from "@react-navigation/native-stack";
import React, {useCallback, useEffect} from "react";
import {View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {MusicBottomPlayerBar} from "@/components/music/MusicBottomPlayerBar";
import {ImportProgressStep} from "@/components/music/import/ImportProgressStep";
import {
  ImportResultStep,
  type ImportResultAction,
} from "@/components/music/import/ImportResultStep";
import {ImportReview} from "@/components/music/import/ImportReview";
import {ImportSourceStep} from "@/components/music/import/ImportSourceStep";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {defaultThumbnail} from "@/downloader/DBData";
import type {VideoData} from "@/extraction/Types";
import usePlaylistImport from "@/hooks/music/usePlaylistImport";
import {type TranslationKey, useTranslation} from "@/localization";
import type {ImportErrorCode} from "@/musicImport/importErrors";
import type {MusicCandidate} from "@/musicImport/types";
import {RootStackParamList} from "@/navigation/RootStackNavigator";

type Props = NativeStackScreenProps<
  RootStackParamList,
  "MusicPlaylistImportScreen"
>;

const ERROR_MESSAGES: Record<ImportErrorCode, TranslationKey> = {
  amazonLink: "musicImport.error.amazonLink",
  spotifyNotFound: "musicImport.error.spotifyNotFound",
  spotifyUnavailable: "musicImport.error.spotifyUnavailable",
  spotifyFormat: "musicImport.error.spotifyFormat",
  csvNoTitle: "musicImport.error.csvNoTitle",
  noTracks: "musicImport.error.noTracks",
  loadFailed: "musicImport.error.loadFailed",
  notSignedIn: "musicImport.error.notSignedIn",
  saveFailed: "musicImport.error.saveFailed",
  otherAccount: "musicImport.error.otherAccount",
  targetMissing: "musicImport.error.targetMissing",
  syncFailed: "musicImport.error.syncFailed",
};

/** A search result as a playable music item, for previews. */
function toVideoData(candidate: MusicCandidate): VideoData {
  return {
    originalNode: {type: "MusicImportCandidate"} as VideoData["originalNode"],
    type: "video",
    id: candidate.videoId,
    title: candidate.title,
    music: true,
    author: candidate.artists[0]
      ? {id: "", name: candidate.artists[0]}
      : undefined,
    durationSeconds: candidate.durationMs
      ? Math.round(candidate.durationMs / 1000)
      : undefined,
    thumbnailImage: candidate.thumbnailUrl
      ? {url: candidate.thumbnailUrl, width: 120, height: 120}
      : defaultThumbnail,
  };
}

/**
 * Imports a playlist from Spotify, Amazon Music (via CSV), a CSV export or a
 * pasted track list, and syncs an imported playlist again (`linkId`).
 * Phone/tablet only.
 */
export function MusicPlaylistImportScreen({navigation, route}: Props) {
  const linkId = route.params?.linkId;
  const importer = usePlaylistImport();
  const {t} = useTranslation();
  const {bottom, left, right} = useSafeAreaInsets();
  const {setCurrentItem} = useMusikPlayerContext();

  const {startSync} = importer;
  useEffect(() => {
    if (linkId) {
      startSync(linkId);
    }
  }, [linkId, startSync]);

  useEffect(() => {
    navigation.setOptions({
      title:
        importer.mode === "sync"
          ? t("musicImport.sync.action")
          : t("navigation.musicPlaylistImport"),
    });
  }, [importer.mode, navigation, t]);

  const preview = useCallback(
    (candidate: MusicCandidate) => setCurrentItem(toVideoData(candidate)),
    [setCurrentItem],
  );

  const openPlaylist = (playlistId: string) =>
    navigation.dispatch(
      StackActions.replace("MusicPlaylistScreen", {playlistId}),
    );

  const content = () => {
    switch (importer.phase) {
      case "idle":
      case "syncSource": {
        const syncing = importer.mode === "sync" && importer.sync;
        return (
          <ImportSourceStep
            draft={syncing ? undefined : importer.draft}
            message={
              syncing
                ? t("musicImport.sync.sourceMessage")
                : t("musicImport.source.message")
            }
            showSourceHints={!syncing}
            title={
              syncing
                ? t("musicImport.sync.sourceTitle", {
                    name: importer.sync!.link.sourceName,
                  })
                : t("musicImport.source.title")
            }
            onDiscardDraft={importer.discardDraft}
            onPickFile={importer.submitFile}
            onResumeDraft={importer.resumeDraft}
            onSubmitText={text =>
              importer.submitInput(text, t("musicImport.defaultName"))
            }
          />
        );
      }
      case "loadingSource":
        return <ImportProgressStep title={t("musicImport.loading")} />;
      case "matching":
        return (
          <ImportProgressStep
            done={importer.progress.done}
            progressLabel={t("musicImport.matching.progress", {
              done: importer.progress.done,
              total: importer.progress.total,
            })}
            title={t("musicImport.matching.title")}
            total={importer.progress.total}
            onCancel={importer.cancel}
          />
        );
      case "review":
        return <ImportReview importer={importer} onPreview={preview} />;
      case "saving":
        return (
          <ImportProgressStep
            done={importer.progress.done}
            progressLabel={
              importer.progress.total
                ? t("musicImport.saving", {
                    done: importer.progress.done,
                    total: importer.progress.total,
                  })
                : undefined
            }
            title={t("musicImport.saving.title")}
            total={importer.progress.total || undefined}
          />
        );
      case "done": {
        const result = importer.result;
        const actions: ImportResultAction[] = [];
        if (result) {
          actions.push({
            label: t("musicImport.done.open"),
            testID: "music-import-open",
            // A sync starts from the playlist screen, which reloads when
            // it is shown again.
            onPress: () =>
              importer.mode === "sync"
                ? navigation.goBack()
                : openPlaylist(result.playlistId),
          });
        }
        if (importer.mode === "import") {
          actions.push({
            label: t("musicImport.done.another"),
            variant: "secondary",
            onPress: importer.reset,
          });
        }
        return (
          <ImportResultStep
            actions={actions}
            message={t(
              importer.mode === "sync"
                ? result?.saved === 1
                  ? "musicImport.sync.done.message.one"
                  : "musicImport.sync.done.message"
                : result?.saved === 1
                  ? "musicImport.done.message.one"
                  : "musicImport.done.message",
              {count: result?.saved ?? 0},
            )}
            title={t("musicImport.done.title")}
            tone={"success"}
          />
        );
      }
      case "upToDate":
        return (
          <ImportResultStep
            actions={[
              {label: t("common.close"), onPress: () => navigation.goBack()},
            ]}
            message={t("musicImport.sync.upToDate.message")}
            title={t("musicImport.sync.upToDate.title")}
          />
        );
      case "error": {
        const failure = importer.failure;
        const actions: ImportResultAction[] = [];
        if (failure?.retry) {
          actions.push({label: t("common.retry"), onPress: importer.retry});
        }
        if (
          importer.mode === "sync" &&
          (failure?.code === "targetMissing" ||
            failure?.code === "otherAccount")
        ) {
          actions.push({
            label: t("musicImport.sync.removeLink"),
            variant: "danger",
            onPress: () =>
              importer.removeLink().then(() => navigation.goBack()),
          });
        }
        actions.push(
          importer.mode === "sync"
            ? {
                label: t("common.close"),
                variant: "secondary",
                onPress: () => navigation.goBack(),
              }
            : {
                label: t("musicImport.startOver"),
                variant: "secondary",
                onPress: importer.reset,
              },
        );
        return (
          <ImportResultStep
            actions={actions}
            message={failure ? t(ERROR_MESSAGES[failure.code]) : undefined}
            title={t("musicImport.error.title")}
            tone={"error"}
          />
        );
      }
    }
  };

  return (
    <View
      style={{
        flex: 1,
        paddingBottom: bottom,
        paddingLeft: left,
        paddingRight: right,
      }}
      testID={"music-import-screen"}>
      <View style={{flex: 1}}>{content()}</View>
      <MusicBottomPlayerBar />
    </View>
  );
}
