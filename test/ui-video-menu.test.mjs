import assert from "node:assert/strict";
import test from "node:test";

import {
  getVideoMenuActions,
  getVideoMenuEntries,
  isAddToWatchLaterEntry,
  needsVideoMenuAuthorLookup,
  resolveVideoMenuChannelId,
} from "../src/hooks/general/videoMenuModel.ts";
import {resolveMediaCardAuthorRoute} from "../src/ui/patterns/mediaCardRouting.ts";

const video = overrides => ({
  type: "video",
  id: "video-1",
  title: "Video",
  thumbnailImage: {url: "", width: 0, height: 0},
  author: {id: "UC-author", name: "Author"},
  ...overrides,
});

const channelEntry = browseId => ({
  type: "channel",
  text: "Go to channel",
  navEndpoint: {payload: {browseId}},
});

test("prefers the channel entry of YouTube's context menu", () => {
  assert.equal(
    resolveVideoMenuChannelId(
      video({contextMenu: [channelEntry("UC-context")]}),
    ),
    "UC-context",
  );
});

test("falls back to the author of videos and shorts", () => {
  assert.equal(resolveVideoMenuChannelId(video()), "UC-author");
  assert.equal(resolveVideoMenuChannelId(video({type: "reel"})), "UC-author");
});

test("offers no channel without an author browse ID", () => {
  assert.equal(
    resolveVideoMenuChannelId(video({author: {id: "", name: "Author"}})),
    undefined,
  );
  assert.equal(
    resolveVideoMenuChannelId(video({author: undefined})),
    undefined,
  );
});

test("keeps only actionable context menu entries", () => {
  const entries = getVideoMenuEntries(
    video({
      contextMenu: [
        {type: "watch", text: "Play"},
        {type: "browse", text: "Open"},
        channelEntry("UC-context"),
        {type: "feedback", text: "Not interested"},
        {type: "addToPlaylist", text: "Save"},
        {type: "addToWatchLater", text: "Watch later"},
      ],
    }),
  );

  assert.deepEqual(
    entries.map(entry => entry.type),
    ["addToPlaylist", "addToWatchLater"],
  );
  assert.deepEqual(getVideoMenuEntries(video()), []);
});

const watchLaterEntry = (action, playlistId = "WL") => ({
  type: "addToWatchLater",
  text: action === "ACTION_ADD_VIDEO" ? "Save to Watch later" : "Remove",
  navEndpoint: {payload: {playlistId, actions: [{action}]}},
});

const kinds = actions =>
  actions.map(action =>
    action.kind === "youtube" ? `youtube:${action.entry.text}` : action.kind,
  );

test("tells adding to Watch later apart from other playlist edits", () => {
  assert.equal(
    isAddToWatchLaterEntry(watchLaterEntry("ACTION_ADD_VIDEO")),
    true,
  );
  assert.equal(
    isAddToWatchLaterEntry(watchLaterEntry("ACTION_REMOVE_VIDEO_BY_VIDEO_ID")),
    false,
  );
  assert.equal(
    isAddToWatchLaterEntry(watchLaterEntry("ACTION_ADD_VIDEO", "PL-other")),
    false,
  );
  assert.equal(isAddToWatchLaterEntry({type: "action", text: "Share"}), false);
});

test("offers saving to a playlist and Watch later without a context menu", () => {
  assert.deepEqual(kinds(getVideoMenuActions(video(), {signedIn: true})), [
    "addToPlaylist",
    "addToWatchLater",
  ]);
  assert.deepEqual(
    kinds(getVideoMenuActions(video({type: "reel"}), {signedIn: true})),
    ["addToPlaylist", "addToWatchLater"],
  );
});

test("offers Watch later only when signed in", () => {
  assert.deepEqual(kinds(getVideoMenuActions(video(), {signedIn: false})), [
    "addToPlaylist",
  ]);
});

test("replaces YouTube's save entries instead of showing them twice", () => {
  const actions = getVideoMenuActions(
    video({
      contextMenu: [
        {type: "addToPlaylist", text: "Save"},
        watchLaterEntry("ACTION_ADD_VIDEO"),
        watchLaterEntry("ACTION_REMOVE_VIDEO_BY_VIDEO_ID"),
        {type: "action", text: "Share"},
      ],
    }),
    {signedIn: true},
  );

  assert.deepEqual(kinds(actions), [
    "addToPlaylist",
    "addToWatchLater",
    "youtube:Remove",
    "youtube:Share",
  ]);
});

test("keeps YouTube's Watch later entry when signed out", () => {
  const actions = getVideoMenuActions(
    video({contextMenu: [watchLaterEntry("ACTION_ADD_VIDEO")]}),
    {signedIn: false},
  );

  assert.deepEqual(kinds(actions), [
    "addToPlaylist",
    "youtube:Save to Watch later",
  ]);
});

test("adds no save entries to elements that are not videos", () => {
  const playlist = {
    type: "playlist",
    id: "PL-1",
    title: "Playlist",
    thumbnailImage: {url: "", width: 0, height: 0},
    contextMenu: [{type: "action", text: "Share"}],
  };

  assert.deepEqual(kinds(getVideoMenuActions(playlist, {signedIn: true})), [
    "youtube:Share",
  ]);
});

test("looks up the author only when no channel is known", () => {
  assert.equal(needsVideoMenuAuthorLookup(video()), false);
  assert.equal(
    needsVideoMenuAuthorLookup(video({author: {id: "", name: "Author"}})),
    true,
  );
  assert.equal(
    needsVideoMenuAuthorLookup(video({type: "reel", author: undefined})),
    true,
  );
  assert.equal(
    needsVideoMenuAuthorLookup(
      video({author: undefined, contextMenu: [channelEntry("UC-context")]}),
    ),
    false,
  );
  assert.equal(
    needsVideoMenuAuthorLookup({type: "playlist", id: "PL-1", title: "List"}),
    false,
  );
});

test("links the card avatar to the author's channel", () => {
  assert.deepEqual(resolveMediaCardAuthorRoute(video()), {
    routeName: "ChannelScreen",
    params: {channelId: "UC-author"},
  });
  assert.deepEqual(resolveMediaCardAuthorRoute(video({music: true})), {
    routeName: "MusicChannelScreen",
    params: {artistId: "UC-author"},
  });
});

test("leaves the avatar without a target when there is no channel to open", () => {
  assert.equal(
    resolveMediaCardAuthorRoute(video({author: {id: "", name: "Author"}})),
    undefined,
  );
  assert.equal(
    resolveMediaCardAuthorRoute({
      type: "channel",
      id: "UC-channel",
      title: "Channel",
      thumbnailImage: {url: "", width: 0, height: 0},
      author: {id: "UC-channel", name: "Channel"},
    }),
    undefined,
  );
});
