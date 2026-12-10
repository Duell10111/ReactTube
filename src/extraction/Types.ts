import {PlaylistPanelContinuation} from "youtubei.js";

import {
  Helpers,
  Misc,
  YT,
  YTTV,
  YTMusic,
  YTNodes,
  Mixins,
  IBrowseResponse,
} from "../utils/Youtube";

import {HorizontalData} from "@/extraction/ShelfExtraction";
import type {ResolutionBadge} from "@/extraction/lockupMetadata";
import type {PlaylistPrivacy} from "@/extraction/playlistHeader";
import type {YTStoryboard} from "@/extraction/storyboard";
import type {SubtitleTrackList} from "@/utils/Subtitles";

export interface Thumbnail {
  url: string;
  height: number;
  width: number;
}

export interface ThumbnailOverlays {
  videoProgress?: number; // Value from 0 to 1
}

export type ElementData = VideoData | PlaylistData | ChannelData;

export interface VideoData {
  originalNode: Helpers.YTNode;
  type: "video" | "reel" | "mix";
  id: string;
  navEndpoint?: YTNodes.NavigationEndpoint;
  thumbnailImage: Thumbnail;
  title: string;
  subtitle?: string;
  duration?: string;
  short_views?: string;
  publishDate?: string;
  author?: Author;
  quality?: string;
  livestream?: boolean;
  /** The highest resolution the feed labels the video with. */
  resolutionBadge?: ResolutionBadge;
  // Progress of video
  thumbnailOverlays?: ThumbnailOverlays;
  music?: boolean;
  // Music Properties
  durationSeconds?: number;
  artists?: Author[];
  album?: Album;
  // Local Properties
  localPlaylistId?: string;
  downloaded?: boolean;
  contextMenu?: ContextMenu[];
}

export interface Author {
  id: string;
  name: string;
  thumbnail?: Thumbnail;
  navEndpoint?: YTNodes.NavigationEndpoint;
}

export interface Album {
  id: string;
  name: string;
  navEndpoint?: YTNodes.NavigationEndpoint;
}

export interface PlaylistData {
  originalNode: Helpers.YTNode;
  type: "playlist" | "album";
  id: string;
  title: string;
  subtitle?: string;
  thumbnailImage: Thumbnail;
  author?: Author;
  artists?: Author[];
  videoCount?: string;
  videos?: string[];
  music?: boolean;
}

export interface ChannelData {
  originalNode: Helpers.YTNode;
  type: "channel" | "artist" | "profile";
  id: string;
  title: string;
  thumbnailImage: Thumbnail;
  author?: Author;
  music?: boolean;
  subscribers?: string;
  subtitle?: string;
}

export interface ContextMenu {
  originalNode: Helpers.YTNode;
  type?:
    | "watch"
    | "browse"
    | "action"
    | "feedback"
    | "addToPlaylist"
    | "addToWatchLater"
    | "channel";
  text: string;
  navEndpoint?: YTNodes.NavigationEndpoint;
}

// YT.* Types

export interface YTVideoInfo {
  originalData: YTTV.VideoInfo;
  id: string;
  thumbnailImage: Thumbnail;
  title: string;
  description?: string;
  duration?: string;
  short_views: string;
  publishDate?: string;
  quality?: string;
  livestream?: boolean;
  author?: Author;
  chapters?: YTChapter[];
  /** Frames for the seek bar preview; missing for live streams. */
  storyboard?: YTStoryboard;
  channel_id?: string;
  channel?: {
    id: string;
    name: string;
    url: string;
  };
  subscribed?: boolean;
  playlist?: {
    id: string;
    title: string;
    content: ElementData[];
    author?: string | Author;
    current_index: number;
    is_infinite: boolean;
  };
  liked?: boolean;
  disliked?: boolean;
  likeCount?: number;
  /** Picture size from the stream formats, e.g. to tell a portrait short. */
  frameSize?: {width: number; height: number};
  endscreen?: YTEndscreen;
  commentsEntryPointHeader?: YTVideoInfoCommentEntryPointHeader;
  watchNextFeed?: ElementData[];
  watchNextSections?: HorizontalData[];
  // Music Properties
  durationSeconds?: number;
  // Playback urls
  hls_manifest_url?: string;
  /**
   * URI of the self-built HLS manifest (plan phase 2c).
   * Takes precedence over `hls_manifest_url`: 2160p in av01 instead of avc1 up
   * to 1080p, and separate audio tracks instead of muxed audio.
   */
  generated_hls_url?: string;
  /** Master playlist of the local SABR server (plan phase 6.5). */
  sabr_hls_url?: string;
  /**
   * Direct stream URLs for the VLC player: VP9 above 1080p, which AVPlayer
   * cannot decode on Apple TV, with the audio as a separate stream.
   */
  vlc_source?: {videoUrl: string; audioUrl?: string};
  /** Caption tracks of the stream client; the TV metadata client has none. */
  subtitles?: SubtitleTrackList;
  best_format?: YTFormat;
  /** Quality tiers (1080 for "1080p") the stream offers, highest first. */
  quality_tiers?: number[];
  expires?: Date;
  // Playability Status
  playability?: {
    reason: string;
  };
}

