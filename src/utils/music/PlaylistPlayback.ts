export type RepeatOption = "RepeatOne" | "RepeatAll";

interface PlaylistEntry {
  id: string;
}

export function shouldRepeatCurrent(repeat: RepeatOption | undefined): boolean {
  return repeat === "RepeatOne";
}

export function getNextPlaylistItem<T extends PlaylistEntry>(
  items: readonly T[],
  currentId: string | undefined,
  repeat: RepeatOption | undefined,
): T | undefined {
  const currentIndex = items.findIndex(item => item.id === currentId);
  if (currentIndex < 0) {
    return undefined;
  }

  return (
    items[currentIndex + 1] ?? (repeat === "RepeatAll" ? items[0] : undefined)
  );
}

export function getPreviousPlaylistItem<T extends PlaylistEntry>(
  items: readonly T[],
  currentId: string | undefined,
): T | undefined {
  const currentIndex = items.findIndex(item => item.id === currentId);
  return currentIndex > 0 ? items[currentIndex - 1] : undefined;
}

function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

/** The part already played stays in place; only the upcoming tracks are shuffled. */
export function shufflePlaylistAfterCurrent<T extends PlaylistEntry>(
  items: readonly T[],
  currentId: string | undefined,
  shuffleItems: (tail: readonly T[]) => T[] = shuffled,
): T[] {
  const currentIndex = items.findIndex(item => item.id === currentId);
  const splitIndex = currentIndex >= 0 ? currentIndex + 1 : 0;

  return [
    ...items.slice(0, splitIndex),
    ...shuffleItems(items.slice(splitIndex)),
  ];
}

/**
 * Moves the entry at `fromIndex` to `toIndex`. Indices outside the queue leave
 * it unchanged, so a drop that raced a queue update cannot lose an entry.
 */
export function moveQueueItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return [...items];
  }
  const result = [...items];
  const [moved] = result.splice(fromIndex, 1);
  result.splice(toIndex, 0, moved);
  return result;
}

/** Removes an entry; the playing track stays, as the queue is anchored to it. */
export function removeQueueItem<T extends PlaylistEntry>(
  items: readonly T[],
  id: string,
  currentId: string | undefined,
): T[] {
  if (id === currentId) {
    return [...items];
  }
  return items.filter(item => item.id !== id);
}

/**
 * Puts an entry right after the playing track. An entry already in the queue
 * moves there instead of appearing twice; without a known playing track it
 * goes to the front.
 */
export function insertAfterCurrent<T extends PlaylistEntry>(
  items: readonly T[],
  item: T,
  currentId: string | undefined,
): T[] {
  if (item.id === currentId) {
    return [...items];
  }
  const remaining = items.filter(entry => entry.id !== item.id);
  const currentIndex = remaining.findIndex(entry => entry.id === currentId);
  return remaining.toSpliced(currentIndex + 1, 0, item);
}

/**
 * The index a dragged row of a fixed-height list lands on, from the content
 * offset of its center.
 */
export function getQueueDropIndex(
  centerOffset: number,
  itemHeight: number,
  itemCount: number,
): number {
  "worklet";
  if (itemCount <= 0 || itemHeight <= 0) {
    return 0;
  }
  const index = Math.floor(centerOffset / itemHeight);
  return Math.min(Math.max(index, 0), itemCount - 1);
}

/**
 * Top of a dragged row within the visible list, kept inside it. It starts at
 * the row's place when the drag began and follows the finger from there.
 */
export function getDragOverlayTop(
  fromIndex: number,
  scrollAtStart: number,
  translationY: number,
  viewportHeight: number,
  itemHeight: number,
): number {
  "worklet";
  const top = fromIndex * itemHeight - scrollAtStart + translationY;
  return Math.min(Math.max(top, 0), Math.max(viewportHeight - itemHeight, 0));
}
