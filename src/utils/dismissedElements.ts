import type {ElementData} from "@/extraction/Types";

type DismissedNode = ElementData["originalNode"];
type Listener = (node: DismissedNode) => void;

const listeners = new Set<Listener>();

/**
 * Tells the feeds that an element was dismissed. The menu that sends the
 * feedback is not part of the feed: on TV it is a route of its own, on touch
 * devices a sheet above the navigator.
 */
export function notifyElementDismissed(element: ElementData) {
  listeners.forEach(listener => listener(element.originalNode));
}

/** Returns the function that ends the subscription. */
export function onElementDismissed(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
