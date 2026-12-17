import {
  createContext,
  MutableRefObject,
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import DatabaseRecoveryComponent from "../components/general/DatabaseRecoveryComponent";
import LoadingComponent from "../components/general/LoadingComponent";
import useDownloadProcessor, {
  DownloadRef,
} from "../hooks/downloader/useDownloadProcessor";
// @ts-ignore Ignore atm as not relevant for Android
import useWatchSync from "../hooks/watchSync/useWatchSync";

import {useYoutubeContext, useYoutubeTVContext} from "@/context/YoutubeContext";
import {useDatabaseMigration} from "@/downloader/DownloadDatabaseOperations";
import {VideoDownloadManager} from "@/downloader/VideoDownloadManager";
import {useSubtitleTranslationLanguages} from "@/hooks/video/useSubtitleChoices";
import {useTranslation} from "@/localization";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

interface DownloaderContextValue {
  currentDownloads: MutableRefObject<DownloadRef>;
  download: (id: string) => Promise<void>;
  /** Video downloads; missing on TV, which has no local database. */
  videoDownloads?: VideoDownloadManager;
}

// TODO: Create some placeholder functions that generate warnings
// @ts-ignore Ignore it atm
const downloaderContext = createContext<DownloaderContextValue>({});

interface DownloaderContextProps {
  children: ReactNode;
}

export function DownloaderContext({children}: DownloaderContextProps) {
  const {phase, success, error, diagnostics, recovered, retry, repair, reset} =
    useDatabaseMigration();

  if (phase === "failed" || phase === "repairing") {
    return (
      <DatabaseRecoveryComponent
        busy={phase === "repairing"}
        diagnostics={diagnostics}
        error={error}
        onRepair={repair}
        onReset={reset}
        onRetry={retry}
      />
    );
  }

  if (!success) {
    return <LoadingComponent />;
  }

  return (
    <InitializedDownloaderContext recovered={recovered}>
      {children}
    </InitializedDownloaderContext>
  );
}

function InitializedDownloaderContext({
  children,
  recovered,
}: DownloaderContextProps & {recovered: boolean}) {
  const {t} = useTranslation();
  const {downloadRefs, download} = useDownloadProcessor();
  const youtube = useYoutubeContext();
  const signedInYoutube = useYoutubeTVContext();
  const subtitleLanguages = useSubtitleTranslationLanguages();
  const subtitleLanguagesRef = useRef(subtitleLanguages);
  subtitleLanguagesRef.current = subtitleLanguages;
  const [videoDownloads] = useState(
    () =>
      new VideoDownloadManager({
        subtitleLanguages: () => subtitleLanguagesRef.current,
      }),
  );

  useEffect(() => {
    videoDownloads.setDependencies({
      youtube,
      signedInYoutube,
      subtitleLanguages: () => subtitleLanguagesRef.current,
    });
  }, [videoDownloads, youtube, signedInYoutube]);

  useEffect(() => {
    videoDownloads.start().catch(error => {
      console.warn("Video download queue could not start: ", error);
    });
    return () => videoDownloads.stop();
  }, [videoDownloads]);

  useEffect(() => {
    if (recovered) {
      showMessage({type: "warning", message: t("database.recovered")});
    }
  }, [recovered, t]);

  // Keeps playback state and YouTube API requests in sync with the watch.
  useWatchSync();

  return (
    <downloaderContext.Provider
      value={{
        download,
        currentDownloads: downloadRefs,
        videoDownloads,
      }}
      children={children}
    />
  );
}

export function useDownloaderContext() {
  return useContext(downloaderContext);
}
