import {useEffect, useState} from "react";

import {useYoutubeContext} from "@/context/YoutubeContext";
import {parseObservedArrayHorizontalData} from "@/extraction/ArrayExtraction";
import {HorizontalData} from "@/extraction/ShelfExtraction";
import {YTNodes} from "@/utils/Youtube";

export default function useMusicRelatedInfo(videoId: string) {
  // Depend on the Innertube instance: its `music` getter returns a new client on
  // every access, which would re-run the effect on every render.
  const youtube = useYoutubeContext();
  const [result, setResult] = useState<{
    videoId: string;
    source: typeof youtube;
    relatedSections?: HorizontalData[];
    message?: string;
    loading: boolean;
    error?: unknown;
  }>({videoId, source: youtube, loading: Boolean(youtube && videoId)});

  useEffect(() => {
    let active = true;
    setResult({videoId, source: youtube, loading: Boolean(youtube && videoId)});

    if (youtube && videoId) {
      const load = async () => {
        try {
          const data = await youtube.music.getRelated(videoId);
          if (!active) {
            return;
          }

          if (data.is(YTNodes.Message)) {
            setResult({
              videoId,
              source: youtube,
              message: data.text.text,
              loading: false,
            });
          } else if (data.is(YTNodes.SectionList)) {
            setResult({
              videoId,
              source: youtube,
              relatedSections: parseObservedArrayHorizontalData(data.contents),
              loading: false,
            });
          } else {
            setResult({videoId, source: youtube, loading: false});
          }
        } catch (error) {
          if (active) {
            setResult({videoId, source: youtube, error, loading: false});
          }
        }
      };

      load();
    }

    return () => {
      active = false;
    };
  }, [youtube, videoId]);

  const isCurrent = result.videoId === videoId && result.source === youtube;

  return {
    relatedSections: isCurrent ? result.relatedSections : undefined,
    message: isCurrent ? result.message : undefined,
    loading: isCurrent ? result.loading : Boolean(youtube && videoId),
    error: isCurrent ? result.error : undefined,
  };
}
