import _ from "lodash";

import {
  getDurationFromThumbnailOverlays,
  getThumbnail,
  parseThumbnailOverlays,
} from "./Misc";
import {
  Author,
  ChannelData,
  ContextMenu,
  ElementData,
  getAuthor,
  getAuthorMusic,
  PlaylistData,
  VideoData,
} from "./Types";
import {
  getLockupPlaylistType,
  getLockupResolutionBadge,
  getResolutionBadge,
  parseLockupMetadataRows,
  parseLockupThumbnailBadges,
} from "./lockupMetadata";
import {
  getTileResolutionBadge,
  isShortsTile,
  parseTileMetadataLines,
} from "./tileMetadata";
import Logger from "../utils/Logger";
import {Helpers, YTNodes, Parser} from "../utils/Youtube";

import {
  firstCallableEndpoint,
  wrappedWatchEndpoint,
} from "@/extraction/navigationEndpoint";

/**
 * A tile's select endpoint, with a wrapped `watchEndpoint` taken out of its
 * `commandExecutorCommand`, which the player cannot resolve.
 */
function playableTileEndpoint(endpoint: YTNodes.NavigationEndpoint) {
  const watchEndpoint = wrappedWatchEndpoint(endpoint);
  return watchEndpoint
    ? new YTNodes.NavigationEndpoint({watchEndpoint})
    : endpoint;
}

// TODO: Add ChannelData

// TODO: Split from ElementData in VideoData or PlaylistData

const skippedTypes = [
  // Movies are skipped
  YTNodes.GridMovie,
  YTNodes.Movie,
  // "CompactMovie", // No type available
];

const LOGGER = Logger.extend("EXTRACTION");

/**
 * Author of a lockup. Its name comes from the metadata rows and everything
 * else from the avatar beside them, which is also the only place the lockup
 * names the channel it belongs to.
 */
function getLockupAuthor(
  name?: string,
  image?: YTNodes.DecoratedAvatarView | YTNodes.AvatarStackView | null,
): Author | undefined {
  const avatar = image?.is(YTNodes.DecoratedAvatarView)
    ? image.avatar
    : image?.is(YTNodes.AvatarStackView)
      ? image.avatars?.[0]
      : undefined;
  const endpoint = image?.renderer_context?.command_context?.on_tap;
  const thumbnail = avatar?.image?.[0]
    ? getThumbnail(avatar.image[0])
    : undefined;

  // A playlist lockup carries no avatar, but it still names its owner.
  if (!name && !thumbnail) {
    return undefined;
  }

  return {
    id: endpoint?.payload?.browseId as string,
    name: name ?? "",
    thumbnail,
    navEndpoint: endpoint,
  };
}

export function getVideoDataOfFirstElement(
  dataArr: Helpers.ObservedArray<Helpers.YTNode>,
) {
  const index = dataArr.findIndex(v => {
    return getVideoData(v) !== undefined;
  });
  return getVideoData(dataArr[index]);
}

// Exclude not supported formats? e.x. CompactMovies

// TODO: Rename to ElementData

