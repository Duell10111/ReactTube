import React from "react";

import {HistoryControls} from "@/components/history/HistoryControls";
import {SectionTitle} from "@/components/library/SectionTitle";
import useHistory from "@/hooks/tv/useHistory";
import {useTranslation} from "@/localization";
import {MediaFeed} from "@/ui/patterns";
import {useAppTheme} from "@/ui/theme";

export default function HistoryScreen() {
  const {data, fetchMore, refresh, refreshing, loading, error} = useHistory();
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  return (
    <MediaFeed
      ListHeaderComponent={
        <>
          <SectionTitle title={t("navigation.history")} />
          <HistoryControls
            horizontalPadding={theme.spacing.sm}
            onCleared={refresh}
          />
        </>
      }
      error={error}
      items={data}
      loading={loading}
      onEndReached={fetchMore}
      onRefresh={refresh}
      onRetry={refresh}
      refreshing={refreshing}
      testID={"history-feed"}
    />
  );
}
