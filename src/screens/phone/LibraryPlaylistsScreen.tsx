import React from "react";

import usePlaylists from "@/hooks/tv/usePlaylists";
import {MediaFeed} from "@/ui/patterns";

/**
 * Every playlist of the signed in account, behind "see all" on the library's
 * playlists shelf. The shelf shows only the first page YouTube delivers.
 */
export function LibraryPlaylistsScreen() {
  const {data, fetchMore, refresh, refreshing, loading, error} = usePlaylists();

  return (
    <MediaFeed
      error={error}
      items={data}
      loading={loading}
      onEndReached={fetchMore}
      onRefresh={refresh}
      onRetry={refresh}
      refreshing={refreshing}
      testID={"library-playlists-feed"}
    />
  );
}
