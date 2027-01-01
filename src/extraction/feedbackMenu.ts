import type {ElementData} from "./Types";

type Raw = Record<string, any>;

/** An entry of YouTube's menu that rates or removes an item. */
export interface FeedbackEntry {
  /** YouTube's own label, in the content language. */
  text: string;
  /** The raw `feedbackEndpoint`, sent back as is. */
  endpoint: Raw;
  /** Set when YouTube asks before it sends the feedback. */
  confirmation?: {message?: string};
  /** YouTube's message for a processed feedback. */
  successMessage?: string;
}

/** Request for a menu that YouTube only loads when it is opened. */
export interface ContextMenuPanel {
  panelId: string;
  params: string;
}

const contextMenuPanelId = "PAcontext_menu";

function getText(text: Raw | undefined): string | undefined {
  const value =
    text?.simpleText ??
    text?.content ??
    text?.runs?.map((run: Raw) => run.text).join("");
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function getLongPressPayload(element: ElementData): Raw | undefined {
  return (element.originalNode as Raw | undefined)?.on_long_press_endpoint
    ?.payload;
}

/**
 * Regular videos of the TV home feed carry no menu, only the address of one.
 */
export function getContextMenuPanel(
  element: ElementData,
): ContextMenuPanel | undefined {
  const payload = getLongPressPayload(element);
  const panelId = payload?.identifier?.tag;
  const params = payload?.globalConfiguration?.params;
  return panelId === contextMenuPanelId && typeof params === "string"
    ? {panelId, params}
    : undefined;
}

/** The feedback of a command, unwrapping the list it may be part of. */
function findFeedbackEndpoint(command: Raw | undefined): Raw | undefined {
  if (command?.feedbackEndpoint) {
    return command.feedbackEndpoint;
  }
  const commands = command?.commandExecutorCommand?.commands;
  return Array.isArray(commands)
    ? commands.find((entry: Raw) => entry?.feedbackEndpoint)?.feedbackEndpoint
    : undefined;
}

/** The feedback behind the confirm button of a popup, with its question. */
function findConfirmedFeedback(command: Raw | undefined) {
  const panel =
    command?.openPopupAction?.popup?.overlaySectionRenderer?.overlay
      ?.overlayTwoPanelRenderer?.actionPanel?.overlayPanelRenderer;
  const items = panel?.content?.overlayPanelItemListRenderer?.items;
  if (!Array.isArray(items)) {
    return undefined;
  }
  for (const item of items) {
    const endpoint = findFeedbackEndpoint(
      item?.compactLinkRenderer?.serviceEndpoint,
    );
    if (endpoint) {
      return {
        endpoint,
        confirmation: {
          message: getText(panel.header?.overlayPanelHeaderRenderer?.subtitle),
        },
      };
    }
  }
  return undefined;
}

function getSuccessMessage(endpoint: Raw): string | undefined {
  if (!Array.isArray(endpoint.actions)) {
    return undefined;
  }
  for (const action of endpoint.actions) {
    const message = getText(
      action?.openPopupAction?.popup?.overlayMessageRenderer?.title,
    );
    if (message) {
      return message;
    }
  }
  return undefined;
}

function parseEntry(
  text: string | undefined,
  command: Raw | undefined,
): FeedbackEntry | undefined {
  const direct = findFeedbackEndpoint(command);
  const found = direct ? {endpoint: direct} : findConfirmedFeedback(command);
  // Feedback that keeps the item, such as "Show fewer Shorts", changes the
  // whole feed instead of this entry and is left out.
  if (
    !text ||
    !found?.endpoint.feedbackToken ||
    !found.endpoint.uiActions?.hideEnclosingContainer
  ) {
    return undefined;
  }
  return {
    text,
    ...found,
    successMessage: getSuccessMessage(found.endpoint),
  };
}

function isEntry(entry: FeedbackEntry | undefined): entry is FeedbackEntry {
  return entry !== undefined;
}

/** Feedback entries of the menu that came with the element. */
export function getInlineFeedbackEntries(
  element: ElementData,
): FeedbackEntry[] {
  const items = getLongPressPayload(element)?.menu?.menuRenderer?.items;
  if (!Array.isArray(items)) {
    return [];
  }
  return items
    .map((item: Raw) => {
      const renderer = item?.menuServiceItemRenderer;
      return parseEntry(
        getText(renderer?.text),
        renderer?.serviceEndpoint ?? renderer?.command,
      );
    })
    .filter(isEntry);
}

/** Feedback entries of a menu loaded through `/get_panel`. */
export function getPanelFeedbackEntries(response: unknown): FeedbackEntry[] {
  const items = (response as Raw | undefined)?.content
    ?.engagementPanelSectionListRenderer?.content?.listViewModel?.listItems;
  if (!Array.isArray(items)) {
    return [];
  }
  return items
    .map((item: Raw) => {
      const model = item?.listItemViewModel;
      return parseEntry(
        getText(model?.title),
        model?.rendererContext?.commandContext?.onTap?.innertubeCommand,
      );
    })
    .filter(isEntry);
}

/** Whether YouTube accepted the feedback; it answers 200 either way. */
export function isFeedbackProcessed(response: unknown): boolean {
  const responses = (response as Raw | undefined)?.feedbackResponses;
  return (
    Array.isArray(responses) &&
    responses.length > 0 &&
    responses.every((entry: Raw) => entry?.isProcessed === true)
  );
}

interface ShelfLike {
  parsedData: ElementData[];
}

/**
 * Takes a dismissed element out of a feed of entries and shelves. Compared by
 * node rather than by ID, so the same video stays in lists it was not
 * dismissed from; a shelf that runs empty goes with it.
 */
export function removeDismissedElement<T extends ElementData | ShelfLike>(
  items: T[],
  node: ElementData["originalNode"],
): T[] {
  let changed = false;
  const result: T[] = [];
  for (const item of items) {
    if (!("parsedData" in item)) {
      if (item.originalNode === node) {
        changed = true;
      } else {
        result.push(item);
      }
      continue;
    }
    const parsedData = item.parsedData.filter(
      element => element.originalNode !== node,
    );
    if (parsedData.length === item.parsedData.length) {
      result.push(item);
      continue;
    }
    changed = true;
    if (parsedData.length > 0) {
      result.push({...item, parsedData});
    }
  }
  return changed ? result : items;
}
