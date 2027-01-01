import {type Dispatch, type SetStateAction, useEffect} from "react";

import type {HorizontalData} from "@/extraction/ShelfExtraction";
import type {ElementData} from "@/extraction/Types";
import {removeDismissedElement} from "@/extraction/feedbackMenu";
import {onElementDismissed} from "@/utils/dismissedElements";

/** Takes entries out of a feed once the user dismissed them in the menu. */
export default function useDismissedElements<
  T extends ElementData | HorizontalData,
>(setItems: Dispatch<SetStateAction<T[]>>) {
  useEffect(
    () =>
      onElementDismissed(node =>
        setItems(items => removeDismissedElement(items, node)),
      ),
    [setItems],
  );
}
