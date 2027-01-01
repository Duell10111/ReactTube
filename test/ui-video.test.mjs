import assert from "node:assert/strict";
import test from "node:test";

import {resolveVideoDetailFallback} from "../src/extraction/videoInfoFallback.ts";
import {mergeCommentPages} from "../src/hooks/comments/commentPages.ts";
import {requestCommentsWithFallback} from "../src/hooks/comments/commentRequest.ts";
import {resolveTranslation} from "../src/localization/core.ts";
import {de} from "../src/localization/de.ts";
import {en} from "../src/localization/en.ts";
import {createCommentViewModel} from "../src/ui/patterns/commentModel.ts";
import {splitDescriptionBlocks} from "../src/ui/patterns/descriptionBlocks.ts";
import {
  getPlayerHeight,
  getVideoDetailLayout,
} from "../src/ui/patterns/videoDetailLayout.ts";
import {createVideoDetailViewModel} from "../src/ui/patterns/videoDetailModel.ts";

const resources = {en, de};
const t = (key, values = {}) =>
  resolveTranslation("en", key, values, resources);
const tDe = (key, values = {}) =>
  resolveTranslation("de", key, values, resources);

function videoInfo(overrides = {}) {
  return {
    id: "video-1",
    title: "A video title",
    short_views: "1.2M views",
    publishDate: "2 days ago",
    channel: {id: "channel-1", name: "A channel", url: "https://example.test"},
    channel_id: "channel-1",
    ...overrides,
  };
}

function actionIds(model) {
  return model.actions.map(action => action.id);
}

test("stacks the player above the feed while the screen is portrait", () => {
  for (const layout of ["compact", "medium", "expanded"]) {
    const result = getVideoDetailLayout({layout, landscape: false});

    assert.equal(result.mode, "stacked");
    assert.equal(result.playerColumnRatio, 1);
    assert.equal(result.panelPresentation, "sheet");
    assert.equal(result.metadataBesidePlayer, false);
  }
});

test("splits player and up next in landscape on phone and tablet", () => {
  const phone = getVideoDetailLayout({layout: "compact", landscape: true});
  const tablet = getVideoDetailLayout({layout: "expanded", landscape: true});

  assert.equal(phone.mode, "split");
  assert.equal(tablet.mode, "split");
  assert.ok(phone.playerColumnRatio < 1);
  assert.equal(phone.metadataBesidePlayer, true);
  assert.equal(phone.panelPresentation, "side");
  assert.equal(tablet.panelPresentation, "side");
  // A phone in landscape has the height problem a tablet does not have.
  assert.equal(phone.reducedChrome, true);
  assert.equal(tablet.reducedChrome, false);
});

test("opens panels beside the video on TV instead of as a sheet", () => {
  const tv = getVideoDetailLayout({layout: "tv", landscape: true});

  assert.equal(tv.mode, "tv");
  assert.equal(tv.panelPresentation, "side");
});

test("derives the player height from its own column, never from the screen", () => {
  const stacked = getVideoDetailLayout({layout: "compact", landscape: false});
  const split = getVideoDetailLayout({layout: "compact", landscape: true});

  assert.equal(getPlayerHeight(1600, stacked), 900);
  assert.equal(
    getPlayerHeight(1600, split),
    Math.round((1600 * split.playerColumnRatio) / (16 / 9)),
  );
});

test("builds the metadata line from views and publish date", () => {
  const model = createVideoDetailViewModel(videoInfo(), {translate: t});

  assert.deepEqual(model.metadata, ["1.2M views", "2 days ago"]);
  assert.equal(model.metadataLine, "1.2M views · 2 days ago");
  assert.equal(model.channel.name, "A channel");
  assert.match(model.accessibilityLabel, /A video title · A channel/);
});

test("leaves out metadata parts a video does not report", () => {
  const model = createVideoDetailViewModel(
    videoInfo({short_views: undefined, publishDate: ""}),
    {translate: t},
  );

  assert.deepEqual(model.metadata, []);
  assert.equal(model.metadataLine, "");
});

