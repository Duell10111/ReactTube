import assert from "node:assert/strict";
import test from "node:test";

import {
  getContextMenuPanel,
  getInlineFeedbackEntries,
  getPanelFeedbackEntries,
  isFeedbackProcessed,
  removeDismissedElement,
} from "../src/extraction/feedbackMenu.ts";

const runs = text => ({runs: [{text}]});
const feedback = (token, extra) => ({
  feedbackEndpoint: {
    feedbackToken: token,
    uiActions: {hideEnclosingContainer: true},
    ...extra,
  },
});
const toast = text => ({
  openPopupAction: {
    popup: {overlayMessageRenderer: {title: runs(text)}},
    popupType: "TOAST",
  },
});
const blockChannel = {
  openPopupAction: {
    popup: {
      overlaySectionRenderer: {
        overlay: {
          overlayTwoPanelRenderer: {
            actionPanel: {
              overlayPanelRenderer: {
                header: {
                  overlayPanelHeaderRenderer: {
                    title: runs("Don't recommend channel"),
                    subtitle: runs("We won't recommend this channel"),
                  },
                },
                content: {
                  overlayPanelItemListRenderer: {
                    items: [
                      {
                        compactLinkRenderer: {
                          title: runs("Confirm"),
                          serviceEndpoint: {
                            commandExecutorCommand: {
                              commands: [
                                feedback("block", {
                                  actions: [
                                    {removeItemAction: {childId: "v"}},
                                    toast("Channel removed"),
                                  ],
                                }),
                                {signalAction: {signal: "CLOSE_POPUP"}},
                              ],
                            },
                          },
                        },
                      },
                      {
                        compactLinkRenderer: {
                          title: runs("Go back"),
                          serviceEndpoint: {
                            signalAction: {signal: "POPUP_BACK"},
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

const element = payload => ({
  type: "video",
  id: "v",
  originalNode: {on_long_press_endpoint: {payload}},
});
const inline = items =>
  element({
    menu: {
      menuRenderer: {
        items: items.map(item => ({menuServiceItemRenderer: item})),
      },
    },
  });

test("reads feedback from the menu that came with a tile", () => {
  const entries = getInlineFeedbackEntries(
    inline([
      {text: runs("Save"), serviceEndpoint: {playlistEditEndpoint: {}}},
      {text: runs("Not interested"), serviceEndpoint: feedback("no")},
      {text: runs("Don't recommend channel"), command: blockChannel},
    ]),
  );

  assert.deepEqual(
    entries.map(entry => [
      entry.text,
      entry.endpoint.feedbackToken,
      entry.confirmation?.message,
      entry.successMessage,
    ]),
    [
      ["Not interested", "no", undefined, undefined],
      [
        "Don't recommend channel",
        "block",
        "We won't recommend this channel",
        "Channel removed",
      ],
    ],
  );
});

test("leaves out feedback that does not hide the entry", () => {
  const showFewer = {
    text: runs("Show fewer Shorts"),
    serviceEndpoint: {feedbackEndpoint: {feedbackToken: "fewer"}},
  };
  assert.deepEqual(getInlineFeedbackEntries(inline([showFewer])), []);
  assert.deepEqual(getInlineFeedbackEntries({type: "video", id: "v"}), []);
});

test("recognises the menu YouTube loads on demand", () => {
  const panel = {
    identifier: {tag: "PAcontext_menu"},
    globalConfiguration: {params: "abc"},
  };
  assert.deepEqual(getContextMenuPanel(element(panel)), {
    panelId: "PAcontext_menu",
    params: "abc",
  });
  assert.equal(
    getContextMenuPanel(element({...panel, identifier: {tag: "other"}})),
    undefined,
  );
  assert.equal(getContextMenuPanel(inline([])), undefined);
});

test("reads feedback from a loaded menu", () => {
  const item = (text, command) => ({
    listItemViewModel: {
      title: {content: text},
      rendererContext: {commandContext: {onTap: {innertubeCommand: command}}},
    },
  });
  const response = {
    content: {
      engagementPanelSectionListRenderer: {
        content: {
          listViewModel: {
            listItems: [
              item("Play", {commandExecutorCommand: {commands: []}}),
              item("Not interested", feedback("no")),
              item("Don't recommend channel", blockChannel),
            ],
          },
        },
      },
    },
  };

  assert.deepEqual(
    getPanelFeedbackEntries(response).map(entry => [
      entry.text,
      entry.confirmation !== undefined,
    ]),
    [
      ["Not interested", false],
      ["Don't recommend channel", true],
    ],
  );
  assert.deepEqual(getPanelFeedbackEntries({}), []);
});

test("accepts feedback only when YouTube processed it", () => {
  assert.equal(
    isFeedbackProcessed({feedbackResponses: [{isProcessed: true}]}),
    true,
  );
  assert.equal(
    isFeedbackProcessed({feedbackResponses: [{isProcessed: false}]}),
    false,
  );
  assert.equal(isFeedbackProcessed({feedbackResponses: []}), false);
  assert.equal(isFeedbackProcessed(undefined), false);
});

test("removes a dismissed entry from the list it belongs to", () => {
  const [a, b, sameVideo] = [{}, {}, {}].map(originalNode => ({
    type: "video",
    id: "same",
    originalNode,
  }));
  const shelf = {id: "shelf", parsedData: [a, b]};
  const other = {id: "other", parsedData: [sameVideo]};

  assert.deepEqual(removeDismissedElement([shelf, other], a.originalNode), [
    {id: "shelf", parsedData: [b]},
    other,
  ]);
  assert.deepEqual(
    removeDismissedElement([shelf, other], sameVideo.originalNode),
    [shelf],
  );
  assert.deepEqual(removeDismissedElement([a, b], b.originalNode), [a]);
});

test("keeps the same array when nothing was dismissed", () => {
  const items = [{type: "video", id: "a", originalNode: {}}];
  assert.equal(removeDismissedElement(items, {}), items);
});
