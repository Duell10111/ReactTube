import type {YTComment} from "@/extraction/Types";

/** Replies of one thread as far as they have been requested. */
export interface CommentRepliesState {
  expanded: boolean;
  items: YTComment[];
  loading: boolean;
  error: boolean;
  hasMore: boolean;
}

export type CommentRow =
  | {
      kind: "comment";
      key: string;
      comment: YTComment;
      /** The top-level comment a reply belongs to; unset for a thread. */
      threadId?: string;
      /** Only for threads: whether their replies are shown. */
      expanded: boolean;
    }
  | {
      kind: "repliesStatus";
      key: string;
      threadId: string;
      status: "loading" | "error" | "more";
    };

/**
 * One flat list out of threads and their opened replies. A flat list keeps
 * the comment panel a single virtualized list on touch surfaces and a single
 * focus column on TV, instead of nesting a list per thread.
 */
export function buildCommentRows(
  comments: readonly YTComment[],
  replies: Readonly<Record<string, CommentRepliesState | undefined>>,
): CommentRow[] {
  const rows: CommentRow[] = [];
  const seen = new Set<string>();

  comments.forEach((comment, index) => {
    const key = uniqueKey(comment.id || `comment-${index}`, seen);
    const thread = replies[comment.id];
    const expanded = Boolean(thread?.expanded);

    rows.push({kind: "comment", key, comment, expanded});

    if (!thread || !expanded) {
      return;
    }

    thread.items.forEach((reply, replyIndex) => {
      rows.push({
        kind: "comment",
        key: uniqueKey(`${key}/${reply.id || `reply-${replyIndex}`}`, seen),
        comment: reply,
        threadId: comment.id,
        expanded: false,
      });
    });

    const status = thread.loading
      ? "loading"
      : thread.error
        ? "error"
        : thread.hasMore
          ? "more"
          : undefined;

    if (status) {
      rows.push({
        kind: "repliesStatus",
        key: uniqueKey(`${key}/status`, seen),
        threadId: comment.id,
        status,
      });
    }
  });

  return rows;
}

/** React drops rows that share a key, so a repeated id gets a suffix. */
function uniqueKey(key: string, seen: Set<string>) {
  let candidate = key;
  let suffix = 1;

  while (seen.has(candidate)) {
    candidate = `${key}#${suffix++}`;
  }

  seen.add(candidate);
  return candidate;
}
