import assert from "node:assert/strict";
import test from "node:test";

import {
  displayedLikeCount,
  nextCommentRating,
} from "../src/hooks/comments/commentRating.ts";
import {isCommentsDisabledError} from "../src/hooks/comments/commentRequest.ts";
import {resolveTranslation} from "../src/localization/core.ts";
import {de} from "../src/localization/de.ts";
import {en} from "../src/localization/en.ts";
import {
  createCommentViewModel,
  isCollapsibleComment,
} from "../src/ui/patterns/commentModel.ts";
import {buildCommentRows} from "../src/ui/patterns/commentRows.ts";

const resources = {en, de};
const t = (key, values = {}) =>
  resolveTranslation("en", key, values, resources);

function comment(id, overrides = {}) {
  return {
    id,
    text: `Comment ${id}`,
    pinned: false,
    channelOwner: false,
    ...overrides,
  };
}

function replies(overrides = {}) {
  return {
    expanded: true,
    items: [],
    loading: false,
    error: false,
    hasMore: false,
    ...overrides,
  };
}

test("toggles a like and replaces a dislike, as YouTube's toolbar does", () => {
  assert.deepEqual(nextCommentRating({}, "like"), {
    liked: true,
    disliked: false,
    requests: ["like"],
  });
  assert.deepEqual(nextCommentRating({liked: true}, "like"), {
    liked: false,
    disliked: false,
    requests: ["unlike"],
  });
  assert.deepEqual(nextCommentRating({disliked: true}, "like"), {
    liked: true,
    disliked: false,
    requests: ["undislike", "like"],
  });
  assert.deepEqual(nextCommentRating({liked: true}, "dislike"), {
    liked: false,
    disliked: true,
    requests: ["unlike", "dislike"],
  });
  assert.deepEqual(nextCommentRating({disliked: true}, "dislike"), {
    liked: false,
    disliked: false,
    requests: ["undislike"],
  });
});

test("shows the like count YouTube formatted for the viewer's like state", () => {
  const counts = {likeCount: "1.2K", likeCountLiked: "1.2K"};

  assert.equal(displayedLikeCount({...counts}), "1.2K");
  assert.equal(displayedLikeCount({likeCount: "4", likeCountLiked: "5"}), "4");
  assert.equal(
    displayedLikeCount({liked: true, likeCount: "4", likeCountLiked: "5"}),
    "5",
  );
  // A first like on a comment nobody liked: YouTube sends no count at all.
  assert.equal(displayedLikeCount({liked: true}), "1");
  assert.equal(displayedLikeCount({}), undefined);
});

test("collapses long comments by length or line count", () => {
  assert.equal(isCollapsibleComment("Short"), false);
  assert.equal(isCollapsibleComment("a".repeat(281)), true);
  assert.equal(isCollapsibleComment("1\n2\n3\n4\n5\n6"), true);
  assert.equal(isCollapsibleComment("1\n2\n3\n4\n5"), false);
});

test("marks the viewer's own new comment and the creator's heart", () => {
  const own = createCommentViewModel(
    comment("local-1", {local: true, publishedTime: "now"}),
    {translate: t},
  );

  assert.equal(own.metadataLine, "Your comment");

  const hearted = createCommentViewModel(
    comment("c1", {hearted: true, liked: true, likeCountLiked: "3"}),
    {translate: t},
  );

  assert.equal(hearted.hearted, true);
  assert.equal(hearted.liked, true);
  assert.equal(hearted.likeCount, "3");
  assert.match(hearted.accessibilityLabel, /Hearted by the creator$/);
});

test("hides the reply label when YouTube reports no loadable replies", () => {
  const model = createCommentViewModel(
    comment("c1", {replyCount: "3", hasReplies: false}),
    {translate: t},
  );

  assert.equal(model.replyLabel, undefined);
});

test("flattens threads and their opened replies into one list", () => {
  const rows = buildCommentRows([comment("a"), comment("b"), comment("c")], {
    a: replies({items: [comment("a1"), comment("a2")], hasMore: true}),
    b: replies({expanded: false, items: [comment("b1")]}),
    c: replies({loading: true}),
  });

  assert.deepEqual(
    rows.map(row =>
      row.kind === "comment"
        ? `${row.threadId ? "  " : ""}${row.comment.id}${row.expanded ? "+" : ""}`
        : `  [${row.status}]`,
    ),
    ["a+", "  a1", "  a2", "  [more]", "b", "c+", "  [loading]"],
  );
});

test("reports a failed reply page instead of more replies", () => {
  const rows = buildCommentRows([comment("a")], {
    a: replies({error: true, hasMore: true}),
  });

  assert.deepEqual(rows.at(-1), {
    kind: "repliesStatus",
    key: "a/status",
    threadId: "a",
    status: "error",
  });
});

test("keeps row keys unique when YouTube repeats a comment id", () => {
  const rows = buildCommentRows([comment("a"), comment("a"), comment("")], {});
  const keys = rows.map(row => row.key);

  assert.equal(new Set(keys).size, keys.length);
});

test("offers the comment and live chat strings in both languages", () => {
  const keys = Object.keys(en).filter(
    key =>
      key.startsWith("video.comments.") || key.startsWith("video.liveChat."),
  );

  assert.ok(keys.length > 40);
  for (const key of keys) {
    assert.ok(de[key], `German translation missing for ${key}`);
  }
});

test("uses the singular for one reply and one like", () => {
  const model = createCommentViewModel(
    comment("c1", {replyCount: "1", likeCount: "1"}),
    {translate: t},
  );

  assert.equal(model.replyLabel, "1 reply");
  assert.match(model.accessibilityLabel, /1 like · 1 reply$/);
});

test("tells turned-off comments apart from a failed request", () => {
  assert.equal(
    isCommentsDisabledError(
      new Error("The comments page did not have any content"),
    ),
    true,
  );
  assert.equal(isCommentsDisabledError(new Error("fetch failed")), false);
  assert.equal(isCommentsDisabledError(undefined), false);
});
