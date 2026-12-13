import assert from "node:assert/strict";
import test from "node:test";

import {
  firstCallableEndpoint,
  isCallableEndpoint,
  watchPlaylistId,
  wrappedWatchEndpoint,
} from "../src/extraction/navigationEndpoint.ts";

// What youtubei.js builds from `new NavigationEndpoint(undefined)`: a play
// button whose response had no `playNavigationEndpoint`.
const empty = {metadata: {}, payload: {}};
const watch = {name: "watchEndpoint", metadata: {api_url: "/player"}};
const command = {command: {type: "CommandExecutorCommand"}, metadata: {}};

test("an endpoint without api path or command cannot be called", () => {
  assert.equal(isCallableEndpoint(empty), false);
  assert.equal(isCallableEndpoint(undefined), false);
  assert.equal(isCallableEndpoint(watch), true);
  assert.equal(isCallableEndpoint(command), true);
});

test("an empty overlay endpoint falls back to the item's endpoint", () => {
  assert.equal(firstCallableEndpoint(empty, watch), watch);
  assert.equal(firstCallableEndpoint(watch, empty), watch);
  assert.equal(firstCallableEndpoint(empty, undefined), undefined);
});

test("browse ids lose their VL prefix for the player", () => {
  assert.equal(
    watchPlaylistId("VLRDCLAK5uy_k1Wu8QbZASiGVqr1wmie9NIYo38aBqscQ"),
    "RDCLAK5uy_k1Wu8QbZASiGVqr1wmie9NIYo38aBqscQ",
  );
  assert.equal(watchPlaylistId("PLabc"), "PLabc");
});

// The select endpoint of a tile in the signed-in TV home shelf "New music
// videos this week": a watch endpoint wrapped together with a feedback
// endpoint, which the player cannot resolve on its own.
const wrapped = {
  name: "commandExecutorCommand",
  payload: {
    commands: [
      {feedbackEndpoint: {feedbackToken: "token"}},
      {watchEndpoint: {videoId: "coKJ5Ulz-cI", playlistId: "RDcoKJ5Ulz-cI"}},
    ],
  },
};

test("the watch endpoint inside a command executor is found", () => {
  assert.deepEqual(wrappedWatchEndpoint(wrapped), {
    videoId: "coKJ5Ulz-cI",
    playlistId: "RDcoKJ5Ulz-cI",
  });
});

test("endpoints without a wrapped watch endpoint are left alone", () => {
  assert.equal(wrappedWatchEndpoint(watch), undefined);
  assert.equal(wrappedWatchEndpoint(undefined), undefined);
  assert.equal(
    wrappedWatchEndpoint({
      name: "commandExecutorCommand",
      payload: {commands: [{feedbackEndpoint: {}}]},
    }),
    undefined,
  );
  assert.equal(
    wrappedWatchEndpoint({name: "commandExecutorCommand", payload: {}}),
    undefined,
  );
});
