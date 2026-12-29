import {useCallback} from "react";

import {useDownloaderContext} from "@/context/DownloaderContext";
import {musicDownloadErrorCode} from "@/downloader/downloadModel";
import {useTranslation} from "@/localization";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";
import {isNetworkError} from "@/utils/network/connectivity";

const LOGGER = Logger.extend("DOWNLOADER");

/** Long enough to read the reason; the default of 1 s is easily missed. */
const ERROR_MESSAGE_DURATION_MS = 6000;

/** Downloads a song and tells the user how it went. */
export default function useMusicDownload() {
  const {download} = useDownloaderContext();
  const {t} = useTranslation();

  return useCallback(
    async (id: string) => {
      showMessage({type: "info", message: t("music.downloadStarted")});
      try {
        await download(id);
        showMessage({type: "success", message: t("music.downloadComplete")});
      } catch (error) {
        LOGGER.warn(`Music download failed for ${id}: `, error);
        const code = musicDownloadErrorCode(error, isNetworkError);
        showMessage({
          type: "warning",
          message: t("music.downloadFailed"),
          description: t(`music.downloadError.${code}`),
          duration: ERROR_MESSAGE_DURATION_MS,
        });
      }
    },
    [download, t],
  );
}
