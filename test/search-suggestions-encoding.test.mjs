import assert from "node:assert/strict";
import test from "node:test";
import {URL} from "node:url";
import Innertube from "youtubei.js";

// Regression test for the youtubei.js patch: without `oe=utf-8` the suggestion
// endpoint answers in ISO-8859-1, and React Native decodes umlauts as "?".
const SUGGESTION_PAYLOAD = [
  "müller",
  [
    ["müller wohlfahrt", 0, [512]],
    ["müllermilch", 0, [512]],
  ],
  {k: 1},
];

test("search suggestions request UTF-8 output", async () => {
  let requestedUrl;
  const session = {
    context: {client: {hl: "de", gl: "DE"}},
    cookie: "",
    http: {
      fetch_function: async url => {
        requestedUrl = new URL(url);
        // The library only reads the body text.
        return {
          text: async () =>
            `window.google.ac.h(${JSON.stringify(SUGGESTION_PAYLOAD)})`,
        };
      },
    },
  };

  const suggestions = await new Innertube(session).getSearchSuggestions(
    "müller",
  );

  assert.equal(requestedUrl.searchParams.get("oe"), "utf-8");
  assert.equal(requestedUrl.searchParams.get("q"), "müller");
  assert.deepEqual(suggestions, ["müller wohlfahrt", "müllermilch"]);
});
