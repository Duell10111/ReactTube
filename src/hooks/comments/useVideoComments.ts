import {useCallback, useEffect, useRef, useState} from "react";

import {mergeCommentPages} from "./commentPages";
import {
  type CommentRatingAction,
  type CommentRatingRequest,
  nextCommentRating,
} from "./commentRating";
import {
  isCommentsDisabledError,
  requestCommentsWithFallback,
} from "./commentRequest";

import {useYoutubeContext, useYoutubeTVContext} from "@/context/YoutubeContext";
import {
  parseCommentThreads,
  parseComments,
} from "@/extraction/CommentExtraction";
import {getThumbnail} from "@/extraction/Misc";
import {YTComment} from "@/extraction/Types";
import type {CommentRepliesState} from "@/ui/patterns/commentRows";
import Logger from "@/utils/Logger";
import {YT, YTNodes} from "@/utils/Youtube";

const LOGGER = Logger.extend("COMMENTS");

export type CommentSort = "top" | "newest";

const sortParams = {
  top: "TOP_COMMENTS",
  newest: "NEWEST_FIRST",
} as const satisfies Record<CommentSort, string>;

/** Replies of a thread, page by page; a thread and its continuations both fit. */
interface ReplyPage {
  replies?: readonly YTNodes.CommentThread[];
  has_continuation: boolean;
  getContinuation: () => Promise<ReplyPage>;
}

export interface VideoComments {
  comments: YTComment[];
  loading: boolean;
  loadingMore: boolean;
  error?: unknown;
  /** The video has its comments turned off. */
  disabled: boolean;
  /** Total as YouTube reports it, which is not the number of loaded entries. */
  count?: string;
  sort: CommentSort;
  /** Whether YouTube offers the sort menu for these comments. */
  canSort: boolean;
  setSort: (sort: CommentSort) => void;
  retry: () => void;
  fetchMore: () => void;
  /** Replies per thread id, as far as they were opened. */
  replies: Record<string, CommentRepliesState>;
  toggleReplies: (threadId: string) => void;
  /** Loads the next page of replies, or retries the failed one. */
  fetchMoreReplies: (threadId: string) => void;
  /** Likes or dislikes; resolves once YouTube has accepted the rating. */
  rate: (commentId: string, action: CommentRatingAction) => Promise<void>;
  /** The session is signed in and YouTube offers a comment box. */
  canComment: boolean;
  /** The app has a signed-in account, whether or not YouTube accepts it here. */
  signedIn: boolean;
  postComment: (text: string) => Promise<void>;
  /** Replies within the thread of `commentId`, which may itself be a reply. */
  postReply: (commentId: string, text: string) => Promise<void>;
}

const emptyReplies: CommentRepliesState = {
  expanded: false,
  items: [],
  loading: false,
  error: false,
  hasMore: false,
};

/** Replaces the comment with `id`, wherever it is in the list. */
function patchComment(
  list: YTComment[],
  id: string,
  patch: Partial<YTComment>,
): YTComment[] {
  const index = list.findIndex(comment => comment.id === id);

  if (index === -1) {
    return list;
  }

  const next = [...list];
  next[index] = {...next[index], ...patch};
  return next;
}

/**
 * The comment box of a page. Read with `is`, not `as`: `as` throws on any
 * other renderer, and a page must not fail to load over its comment box.
 */
function commentBox(page?: YT.Comments) {
  const renderer = page?.header?.create_renderer;

  return renderer?.is(YTNodes.CommentSimplebox) ? renderer : undefined;
}

async function sendRating(
  view: YTNodes.CommentView,
  request: CommentRatingRequest,
) {
  // youtubei.js refuses a like on a comment it believes is liked already,
  // and never updates that belief itself, so the flags follow each request.
  switch (request) {
    case "like":
      view.is_liked = false;
      await view.like();
      view.is_liked = true;
      break;
    case "unlike":
      await view.unlike();
      view.is_liked = false;
      break;
    case "dislike":
      view.is_disliked = false;
      await view.dislike();
      view.is_disliked = true;
      break;
    case "undislike":
      await view.undislike();
      view.is_disliked = false;
      break;
  }
}