test("offers only the actions a surface can carry out", () => {
  const minimal = createVideoDetailViewModel(videoInfo(), {translate: t});

  assert.deepEqual(actionIds(minimal), [
    "like",
    "dislike",
    "save",
    "description",
  ]);

  const full = createVideoDetailViewModel(
    videoInfo({
      playlist: {
        id: "playlist-1",
        title: "A playlist",
        content: [{id: "a"}, {id: "b"}, {id: "c"}],
        current_index: 1,
        is_infinite: false,
      },
    }),
    {
      translate: t,
      canDownload: true,
      canShare: true,
      canOpenComments: true,
    },
  );

  assert.deepEqual(actionIds(full), [
    "like",
    "dislike",
    "save",
    "download",
    "share",
    "description",
    "comments",
    "queue",
  ]);
});

test("takes the rating from the action endpoint, not only from the video", () => {
  const model = createVideoDetailViewModel(videoInfo({liked: false}), {
    translate: t,
    liked: true,
  });

  const like = model.actions.find(action => action.id === "like");
  const dislike = model.actions.find(action => action.id === "dislike");

  assert.equal(like.active, true);
  assert.equal(dislike.active, false);
  assert.equal(like.label, "Like");
});

test("translates the actions", () => {
  const model = createVideoDetailViewModel(videoInfo(), {translate: tDe});

  assert.deepEqual(
    model.actions.map(action => action.label),
    ["Gefällt mir", "Gefällt mir nicht", "Speichern", "Beschreibung"],
  );
});

test("labels the download action with the download state", () => {
  const action = (translate, download) =>
    createVideoDetailViewModel(videoInfo(), {
      canDownload: true,
      download,
      translate,
    }).actions.find(item => item.id === "download");

  assert.equal(action(t).label, "Download");
  assert.equal(action(tDe).label, "Herunterladen");
  assert.equal(action(t, {status: "running", progress: 0.456}).label, "45%");
  assert.equal(action(tDe, {status: "running", progress: 0.456}).label, "45 %");
  assert.equal(action(t, {status: "paused", progress: 0.3}).label, "Paused");
  const downloaded = action(tDe, {status: "downloaded", progress: 1});
  assert.equal(downloaded.label, "Heruntergeladen");
  assert.equal(downloaded.active, true);
  assert.equal(downloaded.icon, "download-done");
});

test("keeps the queue position inside the playlist it describes", () => {
  const model = createVideoDetailViewModel(
    videoInfo({
      playlist: {
        id: "playlist-1",
        title: "A playlist",
        content: [{id: "a"}, {id: "b"}],
        current_index: 7,
        is_infinite: false,
      },
    }),
    {translate: t},
  );

  assert.equal(model.queue.currentIndex, 1);
  assert.equal(model.queue.positionLabel, "2 of 2");
  assert.equal(model.queue.total, 2);
});

test("treats a blank description as no description", () => {
  const blank = createVideoDetailViewModel(videoInfo({description: "   "}), {
    translate: t,
  });
  const present = createVideoDetailViewModel(
    videoInfo({description: "Some text"}),
    {translate: t},
  );

  assert.equal(blank.hasDescription, false);
  assert.equal(blank.description, undefined);
  assert.equal(present.hasDescription, true);
});

test("fills TV detail fields from the standard video response", () => {
  const commentsEntryPointHeader = {
    comments_count: "12",
    header_text: "Comments",
  };
  const resolved = resolveVideoDetailFallback(
    {description: "   ", commentsEntryPointHeader: undefined},
    {description: "Full description", commentsEntryPointHeader},
  );

  assert.equal(resolved.description, "Full description");
  assert.equal(resolved.commentsEntryPointHeader, commentsEntryPointHeader);

  const primary = resolveVideoDetailFallback(
    {description: "TV description", commentsEntryPointHeader},
    {description: "Fallback description", commentsEntryPointHeader: undefined},
  );

  assert.equal(primary.description, "TV description");
  assert.equal(primary.commentsEntryPointHeader, commentsEntryPointHeader);
});

test("falls back when the first comment session returns an empty page", async () => {
  const emptyPage = {contents: []};
  const populatedPage = {contents: [{id: "comment-1"}]};
  const calls = [];
  const result = await requestCommentsWithFallback("video-1", [
    {
      getComments: async videoId => {
        calls.push(`account:${videoId}`);
        return emptyPage;
      },
    },
    {
      getComments: async videoId => {
        calls.push(`anonymous:${videoId}`);
        return populatedPage;
      },
    },
  ]);

  assert.equal(result, populatedPage);
  assert.deepEqual(calls, ["account:video-1", "anonymous:video-1"]);
});