export interface YTFormat {
  originalFormat: Misc.Format;
  type: "audio" | "video" | "audio+video";
  durationSeconds?: number;
  url?: string;
}

export interface YTVideoInfoCommentEntryPointHeader {
  originalData: YTNodes.CommentsEntryPointHeader;
  header_text: string;
  comments_count: string;
  preview_comment?: {
    avatar_thumbnail?: Thumbnail;
    text: string;
  };
}

export type AudioPlaybackSourceKind = "local" | "direct" | "youtube-hls";

export interface AudioPlaybackSource {
  kind: AudioPlaybackSourceKind;
  url: string;
  mimeType: string;
  client?: string;
  expires?: Date;
  formatItag?: number;
  /** Offset from the YouTube loudness reference in dB, if known. */
  loudnessDb?: number;
}

// Make YTTrackInfo extend from VideoInfo or BasicVideoInfoType?
export interface YTTrackInfo {
  originalData: YTMusic.TrackInfo;
  id: string;
  thumbnailImage: Thumbnail;
  title: string;
  description?: string;
  duration?: string;
  short_views: string;
  publishDate?: string;
  quality?: string;
  livestream?: boolean;
  author?: Author;
  channel_id?: string;
  channel?: {
    id: string;
    name: string;
    url: string;
  };
  playlist?: {
    id: string;
    title: string;
    content: ElementData[];
    author?: string | Author;
    current_index: number;
    is_infinite: boolean;
  };
  liked?: boolean;
  disliked?: boolean;
  endscreen?: YTEndscreen;
  // Music Properties
  durationSeconds?: number;
  localPlaylistId?: string;
  /** Local file, if the track was downloaded. */
  localFileUrl?: string;
  /** Stored loudness of the downloaded file in dB. */
  localLoudnessDb?: number;
  /** Already resolved, playable audio source for RNTP. */
  audioSource?: AudioPlaybackSource;
  /** YouTube Music video kind, e.g. MUSIC_VIDEO_TYPE_OMV for a music video. */
  musicVideoType?: string;
}

export interface YTPlaylistPanel {
  originalData: YTNodes.PlaylistPanel;
  title?: string;
  items: YTPlaylistPanelItem[];
  localPlaylist?: boolean;
}

export interface YTPlaylistPanelContinuation {
  originalData: PlaylistPanelContinuation;
  items: YTPlaylistPanelItem[];
}

export interface YTPlaylistPanelItem extends VideoData {
  selected: boolean;
}

export interface YTMenu {
  originalData: YTNodes.Menu;
  top_level_buttons: YTToggleButton[];
}

export interface YTToggleButton {
  originalData: YTNodes.ToggleButton;
  icon_type: string;
  isToggled: boolean;
  text?: string;
  toggled_text?: string;
  endpoint?: YTNodes.NavigationEndpoint;
}

export interface YTChipCloud {
  originalData: YTNodes.ChipCloud;
  chip_clouds: YTChipCloudChip[];
}

export interface YTChipCloudChip {
  originalData: YTNodes.ChipCloudChip;
  text: string;
  isSelected: boolean;
  endpoint?: YTNodes.NavigationEndpoint;
}

export interface YTChapter {
  originalData: YTNodes.Chapter;
  title: string;
  thumbnailImage: Thumbnail;
  startDuration: number;
  endDuration: number;
}

export type YTChannelTabType =
  | "Home"
  | "Videos"
  | "Shorts"
  | "Playlists"
  | "About";

export interface YTChannel {
  originalData: YT.Channel;
  id: string;
  title?: string;
  description?: string;
  thumbnail: Thumbnail;
  tabTypes: YTChannelTabType[];
}