/**
 * Comments of one video, loaded lazily. Nothing is requested until a surface
 * asks for it, because the description and queue panels open without comments
 * and the request costs a round trip.
 */
export default function useVideoComments(
  videoId: string,
  enabled: boolean,
): VideoComments {
  const classicYoutube = useYoutubeContext();
  const tvYoutube = useYoutubeTVContext();
  const primaryYoutube = tvYoutube?.session.logged_in
    ? tvYoutube
    : (classicYoutube ?? tvYoutube);
  const fallbackYoutube =
    primaryYoutube === classicYoutube ? tvYoutube : classicYoutube;
  /** The first page; sorting and posting go through it. */
  const firstPageRef = useRef<YT.Comments>(undefined);
  const commentsRef = useRef<YT.Comments>(undefined);
  /** Comment nodes by comment id, for rating and replying. */
  const viewsRef = useRef(new Map<string, YTNodes.CommentView>());
  const threadsRef = useRef(new Map<string, YTNodes.CommentThread>());
  /** Where the next page of replies of a thread comes from. */
  const replyPagesRef = useRef(new Map<string, ReplyPage>());
  /** Thread id of every loaded reply, so a reply can be answered in place. */
  const replyThreadRef = useRef(new Map<string, string>());
  /**
   * Guards the continuation request. `loadingMore` alone cannot: a scroll
   * fires several times before React has re-rendered with the new state, so
   * two calls pass the check and the same page is appended twice.
   */
  const loadingMoreRef = useRef(false);
  const loadingRepliesRef = useRef(new Set<string>());
  const [comments, setComments] = useState<YTComment[]>([]);
  const [replies, setReplies] = useState<Record<string, CommentRepliesState>>(
    {},
  );
  const [count, setCount] = useState<string>();
  const [sort, setSortState] = useState<CommentSort>("top");
  const [canSort, setCanSort] = useState(false);
  const [canComment, setCanComment] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>();
  const [disabled, setDisabled] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const rememberThreads = useCallback(
    (threads: readonly YTNodes.CommentThread[], threadId?: string) => {
      const parsed = parseCommentThreads(threads);

      for (const {comment, thread} of parsed) {
        if (thread.comment) {
          viewsRef.current.set(comment.id, thread.comment);
        }
        if (threadId) {
          replyThreadRef.current.set(comment.id, threadId);
        } else {
          threadsRef.current.set(comment.id, thread);
        }
      }

      return parsed.map(entry => entry.comment);
    },
    [],
  );

  /** Shows a page as the start of the list, dropping everything before it. */
  const showFirstPage = useCallback(
    (page: YT.Comments) => {
      viewsRef.current.clear();
      threadsRef.current.clear();
      replyPagesRef.current.clear();
      replyThreadRef.current.clear();
      loadingRepliesRef.current.clear();
      loadingMoreRef.current = false;

      const parsed = rememberThreads(page.contents);

      firstPageRef.current = page;
      commentsRef.current = page;
      setComments(mergeCommentPages([], parsed));
      setReplies({});
      setCount(page.header?.comments_count?.text);
      setCanSort(Boolean(page.header?.sort_menu?.sub_menu_items?.length));

      const simplebox = commentBox(page);

      setCanComment(
        Boolean(primaryYoutube?.session.logged_in && simplebox?.submit_button),
      );

      return parsed;
    },
    [primaryYoutube, rememberThreads],
  );

  useEffect(() => {
    if (!enabled || !primaryYoutube) {
      return;
    }

    let active = true;
    loadingMoreRef.current = false;
    setLoading(true);
    setDisabled(false);
    setError(undefined);
    setSortState("top");

    requestCommentsWithFallback(videoId, [primaryYoutube, fallbackYoutube], {
      // A page counts as an answer only if comments can be read out of it, so
      // a session that returns comment nodes without their entity batch does
      // not stop the fallback from trying the other session.
      isUsable: page => parseComments(page).length > 0,
    })
      .then(result => {
        if (!active) {
          return;
        }

        const parsed = showFirstPage(result);
        setLoading(false);

        if (parsed.length === 0 && result.contents.length > 0) {
          // The page had entries, none of them readable. That is a failure,
          // not a video without comments, and saying so beats a blank panel.
          LOGGER.warn(
            `Comment page carried ${result.contents.length} unreadable entries`,
          );
          setError(new Error("Comments could not be read"));
          return;
        }

        setError(undefined);
      })
      .catch(reason => {
        if (!active) {
          return;
        }

        setLoading(false);

        if (isCommentsDisabledError(reason)) {
          setDisabled(true);
          return;
        }

        LOGGER.warn("Could not load comments: ", reason);
        setError(reason);
      });

    return () => {
      active = false;
    };
  }, [
    attempt,
    enabled,
    fallbackYoutube,
    primaryYoutube,
    showFirstPage,
    videoId,
  ]);

  const setSort = useCallback(
    (next: CommentSort) => {
      const page = firstPageRef.current;

      if (!page || next === sort) {
        return;
      }

      setSortState(next);
      setLoading(true);
      setError(undefined);
      page
        .applySort(sortParams[next])
        .then(sorted => {
          showFirstPage(sorted);
        })
        .catch(reason => {
          LOGGER.warn("Could not sort comments: ", reason);
          setError(reason);
        })
        .finally(() => setLoading(false));
    },
    [showFirstPage, sort],
  );

  const fetchMore = useCallback(() => {
    const current = commentsRef.current;

    if (!current?.has_continuation || loadingMoreRef.current) {
      return;
    }

    loadingMoreRef.current = true;
    setLoadingMore(true);
    current
      .getContinuation()
      .then(next => {
        commentsRef.current = next;
        const parsed = rememberThreads(next.contents);
        setComments(previous => mergeCommentPages(previous, parsed));
      })
      .catch(reason => {
        LOGGER.warn("Could not load more comments: ", reason);
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [rememberThreads]);

  const updateReplies = useCallback(
    (
      threadId: string,
      update: (current: CommentRepliesState) => CommentRepliesState,
    ) => {
      setReplies(previous => ({
        ...previous,
        [threadId]: update(previous[threadId] ?? emptyReplies),
      }));
    },
    [],
  );

  const loadReplies = useCallback(
    (threadId: string) => {
      if (loadingRepliesRef.current.has(threadId)) {
        return;
      }

      const pager = replyPagesRef.current.get(threadId);
      const thread = threadsRef.current.get(threadId);
      const request: Promise<ReplyPage> | undefined = pager
        ? pager.has_continuation
          ? pager.getContinuation()
          : undefined
        : thread?.getReplies();

      if (!request) {
        return;
      }

      loadingRepliesRef.current.add(threadId);
      updateReplies(threadId, current => ({
        ...current,
        loading: true,
        error: false,
      }));
      request
        .then(page => {
          replyPagesRef.current.set(threadId, page);
          const parsed = rememberThreads(page.replies ?? [], threadId);
          updateReplies(threadId, current => ({
            ...current,
            // Replies posted here stay at the end, where they were added.
            items: mergeCommentPages(
              current.items.filter(reply => !reply.local),
              [...parsed, ...current.items.filter(reply => reply.local)],
            ),
            loading: false,
            hasMore: page.has_continuation,
          }));
        })
        .catch(reason => {
          LOGGER.warn("Could not load replies: ", reason);
          updateReplies(threadId, current => ({
            ...current,
            loading: false,
            error: true,
          }));
        })
        .finally(() => loadingRepliesRef.current.delete(threadId));
    },
    [rememberThreads, updateReplies],
  );

  const toggleReplies = useCallback(
    (threadId: string) => {
      const expand = !replies[threadId]?.expanded;

      updateReplies(threadId, current => ({...current, expanded: expand}));

      if (expand && !replyPagesRef.current.has(threadId)) {
        loadReplies(threadId);
      }
    },
    [loadReplies, replies, updateReplies],
  );

  const fetchMoreReplies = useCallback(
    (threadId: string) => loadReplies(threadId),
    [loadReplies],
  );

  const patchEverywhere = useCallback(
    (id: string, patch: Partial<YTComment>) => {
      const threadId = replyThreadRef.current.get(id);

      if (threadId) {
        updateReplies(threadId, current => ({
          ...current,
          items: patchComment(current.items, id, patch),
        }));
      } else {
        setComments(previous => patchComment(previous, id, patch));
      }
    },
    [updateReplies],
  );

  const findComment = useCallback(
    (id: string): YTComment | undefined => {
      const threadId = replyThreadRef.current.get(id);
      const list = threadId ? replies[threadId]?.items : comments;

      return list?.find(comment => comment.id === id);
    },
    [comments, replies],
  );

  const rate = useCallback(
    async (commentId: string, action: CommentRatingAction) => {
      const view = viewsRef.current.get(commentId);
      const comment = findComment(commentId);

      if (!view || !comment) {
        throw new Error("Comment cannot be rated");
      }

      const previous = {liked: comment.liked, disliked: comment.disliked};
      const change = nextCommentRating(comment, action);

      // Optimistic: the button is the only feedback the request has.
      patchEverywhere(commentId, {
        liked: change.liked,
        disliked: change.disliked,
      });

      try {
        for (const request of change.requests) {
          await sendRating(view, request);
        }
      } catch (reason) {
        LOGGER.warn("Comment rating failed: ", reason);
        patchEverywhere(commentId, previous);
        view.is_liked = Boolean(previous.liked);
        view.is_disliked = Boolean(previous.disliked);
        throw reason;
      }
    },
    [findComment, patchEverywhere],
  );

  const ownAuthor = useCallback((): YTComment["author"] => {
    const simplebox = commentBox(firstPageRef.current);
    const thumbnail = simplebox?.author_thumbnail?.[0];

    return thumbnail
      ? {id: "", name: "", thumbnail: getThumbnail(thumbnail)}
      : undefined;
  }, []);

  const postComment = useCallback(
    async (text: string) => {
      const page = firstPageRef.current;
      const trimmed = text.trim();

      if (!page || !trimmed) {
        throw new Error("Comment cannot be posted");
      }

      await page.createComment(trimmed);

      // The response does not carry the comment in a shape the parser reads,
      // so the comment is shown from what was sent, as YouTube itself does
      // until the next load.
      setComments(previous => [
        {
          id: `local-${Date.now()}`,
          text: trimmed,
          author: ownAuthor(),
          pinned: false,
          channelOwner: false,
          local: true,
        },
        ...previous,
      ]);
    },
    [ownAuthor],
  );

  const postReply = useCallback(
    async (commentId: string, text: string) => {
      const view = viewsRef.current.get(commentId);
      const threadId = replyThreadRef.current.get(commentId) ?? commentId;
      const trimmed = text.trim();

      if (!view || !trimmed) {
        throw new Error("Reply cannot be posted");
      }

      await view.reply(trimmed);

      updateReplies(threadId, current => ({
        ...current,
        expanded: true,
        items: [
          ...current.items,
          {
            id: `local-${Date.now()}`,
            text: trimmed,
            author: ownAuthor(),
            pinned: false,
            channelOwner: false,
            local: true,
          },
        ],
      }));
      setComments(previous =>
        patchComment(previous, threadId, {hasReplies: true}),
      );

      // Loads what YouTube already had, so the new reply is not the only one
      // shown below a thread that has more.
      if (!replyPagesRef.current.has(threadId)) {
        loadReplies(threadId);
      }
    },
    [loadReplies, ownAuthor, updateReplies],
  );

  const retry = useCallback(() => setAttempt(previous => previous + 1), []);
  const waitingForFirstPage =
    enabled &&
    !error &&
    !disabled &&
    comments.length === 0 &&
    !commentsRef.current;

  return {
    comments,
    loading: loading || waitingForFirstPage,
    loadingMore,
    error,
    disabled,
    count,
    sort,
    canSort,
    setSort,
    retry,
    fetchMore,
    replies,
    toggleReplies,
    fetchMoreReplies,
    rate,
    canComment,
    signedIn: Boolean(tvYoutube?.session.logged_in),
    postComment,
    postReply,
  };
}
