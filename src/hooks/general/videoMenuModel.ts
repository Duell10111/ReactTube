import {watchLaterPlaylistId} from "../../extraction/libraryShelf.ts";

import type {ContextMenu, ElementData} from "@/extraction/Types";

/**
 * Context menu types the video menu leaves out: opening the element and
 * feedback are not menu actions, and the channel gets its own entry.
 */
const hiddenContextMenuTypes: ContextMenu["type"][] = [
  "browse",
  "watch",
  "channel",
  "feedback",
];

/** An entry of the video menu, below the channel entry. */
export type VideoMenuAction =
  /** Opens the playlist picker, which also lists local playlists. */
  | {kind: "addToPlaylist"}
  /** Adds the video to the account's Watch later list. */
  | {kind: "addToWatchLater"}
  /** Runs an entry of YouTube's own context menu. */
  | {kind: "youtube"; entry: ContextMenu};

interface VideoMenuActionOptions {
  /** Watch later belongs to a YouTube account, so it needs a sign-in. */
  signedIn: boolean;
}

/** Entries of YouTube's own context menu the video menu offers. */
export function getVideoMenuEntries(data: ElementData): ContextMenu[] {
  if (!("contextMenu" in data) || !data.contextMenu) {
    return [];
  }

  return data.contextMenu.filter(
    entry => !hiddenContextMenuTypes.includes(entry.type),
  );
}

/**
 * Whether a YouTube entry adds the video to Watch later. The parser types
 * every playlist edit as `addToWatchLater`, so a "Remove from Watch later"
 * entry has to be told apart by its endpoint.
 */
export function isAddToWatchLaterEntry(entry: ContextMenu): boolean {
  if (entry.type !== "addToWatchLater") {
    return false;
  }
  const payload = entry.navEndpoint?.payload as
    | {playlistId?: string; actions?: {action?: string}[]}
    | undefined;
  return (
    payload?.playlistId === watchLaterPlaylistId &&
    payload.actions?.some(action => action.action === "ACTION_ADD_VIDEO") ===
      true
  );
}

/**
 * Entries of the video menu. Videos and shorts always offer saving to a
 * playlist and, when signed in, to Watch later, because most feeds deliver
 * no context menu of their own. YouTube's entries for the same actions are
 * left out so they do not show twice.
 */
export function getVideoMenuActions(
  data: ElementData,
  {signedIn}: VideoMenuActionOptions,
): VideoMenuAction[] {
  const isVideo = data.type === "video" || data.type === "reel";
  const actions: VideoMenuAction[] = [];

  if (isVideo) {
    actions.push({kind: "addToPlaylist"});
    if (signedIn) {
      actions.push({kind: "addToWatchLater"});
    }
  }

  for (const entry of getVideoMenuEntries(data)) {
    const coveredByApp =
      isVideo &&
      (entry.type === "addToPlaylist" ||
        (signedIn && isAddToWatchLaterEntry(entry)));
    if (!coveredByApp) {
      actions.push({kind: "youtube", entry});
    }
  }

  return actions;
}

/**
 * Whether the menu has to look up the author of a video or short before it
 * can offer the channel: the element names no author browse ID, and YouTube's
 * own menu brings no channel entry either.
 */
export function needsVideoMenuAuthorLookup(data: ElementData): boolean {
  if (data.type !== "video" && data.type !== "reel") {
    return false;
  }
  return !resolveVideoMenuChannelId(data);
}

/**
 * Channel the menu's channel entry opens. YouTube's own channel entry wins
 * because it also covers elements whose author carries no browse ID.
 */
export function resolveVideoMenuChannelId(
  data: ElementData,
): string | undefined {
  const contextMenuChannelId =
    "contextMenu" in data
      ? data.contextMenu?.find(entry => entry.type === "channel")?.navEndpoint
          ?.payload.browseId
      : undefined;
  if (contextMenuChannelId) {
    return contextMenuChannelId;
  }

  if (data.type === "video" || data.type === "reel") {
    return data.author?.id || undefined;
  }

  return data.type === "channel" ? data.id : undefined;
}