test("moves the counts YouTube formats into the toolbar and label", () => {
  const comment = {
    id: "comment-1",
    text: "A comment",
    author: {
      id: "channel-2",
      name: "A commenter",
      thumbnail: {url: "https://example.test/avatar.jpg", width: 1, height: 1},
    },
    publishedTime: "3 hours ago",
    likeCount: "1.2K",
    replyCount: "12",
    pinned: true,
    channelOwner: false,
  };

  const model = createCommentViewModel(comment, {translate: t});

  assert.equal(model.metadataLine, "3 hours ago");
  assert.equal(model.likeCount, "1.2K");
  assert.equal(model.replyLabel, "12 replies");
  assert.equal(model.avatarUrl, "https://example.test/avatar.jpg");
  assert.equal(model.authorChannelId, "channel-2");
  assert.equal(
    model.accessibilityLabel,
    "Pinned · A commenter · A comment · 3 hours ago · 1.2K likes · 12 replies",
  );

  const german = createCommentViewModel(comment, {translate: tDe});

  assert.equal(german.replyLabel, "12 Antworten");
  assert.match(german.accessibilityLabel, /1\.2K Likes · 12 Antworten$/);
});

test("drops the counts a comment does not carry", () => {
  const model = createCommentViewModel(
    {
      id: "comment-2",
      text: "A comment",
      pinned: false,
      channelOwner: false,
    },
    {translate: t},
  );

  assert.equal(model.metadataLine, "");
  assert.equal(model.authorName, undefined);
});

test("keeps looking for comments while a page carries nothing readable", async () => {
  // A page of comment nodes without their entity batch: ids, no text, no
  // author. It answered the request, but nothing can be rendered from it.
  const shellPage = {contents: [{id: "comment-1"}, {id: "comment-2"}]};
  const readablePage = {contents: [{id: "comment-3", text: "A comment"}]};
  const calls = [];
  const isUsable = page => page.contents.some(entry => entry.text);

  const result = await requestCommentsWithFallback(
    "video-1",
    [
      {
        getComments: async () => {
          calls.push("account");
          return shellPage;
        },
      },
      {
        getComments: async () => {
          calls.push("anonymous");
          return readablePage;
        },
      },
    ],
    {isUsable},
  );

  assert.equal(result, readablePage);
  assert.deepEqual(calls, ["account", "anonymous"]);
});

test("keeps the unreadable page when no session does better", async () => {
  const shellPage = {contents: [{id: "comment-1"}]};
  const result = await requestCommentsWithFallback(
    "video-1",
    [{getComments: async () => shellPage}],
    {isUsable: page => page.contents.some(entry => entry.text)},
  );

  assert.equal(result, shellPage);
});

test("splits a description into blocks a remote can step through", () => {
  const paragraph = "word ".repeat(200).trim();
  const blocks = splitDescriptionBlocks(paragraph, 100);

  assert.ok(blocks.length > 1);
  for (const block of blocks) {
    assert.ok(block.length <= 100, `block too long: ${block.length}`);
    assert.equal(block, block.trim());
  }
  assert.equal(blocks.join(" "), paragraph);
});

test("keeps short lines together and drops empty description blocks", () => {
  assert.deepEqual(splitDescriptionBlocks("", 100), []);
  assert.deepEqual(splitDescriptionBlocks("   \n\n  ", 100), []);
  assert.deepEqual(splitDescriptionBlocks("One line", 100), ["One line"]);
  assert.deepEqual(splitDescriptionBlocks("First\n\nSecond", 100), [
    "First\n\nSecond",
  ]);

  const blocks = splitDescriptionBlocks("First line\nSecond line", 12);

  assert.deepEqual(blocks, ["First line", "Second line"]);
});

test("appends a continuation page without repeating what is loaded", () => {
  const loaded = [{id: "a"}, {id: "b"}];
  const continuation = [{id: "b"}, {id: "c"}];

  assert.deepEqual(
    mergeCommentPages(loaded, continuation).map(comment => comment.id),
    ["a", "b", "c"],
  );
  // The same page twice — which is what a double continuation request does.
  assert.deepEqual(
    mergeCommentPages(loaded, loaded).map(comment => comment.id),
    ["a", "b"],
  );
  // A page that repeats a comment within itself.
  assert.deepEqual(
    mergeCommentPages([], [{id: "a"}, {id: "a"}]).map(comment => comment.id),
    ["a"],
  );
});