export function getVideoData(
  ytNode: Helpers.YTNode,
  suppressedError?: boolean,
): ElementData | undefined {
  if (!ytNode) {
    // LOGGER.warn("FALSE TYPE PROVIDED!");
    return undefined;
  }

  if (ytNode.is(...skippedTypes)) {
    LOGGER.debug("Skipping acknowledged type");
    return undefined;
  }

  // TODO: Maybe split
  if (ytNode.is(YTNodes.Video, YTNodes.CompactVideo)) {
    const duration = ytNode.duration.text;
    return {
      id: ytNode.id,
      title: ytNode.title.toString(),
      thumbnailImage: ytNode.best_thumbnail
        ? getThumbnail(ytNode.best_thumbnail)
        : undefined,
      short_views: ytNode.short_view_count?.text,
      author: getAuthor(ytNode.author),
      publishDate: ytNode.published?.text,
      type: "video",
      duration: duration?.startsWith("N/A") ? undefined : duration,
      livestream: ytNode.is_live,
      resolutionBadge: getResolutionBadge(
        ytNode.badges?.map(badge => badge.label) ?? [],
      ),
      thumbnailOverlays: parseThumbnailOverlays(ytNode.thumbnail_overlays),
      originalNode: ytNode,
    } as VideoData;
  } else if (ytNode.is(YTNodes.GridVideo)) {
    return {
      id: ytNode.id,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnails[0]),
      short_views: ytNode.short_view_count.toString(),
      author: ytNode.author ? getAuthor(ytNode.author) : undefined,
      publishDate: ytNode.published.text,
      type: ytNode.duration?.text === "SHORTS" ? "reel" : "video",
      duration: ytNode.duration?.text,
      thumbnailOverlays: parseThumbnailOverlays(ytNode.thumbnail_overlays),
      originalNode: ytNode,
    } as VideoData;
  } else if (ytNode.is(YTNodes.ReelItem)) {
    return {
      id: ytNode.id,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnails[0]),
      short_views: ytNode.views.toString(),
      type: "reel",
      originalNode: ytNode,
    } as VideoData;
  } else if (ytNode.is(YTNodes.ShortsLockupView)) {
    return {
      // Use Video ID from Nav Endpoint or as fallback entity_id
      id: ytNode.on_tap_endpoint?.payload?.videoId ?? ytNode.entity_id,
      title: ytNode.overlay_metadata?.primary_text?.text ?? "Unknown title",
      thumbnailImage: getThumbnail(ytNode.thumbnail[0]),
      short_views: ytNode.overlay_metadata.secondary_text?.text,
      navEndpoint: ytNode.on_tap_endpoint,
      type: "reel",
      originalNode: ytNode,
    } as VideoData;
  } else if (ytNode.is(YTNodes.PlaylistVideo)) {
    const [views, publishment] = ytNode.video_info?.text?.split(" • ") ?? [];
    return {
      type: "video",
      originalNode: ytNode,
      id: ytNode.id,
      navEndpoint: ytNode.endpoint,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnails[0]),
      thumbnailOverlays: parseThumbnailOverlays(ytNode.thumbnail_overlays),
      duration: ytNode.duration?.text,
      durationSeconds: ytNode.duration?.seconds,
      publishDate: publishment,
      short_views: views,
      author: ytNode.author ? getAuthor(ytNode.author) : undefined,
    } as VideoData;
  } else if (ytNode.is(YTNodes.PlaylistPanelVideo)) {
    return {
      type: "video",
      originalNode: ytNode,
      id: ytNode.video_id,
      navEndpoint: ytNode.endpoint,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnail[0]),
      duration: ytNode.duration.text,
    } as VideoData;
  } else if (ytNode.is(YTNodes.Tile)) {
    // Skip contents without id
    if (!ytNode.content_id) {
      return undefined;
    }

    const {
      author,
      count: views,
      published,
    } = parseTileMetadataLines(
      ytNode.metadata?.lines?.filterType(YTNodes.Line),
    );

    const title =
      ytNode.metadata?.title?.text ??
      ytNode.header?.thumbnail_overlays?.firstOfType(YTNodes.TileMetadata)
        ?.title?.text ??
      "Unknown title";

    const authorObject = author
      ? {
          name: author,
          id: "",
        }
      : undefined;

    const thumbnail = ytNode.header?.thumbnail?.[0]
      ? getThumbnail(ytNode.header.thumbnail[0])
      : undefined;
    // Skip nodes without images as they mostly are only buttons
    if (!thumbnail) {
      return;
    }

    // TODO: Maybe outsource this?
    // Parser fkt for context menu
    const parseContextMenu = (menu: Record<string, any>) => {
      const parsedMenu = Parser.parse(menu).item();

      const typeEval = (
        navEndpoint: YTNodes.NavigationEndpoint,
      ): ContextMenu["type"] | undefined => {
        if (navEndpoint.name === "browseEndpoint") {
          return navEndpoint.payload.browseId?.startsWith("UC")
            ? "channel"
            : "browse";
        } else if (navEndpoint.name === "watchEndpoint") {
          return "watch";
        } else if (navEndpoint.name === "addToPlaylistEndpoint") {
          return "addToPlaylist";
        } else if (navEndpoint.name === "playlistEditEndpoint") {
          return "addToWatchLater";
        } else if (navEndpoint.name === "feedbackEndpoint") {
          return "feedback";
        }
      };

      if (parsedMenu.is(YTNodes.MenuNavigationItem)) {
        const type = typeEval(parsedMenu.endpoint);
        return {
          originalNode: parsedMenu,
          type,
          text: parsedMenu.text,
          navEndpoint: parsedMenu.endpoint,
        } as ContextMenu;
      } else if (parsedMenu.is(YTNodes.MenuServiceItem)) {
        const type = typeEval(parsedMenu.endpoint);
        return {
          originalNode: parsedMenu,
          type,
          text: parsedMenu.text,
          navEndpoint: parsedMenu.endpoint,
        };
      } else {
        console.warn(`Unknown context menu item ${parsedMenu.type}`);
      }
    };

    if (ytNode.content_type === "TILE_CONTENT_TYPE_CHANNEL") {
      return {
        type: "channel",
        originalNode: ytNode,
        id: ytNode.content_id,
        title,
        thumbnailImage: thumbnail,
        author: authorObject,
        subscribers: views,
      } as ChannelData;
    } else if (
      ytNode.content_type === "TILE_CONTENT_TYPE_VIDEO" ||
      ytNode.content_type === "TILE_CONTENT_TYPE_SHORTS"
    ) {
      const short = isShortsTile(
        ytNode.content_type,
        ytNode.header?.thumbnail_overlays,
      );
      return {
        type: short ? "reel" : "video",
        originalNode: ytNode,
        id: ytNode.content_id,
        navEndpoint: playableTileEndpoint(ytNode.on_select_endpoint),
        title,
        // Badges are line items without text, so the text itself has to be
        // checked - the item is always there.
        subtitle: ytNode.metadata?.lines
          ?.map(line =>
            line.items
              .map(item => item.text?.text)
              .filter(text => Boolean(text))
              .join(" ")
              .trim(),
          )
          .filter(line => line.length > 0)
          .join("\n"),
        thumbnailImage: thumbnail,
        duration: short
          ? "SHORT"
          : getDurationFromThumbnailOverlays(ytNode.header?.thumbnail_overlays),
        author: authorObject,
        short_views: views,
        publishDate: published,
        resolutionBadge: getTileResolutionBadge(
          ytNode.metadata?.lines?.filterType(YTNodes.Line),
        ),
        contextMenu: ytNode.on_long_press_endpoint.payload?.menu?.menuRenderer
          ?.items
          ? _.chain(
              ytNode.on_long_press_endpoint.payload.menu.menuRenderer.items,
            )
              .map(parseContextMenu)
              .compact()
              .value()
          : undefined,
        thumbnailOverlays: ytNode.header?.thumbnail_overlays?.firstOfType(
          YTNodes.ThumbnailOverlayResumePlayback,
        )?.percent_duration_watched
          ? {
              videoProgress:
                ytNode.header.thumbnail_overlays.firstOfType(
                  YTNodes.ThumbnailOverlayResumePlayback,
                )!.percent_duration_watched / 100,
            }
          : undefined,
      } as VideoData;
    } else if (ytNode.content_type === "TILE_CONTENT_TYPE_PLAYLIST") {
      if (
        getLockupPlaylistType(ytNode.content_id, ytNode.on_select_endpoint) ===
        "mix"
      ) {
        return {
          type: "mix",
          originalNode: ytNode,
          id: ytNode.content_id,
          navEndpoint: playableTileEndpoint(ytNode.on_select_endpoint),
          title,
          thumbnailImage: thumbnail,
          author: authorObject,
          publishDate: published,
        } as VideoData;
      } else {
        return {
          type: "playlist",
          originalNode: ytNode,
          id: ytNode.content_id,
          navEndpoint: playableTileEndpoint(ytNode.on_select_endpoint),
          title,
          thumbnailImage: thumbnail,
          author: authorObject,
          publishDate: published,
        } as PlaylistData;
      }
    } else {
      LOGGER.warn(`Unknown Tile type provided ${ytNode.content_type}`);
    }
  }
  // Music Types
  else if (ytNode.is(YTNodes.MusicTwoRowItem)) {
    // console.log("Music two row ", JSON.stringify(ytNode));
    if (ytNode.item_type === "playlist" || ytNode.item_type === "album") {
      return {
        type: ytNode.item_type,
        originalNode: ytNode,
        id: ytNode.id,
        navEndpoint: ytNode.endpoint,
        title: ytNode.title.text,
        subtitle: ytNode.subtitle?.text,
        thumbnailImage: getThumbnail(ytNode.thumbnail[0]),
        music: true,
        author: ytNode.author ? getAuthorMusic(ytNode.author) : undefined,
        videoCount: ytNode.item_count,
        // TODO: Add author
      } as PlaylistData;
    } else if (ytNode.item_type === "song" || ytNode.item_type === "video") {
      // console.log("Author: ", ytNode.author);
      return {
        type: "video",
        originalNode: ytNode,
        id: ytNode.id,
        navEndpoint: ytNode.endpoint,
        title: ytNode.title.text,
        subtitle: ytNode.subtitle?.text,
        thumbnailImage: getThumbnail(ytNode.thumbnail[0]),
        music: true,
        author: ytNode.author ? getAuthorMusic(ytNode.author) : undefined,
        // TODO: Add author
      } as VideoData;
    } else if (ytNode.item_type === "artist") {
      // console.log("Author: ", ytNode.author);
      return {
        type: "channel",
        originalNode: ytNode,
        id: ytNode.id,
        navEndpoint: ytNode.endpoint,
        title: ytNode.title?.text,
        thumbnailImage: ytNode.thumbnail
          ? getThumbnail(ytNode.thumbnail[0])
          : undefined,
        music: true,
        author: ytNode.author ? getAuthorMusic(ytNode.author) : undefined,
        subscribers: ytNode.subscribers,
        subtitle: ytNode.subtitle.runs?.toReversed()?.[0]?.text,
      } as ChannelData;
    } else {
      LOGGER.warn(`Unknown Music two row item type: ${ytNode.item_type}`);
    }
  } else if (ytNode.is(YTNodes.MusicResponsiveListItem)) {
    if (ytNode.item_type === "playlist" || ytNode.item_type === "album") {
      const [author] = ytNode.subtitle?.text?.split(" • ") ?? [];
      return {
        type: ytNode.item_type,
        originalNode: ytNode,
        id: ytNode.id,
        navEndpoint: ytNode.endpoint,
        title: ytNode.title,
        subtitle: ytNode.subtitle?.text,
        thumbnailImage: ytNode.thumbnail
          ? getThumbnail(ytNode.thumbnail.contents[0])
          : undefined,
        music: true,
        artists: ytNode.artists?.map(
          artist =>
            ({
              name: artist.name,
              id: artist?.channel_id,
              navEndpoint: artist.endpoint,
            }) as Author,
        ),
        author:
          (ytNode.author ? getAuthorMusic(ytNode.author) : undefined) ?? author,
      } as PlaylistData;
    } else if (ytNode.item_type === "video" || ytNode.item_type === "song") {
      return {
        type: "video",
        originalNode: ytNode,
        id: ytNode.id,
        navEndpoint: firstCallableEndpoint(
          ytNode.overlay?.content?.endpoint,
          ytNode.endpoint,
        ),
        title: ytNode.title,
        subtitle: ytNode.subtitle?.text,
        thumbnailImage: ytNode.thumbnail
          ? getThumbnail(ytNode.thumbnail.contents[0])
          : undefined,
        duration: ytNode.duration?.text,
        music: true,
        artists: ytNode.artists?.map(
          artist =>
            ({
              name: artist.name,
              id: artist?.channel_id,
              navEndpoint: artist.endpoint,
            }) as Author,
        ),
        author: ytNode.author
          ? getAuthorMusic(ytNode.author)
          : ytNode.authors && ytNode.authors?.length > 0
            ? getAuthorMusic(ytNode.authors[0])
            : undefined,
        album: ytNode.album ? ytNode.album : undefined,
      } as VideoData;
    } else if (ytNode.item_type === "artist") {
      return {
        type: "channel",
        originalNode: ytNode,
        id: ytNode.id,
        navEndpoint: ytNode.endpoint,
        title: ytNode.title?.toString() ?? ytNode.name,
        thumbnailImage: ytNode.thumbnail
          ? getThumbnail(ytNode.thumbnail.contents[0])
          : undefined,
        music: true,
        author: ytNode.author ? getAuthorMusic(ytNode.author) : undefined,
        subscribers: ytNode.subscribers,
        subtitle: ytNode.subtitle?.runs?.toReversed()?.[0]?.text,
      } as ChannelData;
    } else {
      LOGGER.warn(
        "getVideoData: Unknown MusicResponsiveListItem type: ",
        ytNode.item_type,
      );
    }
  }
  // Playlist Data
  else if (ytNode.is(YTNodes.GridPlaylist)) {
    return {
      type: "playlist",
      id: ytNode.id,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnails[0]),
      author: ytNode.author ? getAuthor(ytNode.author) : undefined,
      originalNode: ytNode,
      videoCount: ytNode.video_count_short.text,
    } as PlaylistData;
  } else if (ytNode.is(YTNodes.Playlist)) {
    return {
      type: "playlist",
      originalNode: ytNode,
      id: ytNode.id,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnails[0]),
      videoCount: ytNode.video_count_short.text,
    } as PlaylistData;
  } else if (ytNode.is(YTNodes.CompactPlaylist)) {
    return {
      type: "playlist",
      originalNode: ytNode,
      id: ytNode.id,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnails[0]),
      videoCount: ytNode.video_count_short.text,
    } as PlaylistData;
  } else if (ytNode.is(YTNodes.CompactMix, YTNodes.Mix)) {
    return {
      type: "mix",
      originalNode: ytNode,
      id: ytNode.id,
      navEndpoint: ytNode.endpoint,
      title: ytNode.title.toString(),
      thumbnailImage: getThumbnail(ytNode.thumbnails[0]),
      videoCount: ytNode.video_count_short.text,
      short_views: ytNode.video_count_short.text,
    } as VideoData;
  }
  // Channel Data
  else if (ytNode.is(YTNodes.GridChannel)) {
    const author = getAuthor(ytNode.author);
    return {
      type: "channel",
      originalNode: ytNode,
      id: ytNode.id,
      author,
      title: author?.name,
      thumbnailImage: author?.thumbnail
        ? getThumbnail(author.thumbnail)
        : undefined,
    } as ChannelData;
  } else if (ytNode.is(YTNodes.Channel)) {
    const author = getAuthor(ytNode.author);
    return {
      type: "channel",
      originalNode: ytNode,
      id: ytNode.id,
      author,
      title: author?.name,
      thumbnailImage: author?.thumbnail
        ? getThumbnail(author.thumbnail)
        : undefined,
    } as ChannelData;
  }
  // TODO: Maybe outsource in other file
  // Lookup Views
  else if (ytNode.is(YTNodes.LockupView)) {
    // A playlist stacks its thumbnails; the first one is the one to show.
    const thumbnailView = ytNode.content_image?.is(
      YTNodes.CollectionThumbnailView,
    )
      ? ytNode.content_image.primary_thumbnail
      : ytNode.content_image?.is(YTNodes.ThumbnailView)
        ? ytNode.content_image
        : undefined;
    const image = thumbnailView?.image?.[0]
      ? getThumbnail(thumbnailView.image[0])
      : undefined;
    const {author, count, published} = parseLockupMetadataRows(
      ytNode.metadata?.metadata?.metadata_rows,
      ytNode.content_type === "VIDEO" || ytNode.content_type === "SHORT",
    );
    const badges = parseLockupThumbnailBadges(thumbnailView?.overlays);
    const authorObject = getLockupAuthor(author, ytNode.metadata?.image);
    const navEndpoint = ytNode.renderer_context.command_context?.on_tap;

    // A show (a series of episodes) opens as a playlist page as well.
    if (ytNode.content_type === "PLAYLIST" || ytNode.content_type === "SHOW") {
      return {
        type: getLockupPlaylistType(ytNode.content_id, navEndpoint),
        originalNode: ytNode,
        id: ytNode.content_id,
        navEndpoint,
        thumbnailImage: image,
        title: ytNode.metadata?.title?.text ?? "Unknown Playlist title",
        author: authorObject,
        videoCount: badges.videoCount,
      } as PlaylistData | VideoData;
    } else if (
      ytNode.content_type === "VIDEO" ||
      ytNode.content_type === "SHORT"
    ) {
      return {
        type: ytNode.content_type === "SHORT" ? "reel" : "video",
        originalNode: ytNode,
        id: ytNode.content_id,
        thumbnailImage: image,
        title: ytNode.metadata?.title?.text,
        navEndpoint,
        author: authorObject,
        short_views: count,
        publishDate: published,
        duration: badges.duration,
        livestream: badges.livestream,
        resolutionBadge: getLockupResolutionBadge(
          ytNode.metadata?.metadata?.metadata_rows,
          thumbnailView?.overlays,
        ),
        thumbnailOverlays:
          badges.progress !== undefined
            ? {videoProgress: badges.progress}
            : undefined,
      } as VideoData;
    } else {
      LOGGER.warn(
        "getVideoData: Unknown LookupView type: ",
        ytNode.content_type,
      );
    }
  }
  // Recursive Section
  else if (ytNode.is(YTNodes.RichItem)) {
    // Recursive extraction
    return getVideoData(ytNode.content);
  } else if (ytNode.is(YTNodes.ReelShelf)) {
    LOGGER.debug("ReelShelf Nav Endpoint: ", ytNode.endpoint);
    LOGGER.debug("ReelShelf: ", ytNode.items);
  } else if (!suppressedError) {
    LOGGER.warn("getVideoData: Unknown type: ", ytNode.type);
  }
}
