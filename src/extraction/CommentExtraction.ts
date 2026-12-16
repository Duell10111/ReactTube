import {getThumbnail} from "./Misc";
import {YTComment} from "./Types";

import {YT, YTNodes} from "@/utils/Youtube";

type CommentThread = YT.Comments["contents"][number];

/** Like count YouTube reports for "nobody", which reads better as no count. */
function presentCount(count?: string) {
  return count && count !== "0" ? count : undefined;
}

/** Flattens one comment node into the shape the UI renders. */
export function parseCommentView(
  comment: YTNodes.CommentView,
  hasReplies = false,
): YTComment {
  const thumbnail = comment.author?.thumbnails?.[0];

  return {
    id: comment.comment_id,
    text: comment.content?.text ?? "",
    author: comment.author
      ? {
          id: comment.author.id,
          name: comment.author.name,
          thumbnail: thumbnail ? getThumbnail(thumbnail) : undefined,
        }
      : undefined,
    publishedTime: comment.published_time,
    likeCount: presentCount(comment.like_count),
    likeCountLiked: presentCount(comment.like_count_liked),
    replyCount: presentCount(comment.reply_count),
    pinned: comment.is_pinned,
    channelOwner: comment.author_is_channel_owner ?? false,
    verified: Boolean(
      comment.author?.is_verified || comment.author?.is_verified_artist,
    ),
    memberBadgeUrl: comment.member_badge?.url,
    liked: comment.is_liked ?? false,
    disliked: comment.is_disliked ?? false,
    hearted: comment.is_hearted ?? false,
    heartThumbnailUrl: comment.creator_thumbnail_url,
    // Signed out, YouTube sends a "sign in first" command instead of these.
    canRate: Boolean(comment.like_command),
    canReply: Boolean(comment.reply_command),
    hasReplies,
  };
}

/**
 * Turns one comment thread into the flat shape the UI renders. Replies stay
 * out: they load on demand through the thread itself.
 */
export function parseCommentThread(
  thread: CommentThread,
): YTComment | undefined {
  const comment = thread.comment;

  if (!comment) {
    return undefined;
  }

  return parseCommentView(comment, thread.has_replies);
}

/**
 * Whether anything of the comment survived parsing.
 *
 * YouTube does not put text and author into the comment node any more: both
 * arrive in `frameworkUpdates.entityBatchUpdate`, and youtubei.js merges them
 * afterwards. A response that carries the nodes without that batch parses
 * into comments that hold an id and nothing else. Rendered, that is a panel
 * of empty boxes — which is how the bug showed itself: the comments
 * "loaded", and the panel stayed black.
 */
export function isReadableComment(comment: YTComment): boolean {
  return comment.text.trim().length > 0 || Boolean(comment.author?.name);
}

/** Parses threads and keeps the comment node of each one for its actions. */
export function parseCommentThreads(
  threads: readonly CommentThread[],
): {comment: YTComment; thread: CommentThread}[] {
  return threads.flatMap(thread => {
    const comment = parseCommentThread(thread);

    return comment && isReadableComment(comment) ? [{comment, thread}] : [];
  });
}

export function parseComments(comments: YT.Comments): YTComment[] {
  return parseCommentThreads(comments.contents).map(entry => entry.comment);
}
