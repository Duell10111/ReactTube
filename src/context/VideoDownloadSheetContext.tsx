import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {Platform} from "react-native";

import {
  VideoDownloadSheetContent,
  type VideoDownloadTarget,
} from "@/components/downloader/VideoDownloadSheetContent";
import {useAppData} from "@/context/AppDataContext";
import {useDownloaderContext} from "@/context/DownloaderContext";
import {
  findVideo,
  getDownloadJob,
} from "@/downloader/DownloadDatabaseOperations";
import {
  rememberedDownloadQuality,
  videoDownloadStatus,
} from "@/downloader/videoDownloadModel";
import {useTranslation} from "@/localization";
import {sheetAccessibilityProps} from "@/ui/patterns/sheetAccessibility";
import {useAppTheme} from "@/ui/theme";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

const LOGGER = Logger.extend("VIDEO_DOWNLOAD");

interface VideoDownloadSheetContextType {
  /**
   * Starts or manages the download of a video: with a remembered quality a
   * new download starts at once, otherwise the sheet opens. Missing on TV.
   */
  open?: (target: VideoDownloadTarget) => void;
}

const SheetContext = createContext<VideoDownloadSheetContextType>({});

/**
 * The download sheet shared by the video screen and the video menu. Lives
 * inside the playlist manager's bottom sheet modal provider, next to the
 * video menu, which closes itself before it opens this sheet.
 */
export function VideoDownloadSheetProvider({children}: {children: ReactNode}) {
  if (Platform.isTV) {
    return children;
  }
  return (
    <PhoneVideoDownloadSheetProvider>
      {children}
    </PhoneVideoDownloadSheetProvider>
  );
}

function PhoneVideoDownloadSheetProvider({children}: {children: ReactNode}) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const {videoDownloads} = useDownloaderContext();
  const {appSettings} = useAppData();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const [target, setTarget] = useState<VideoDownloadTarget>();
  const rememberedQuality = rememberedDownloadQuality(
    appSettings.downloadQuality,
  );

  useEffect(() => {
    if (target) {
      sheetRef.current?.present();
    }
  }, [target]);

  const close = useCallback(() => sheetRef.current?.dismiss(), []);

  const open = useCallback(
    (next: VideoDownloadTarget) => {
      if (!videoDownloads) return;
      if (!rememberedQuality) {
        setTarget(next);
        return;
      }
      Promise.all([findVideo(next.videoId), getDownloadJob(next.videoId)])
        .then(async ([row, job]) => {
          if (videoDownloadStatus(job, row) !== "none") {
            setTarget(next);
            return;
          }
          await videoDownloads.enqueue({...next, quality: rememberedQuality});
          showMessage({type: "info", message: t("downloads.toast.queued")});
        })
        .catch(error => {
          LOGGER.warn("Download could not be started: ", error);
          showMessage({type: "warning", message: t("downloads.toast.failed")});
        });
    },
    [rememberedQuality, t, videoDownloads],
  );

  const value = useMemo<VideoDownloadSheetContextType>(
    () => (videoDownloads ? {open} : {}),
    [open, videoDownloads],
  );

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior={"close"}
      />
    ),
    [],
  );

  return (
    <SheetContext.Provider value={value}>
      {children}
      <BottomSheetModal
        {...sheetAccessibilityProps}
        backdropComponent={renderBackdrop}
        backgroundStyle={{backgroundColor: theme.colors.surface}}
        handleIndicatorStyle={{backgroundColor: theme.colors.textSecondary}}
        onDismiss={() => setTarget(undefined)}
        ref={sheetRef}>
        {target && videoDownloads ? (
          <VideoDownloadSheetContent
            key={target.videoId}
            manager={videoDownloads}
            onClose={close}
            target={target}
          />
        ) : null}
      </BottomSheetModal>
    </SheetContext.Provider>
  );
}

export function useVideoDownloadSheet() {
  return useContext(SheetContext);
}
