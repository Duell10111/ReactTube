export type CommentRatingAction = "like" | "dislike";

/** The request that turns a press into YouTube's rating commands. */
export type CommentRatingRequest = "like" | "unlike" | "dislike" | "undislike";

export interface RatedComment {
  liked?: boolean;
  disliked?: boolean;
}

export interface CommentRatingChange {
  liked: boolean;
  disliked: boolean;
  /**
   * Requests in the order they have to be sent. Switching sides withdraws the
   * old rating first, so the result does not depend on whether YouTube
   * replaces a rating on its own.
   */
  requests: CommentRatingRequest[];
}

/**
 * What a press on the like or dislike button of a comment does: it toggles
 * that rating and replaces the opposite one, as the YouTube app does.
 */
export function nextCommentRating(
  current: RatedComment,
  action: CommentRatingAction,
): CommentRatingChange {
  const liked = Boolean(current.liked);
  const disliked = Boolean(current.disliked);

  if (action === "like") {
    return liked
      ? {liked: false, disliked, requests: ["unlike"]}
      : {
          liked: true,
          disliked: false,
          requests: disliked ? ["undislike", "like"] : ["like"],
        };
  }

  return disliked
    ? {liked, disliked: false, requests: ["undislike"]}
    : {
        liked: false,
        disliked: true,
        requests: liked ? ["unlike", "dislike"] : ["dislike"],
      };
}

/**
 * The like count to show. YouTube sends one count for each state of the
 * viewer's like, both already formatted, because it shortens large numbers
 * ("1.2K") and adding one to those is not possible here.
 */
export function displayedLikeCount(comment: {
  liked?: boolean;
  likeCount?: string;
  likeCountLiked?: string;
}): string | undefined {
  if (comment.liked) {
    return comment.likeCountLiked ?? comment.likeCount ?? "1";
  }

  return comment.likeCount;
}