export interface YTMusicArtist {
  originalData: YTMusic.Artist;
  id: string;
  title: string;
  description?: string;
  thumbnail?: Thumbnail;
  profileImage?: Thumbnail;
  subscription?: {
    channelId: string;
    subscribed: boolean;
    /** YouTube's own label, already translated. */
    subscribeLabel?: string;
    subscribedLabel?: string;
  };
  // Endpoints
  playEndpoint?: YTNodes.NavigationEndpoint;
  radioEndpoint?: YTNodes.NavigationEndpoint;
  data: HorizontalData[];
}

export interface YTMusicAlbum {
  originalData: YTMusic.Album;
  id: string;
  title: string;
  subtitle?: string;
  /** Track count and running time. */
  secondSubtitle?: string;
  description?: string;
  thumbnail?: Thumbnail;
  // Endpoints
  playEndpoint?: YTNodes.NavigationEndpoint;
  /** The album's playlist id (`OLAK5uy_…`), used where playlists are expected. */
  playlistId?: string;
  data: ElementData[];
}

export interface YTEndscreen {
  originalData: YTNodes.Endscreen;
  startDuration: number;
  elements: YTEndscreenElement[];
}

export interface YTEndscreenElement {
  originalData: YTNodes.EndscreenElement;
  id: string;
  style: "VIDEO" | "PLAYLIST" | "CHANNEL" | "WEBSITE";
  startDuration: number;
  endDuration: number;
  title?: string;
  left: number;
  top: number;
  width: number;
  aspect_ratio: number;
  navEndpoint: YTNodes.NavigationEndpoint;
  thumbnailImage: Thumbnail;
}

export interface YTPlaylist {
  originalData: YT.Playlist | YTTV.Playlist | YTMusic.Playlist;
  title: string;
  thumbnailImage?: Thumbnail;
  author?: Author;
  /** Owner as the header names it; the TV header carries no author node. */
  ownerName?: string;
  privacy?: PlaylistPrivacy;
  /** Counts as YouTube words them, e.g. "45 videos" and "No views". */
  stats?: string[];
  description?: string;

  playEndpoint?: YTNodes.NavigationEndpoint;
  saved?: {
    status: boolean;
    saveID: string;
  };
  editable?: boolean;

  menu?: YTMenu;

  items: ElementData[];
  loadMore: () => Promise<void>;
}

export interface YTMusicPlaylist extends YTPlaylist {
  originalData: YTMusic.Playlist;
}

export function getAuthor(author: Misc.Author) {
  // Consider some strings not as valid author ids
  if (author.id === "N/A") {
    return undefined;
  }
  return {
    id: author.id,
    name: author.name,
    thumbnail: author.best_thumbnail,
  } as Author;
}

interface AuthorMusic {
  name: string;
  channel_id?: string;
  endpoint?: YTNodes.NavigationEndpoint;
}

export function getAuthorMusic(author: AuthorMusic) {
  return {
    id: author.channel_id,
    name: author.name,
    navEndpoint: author?.endpoint,
  } as Author;
}

export interface YTLibrary {
  originalData: YT.Library;
  sections: YTLibrarySection[];
}

export interface YTLibrarySection {
  type?: "playlists" | "history";
  title: string;
  content: ElementData[];
  playlistId?: string;
  getMoreData: () => Promise<
    YT.Playlist | YT.History | Mixins.Feed<IBrowseResponse>
  >;
}

export interface YTMyYoutubeTab {
  originalData: YTNodes.Tab;
  type?: "history" | "watch_later" | "playlist";
  title: string;
  selected?: boolean;
}

export interface YTComments {
  originalData: YT.Comments;
  title?: string;
  comments_count?: string;
}

export interface YTComment {
  id: string;
  text: string;
  author?: Author;
  publishedTime?: string;
  /** Like count as YouTube formats it while the viewer has not liked. */
  likeCount?: string;
  /** Like count as YouTube formats it once the viewer has liked. */
  likeCountLiked?: string;
  replyCount?: string;
  pinned: boolean;
  channelOwner: boolean;
  /** The author's channel carries the verified badge. */
  verified?: boolean;
  /** Badge of a channel member, if the author is one. */
  memberBadgeUrl?: string;
  liked?: boolean;
  disliked?: boolean;
  /** The creator hearted the comment. */
  hearted?: boolean;
  /** Avatar of the creator who hearted the comment. */
  heartThumbnailUrl?: string;
  /** The session may like and dislike; only signed-in sessions can. */
  canRate?: boolean;
  /** The session may reply; only signed-in sessions can. */
  canReply?: boolean;
  /** The thread has replies that can be loaded. */
  hasReplies?: boolean;
  /** Written in this app session and not yet part of a loaded page. */
  local?: boolean;
}
