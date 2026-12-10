import assert from "node:assert/strict";
import test from "node:test";

import {
  applyLiveChatEvents,
  argbToColor,
  parseLiveChatAction,
  parseLiveChatItem,
} from "../src/extraction/liveChatModel.ts";

function textMessage(id, overrides = {}) {
  return {
    type: "LiveChatTextMessage",
    id,
    message: {text: `Message ${id}`},
    author: {id: "UC-viewer", name: "@viewer", thumbnails: [], badges: []},
    timestamp_text: "0:42",
    ...overrides,
  };
}

function message(id, authorId = "UC-viewer") {
  return {
    id,
    kind: "text",
    text: `Message ${id}`,
    author: {
      id: authorId,
      name: authorId,
      owner: false,
      moderator: false,
      verified: false,
      member: false,
    },
  };
}

test("reads a text message with its author's chat roles", () => {
  const parsed = parseLiveChatItem(
    textMessage("m1", {
      author: {
        id: "UC-owner",
        name: "@channel",
        thumbnails: [{url: "//yt3.example/avatar.jpg"}],
        badges: [
          {icon_type: "VERIFIED", custom_thumbnail: []},
          {icon_type: "OWNER", custom_thumbnail: []},
        ],
      },
    }),
  );

  assert.deepEqual(parsed, {
    id: "m1",
    kind: "text",
    text: "Message m1",
    timestampText: "0:42",
    author: {
      id: "UC-owner",
      name: "@channel",
      avatarUrl: "https://yt3.example/avatar.jpg",
      owner: true,
      moderator: false,
      verified: true,
      member: false,
      memberBadgeUrl: undefined,
    },
  });
});

test("treats a badge with its own image as a membership badge", () => {
  const parsed = parseLiveChatItem(
    textMessage("m1", {
      author: {
        id: "UC-member",
        name: "@member",
        badges: [
          {custom_thumbnail: [{url: "https://example.test/badge.png"}]},
          {icon_type: "MODERATOR", custom_thumbnail: []},
        ],
      },
    }),
  );

  assert.equal(parsed.author.member, true);
  assert.equal(parsed.author.moderator, true);
  assert.equal(parsed.author.memberBadgeUrl, "https://example.test/badge.png");
});

test("reads a Super Chat with its amount and YouTube's colors", () => {
  const parsed = parseLiveChatItem({
    type: "LiveChatPaidMessage",
    id: "p1",
    message: {text: "Thanks!"},
    author: {id: "UC-fan", name: "@fan", badges: []},
    purchase_amount: "€5.00",
    // 0xFF1E88E5 and 0xFF1565C0: values above 2^31, as YouTube sends them.
    body_background_color: 4280191205,
    header_background_color: 4279592384,
    body_text_color: 4294967295,
  });

  assert.equal(parsed.kind, "paid");
  assert.equal(parsed.amount, "€5.00");
  assert.equal(parsed.text, "Thanks!");
  assert.deepEqual(parsed.colors, {
    background: "rgba(30, 136, 229, 1)",
    header: "rgba(21, 101, 192, 1)",
    text: "rgba(255, 255, 255, 1)",
  });
});

test("converts ARGB integers including transparency", () => {
  assert.equal(argbToColor(0x80ff0000), "rgba(255, 0, 0, 0.5)");
  assert.equal(argbToColor(-1), "rgba(255, 255, 255, 1)");
  assert.equal(argbToColor(undefined), undefined);
});

test("reads membership and gift announcements", () => {
  const membership = parseLiveChatItem({
    type: "LiveChatMembershipItem",
    id: "mem1",
    header_subtext: {text: "Welcome to Members!"},
    author: {id: "UC-new", name: "@new", badges: []},
  });

  assert.equal(membership.kind, "membership");
  assert.equal(membership.headline, "Welcome to Members!");

  const gift = parseLiveChatItem({
    type: "LiveChatSponsorshipsGiftPurchaseAnnouncement",
    id: "g1",
    author_external_channel_id: "UC-gifter",
    header: {
      author_name: {text: "@gifter"},
      author_photo: [{url: "https://example.test/g.jpg"}],
      author_badges: [],
      primary_text: {text: "Gifted 5 memberships"},
    },
  });

  assert.equal(gift.kind, "gift");
  assert.equal(gift.headline, "Gifted 5 memberships");
  assert.equal(gift.author.id, "UC-gifter");
  assert.equal(gift.author.name, "@gifter");
});

test("skips items the chat does not show", () => {
  assert.equal(
    parseLiveChatItem({type: "LiveChatPlaceholderItem", id: "x"}),
    undefined,
  );
  assert.equal(parseLiveChatItem({type: "LiveChatTextMessage"}), undefined);
  assert.deepEqual(
    parseLiveChatAction({type: "AddLiveChatTickerItemAction"}),
    [],
  );
});

test("turns chat actions into list events", () => {
  assert.deepEqual(
    parseLiveChatAction({
      type: "AddChatItemAction",
      item: textMessage("m1"),
    }).map(event => [event.type, event.message.id]),
    [["add", "m1"]],
  );
  assert.deepEqual(
    parseLiveChatAction({
      type: "MarkChatItemAsDeletedAction",
      target_item_id: "m1",
      deleted_state_message: {text: "[message retracted]"},
    }),
    [{type: "delete", id: "m1", text: "[message retracted]"}],
  );
  assert.deepEqual(
    parseLiveChatAction({
      type: "RemoveChatItemByAuthorAction",
      external_channel_id: "UC-spam",
    }),
    [{type: "removeByAuthor", authorId: "UC-spam"}],
  );
  assert.deepEqual(
    parseLiveChatAction({
      type: "ReplayChatItemAction",
      actions: [
        {type: "AddChatItemAction", item: textMessage("r1")},
        {type: "AddChatItemAction", item: textMessage("r2")},
      ],
    }).map(event => event.message.id),
    ["r1", "r2"],
  );
});

test("replaces a message that arrives twice instead of adding it again", () => {
  const sent = {...message("m1"), text: "echo"};
  const polled = {...message("m1"), text: "from poll"};

  const messages = applyLiveChatEvents(
    [message("m0")],
    [
      {type: "add", message: sent},
      {type: "add", message: polled},
    ],
  );

  assert.deepEqual(
    messages.map(entry => [entry.id, entry.text]),
    [
      ["m0", "Message m0"],
      ["m1", "from poll"],
    ],
  );
});

test("applies moderation to single messages and whole authors", () => {
  const start = [
    message("m1", "UC-a"),
    message("m2", "UC-spam"),
    message("m3", "UC-a"),
    message("m4", "UC-troll"),
  ];

  const result = applyLiveChatEvents(start, [
    {type: "delete", id: "m1", text: "[deleted]"},
    {type: "removeByAuthor", authorId: "UC-spam"},
    {type: "deleteByAuthor", authorId: "UC-troll", text: "[banned]"},
    {
      type: "replace",
      id: "m3",
      message: {...message("m3b", "UC-a"), text: "edited"},
    },
  ]);

  assert.deepEqual(
    result.map(entry => [entry.id, entry.deletedText ?? entry.text]),
    [
      ["m1", "[deleted]"],
      ["m3b", "edited"],
      ["m4", "[banned]"],
    ],
  );
});

test("keeps only the newest messages", () => {
  const start = Array.from({length: 5}, (_, index) => message(`m${index}`));
  const result = applyLiveChatEvents(
    start,
    [{type: "add", message: message("m5")}],
    3,
  );

  assert.deepEqual(
    result.map(entry => entry.id),
    ["m3", "m4", "m5"],
  );
});
