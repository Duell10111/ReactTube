import type {Translate} from "./mediaCardModel.ts";
import {displayedLikeCount} from "../../hooks/comments/commentRating.ts";

import type {YTComment} from "@/extraction/Types";

export interface CommentViewModel {
  id: string;
  authorName?: string;
  authorChannelId?: string;
  avatarUrl?: string;
  text: string;
  /** Long text starts collapsed behind a "Read more". */
  collapsible: boolean;
  /** Publish time and, for a comment written here, that it is the viewer's. */
  metadataLine: string;
  /** Formatted like count next to the like button; unset for none. */
  likeCount?: string;
  liked: boolean;
  disliked: boolean;
  /** "12 replies", already translated; unset when there are none. */
  replyLabel?: string;
  pinned: boolean;
  channelOwner: boolean;
  verified: boolean;
  memberBadgeUrl?: string;
  hearted: boolean;
  heartThumbnailUrl?: string;
  canRate: boolean;
  canReply: boolean;
  accessibilityLabel: string;
}

const separator = " · ";

/** Lines and characters after which a comment starts collapsed. */
export const commentCollapsedLines = 5;
const collapsibleCharacters = 280;

export interface CommentModelOptions {
  translate: Translate;
}

/**
 * Whether a comment is long enough to start collapsed. Measuring the rendered
 * text would be exact, but a list row that changes its height after layout
 * makes the list jump; counting is close enough and stable.
 */
export function isCollapsibleComment(text: string): boolean {
  return (
    text.length > collapsibleCharacters ||
    text.split("\n").length > commentCollapsedLines
  );
}

/**
 * Comment as a panel renders it. YouTube already returns the counts formatted
 * ("1.2K"), so they are placed into a translated sentence instead of being
 * parsed and formatted again.
 */
export function createCommentViewModel(
  comment: YTComment,
  {translate}: CommentModelOptions,
): CommentViewModel {
  const likeCount = displayedLikeCount(comment);
  const replyLabel =
    comment.replyCount && comment.hasReplies !== false
      ? translate(
          comment.replyCount === "1"
            ? "video.comments.replies.one"
            : "video.comments.replies",
          {count: comment.replyCount},
        )
      : undefined;
  const metadataLine = [
    comment.local ? translate("video.comments.yours") : comment.publishedTime,
  ]
    .filter((part): part is string => Boolean(part))
    .join(separator);

  return {
    id: comment.id,
    authorName: comment.author?.name,
    authorChannelId: comment.author?.id,
    avatarUrl: comment.author?.thumbnail?.url,
    text: comment.text,
    collapsible: isCollapsibleComment(comment.text),
    metadataLine,
    likeCount,
    liked: Boolean(comment.liked),
    disliked: Boolean(comment.disliked),
    replyLabel,
    pinned: comment.pinned,
    channelOwner: comment.channelOwner,
    verified: Boolean(comment.verified),
    memberBadgeUrl: comment.memberBadgeUrl,
    hearted: Boolean(comment.hearted),
    heartThumbnailUrl: comment.heartThumbnailUrl,
    canRate: Boolean(comment.canRate),
    canReply: Boolean(comment.canReply),
    accessibilityLabel: [
      comment.pinned ? translate("video.comments.pinned") : undefined,
      comment.author?.name,
      comment.text,
      metadataLine,
      likeCount
        ? translate(
            likeCount === "1"
              ? "video.comments.likes.one"
              : "video.comments.likes",
            {count: likeCount},
          )
        : undefined,
      replyLabel,
      comment.hearted ? translate("video.comments.hearted") : undefined,
    ]
      .filter(Boolean)
      .join(separator),
  };
}
