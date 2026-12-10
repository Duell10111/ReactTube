import {MaterialIcons} from "@expo/vector-icons";
import {BottomSheetFlatList} from "@gorhom/bottom-sheet";
import {Image} from "expo-image";
import React, {useCallback, useMemo, useState} from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TVFocusGuideView,
  View,
  type ListRenderItem,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {type LinkHandlers, LinkedText} from "./LinkedText";
import {MessageComposer} from "./MessageComposer";
import {
  commentCollapsedLines,
  createCommentViewModel,
  type CommentViewModel,
} from "./commentModel";
import {buildCommentRows, type CommentRow} from "./commentRows";

import type {YTComment} from "@/extraction/Types";
import type {CommentRatingAction} from "@/hooks/comments/commentRating";
import type {
  CommentSort,
  VideoComments,
} from "@/hooks/comments/useVideoComments";
import {useTranslation} from "@/localization";
import {AppText, Chip, EmptyState, ErrorState, Skeleton} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

const avatarSize = 36;
const replyAvatarSize = 24;
const skeletonCount = 4;
const sorts: CommentSort[] = ["top", "newest"];

interface CommentListProps {
  comments: VideoComments;
  /** Inside a bottom sheet the list has to be the sheet's own scrollable. */
  inSheet?: boolean;
  /** Tappable links and timestamps in comment text; touch surfaces only. */
  links?: LinkHandlers & {durationSeconds?: number};
  /** Opens a commenter's channel from the avatar or name. */
  onOpenChannel?: (channelId: string) => void;
}

interface ReplyTarget {
  commentId: string;
  name?: string;
}

/**
 * Comments with their own loading, empty, and error states, a sort menu, and
 * replies that open in place. Shared by the phone sheet and the TV side panel
 * so both show the same entry and the same failure text; writing and rating
 * stay on touch surfaces, where a keyboard and precise taps exist.
 */
export function CommentList({
  comments,
  inSheet = false,
  links,
  onOpenChannel,
}: CommentListProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const [replyTarget, setReplyTarget] = useState<ReplyTarget>();
  const {
    comments: entries,
    replies,
    loading,
    loadingMore,
    error,
    retry,
    fetchMore,
    rate,
    toggleReplies,
    fetchMoreReplies,
    canComment,
    postComment,
    postReply,
  } = comments;
  const rows = useMemo(
    () => buildCommentRows(entries, replies),
    [entries, replies],
  );
  const touch = !Platform.isTV;

  const onRate = useCallback(
    (id: string, action: CommentRatingAction) => {
      rate(id, action).catch(reason =>
        showMessage({
          type: "warning",
          message: t("video.comments.rateError"),
          description: reason,
        }),
      );
    },
    [rate, t],
  );

  const onSubmit = useCallback(
    async (text: string) => {
      try {
        if (replyTarget) {
          await postReply(replyTarget.commentId, text);
          setReplyTarget(undefined);
        } else {
          await postComment(text);
        }
        showMessage({
          type: "success",
          message: t(
            replyTarget
              ? "video.comments.compose.replyPosted"
              : "video.comments.compose.posted",
          ),
        });
      } catch (reason) {
        showMessage({
          type: "warning",
          message: t("video.comments.compose.error"),
          description: reason,
        });
        throw reason;
      }
    },
    [postComment, postReply, replyTarget, t],
  );

  const renderRow = useCallback(
    (row: CommentRow) =>
      row.kind === "comment" ? (
        <CommentRowView
          comment={row.comment}
          expanded={row.expanded}
          isReply={Boolean(row.threadId)}
          links={links}
          onOpenChannel={onOpenChannel}
          onRate={touch ? onRate : undefined}
          onReply={
            touch && canComment
              ? (target: ReplyTarget) => setReplyTarget(target)
              : undefined
          }
          onToggleReplies={toggleReplies}
        />
      ) : (
        <RepliesStatusRow
          onPress={() => fetchMoreReplies(row.threadId)}
          status={row.status}
        />
      ),
    [
      canComment,
      fetchMoreReplies,
      links,
      onOpenChannel,
      onRate,
      toggleReplies,
      touch,
    ],
  );

  const renderItem = useCallback<ListRenderItem<CommentRow>>(
    ({item}) => renderRow(item),
    [renderRow],
  );

  const sortBar = comments.canSort ? (
    <SortBar onChange={comments.setSort} sort={comments.sort} />
  ) : null;

  const composer =
    touch && !loading && !error && !comments.disabled ? (
      canComment ? (
        <MessageComposer
          autoFocus={Boolean(replyTarget)}
          context={
            replyTarget
              ? replyTarget.name
                ? t("video.comments.replyingTo", {name: replyTarget.name})
                : t("video.comments.replyingToComment")
              : undefined
          }
          inSheet={inSheet}
          // Remounted per target so the field takes focus for a new reply.
          key={replyTarget?.commentId ?? "comment"}
          maxLength={10_000}
          onCancelContext={() => setReplyTarget(undefined)}
          onSubmit={onSubmit}
          placeholder={t(
            replyTarget
              ? "video.comments.compose.replyPlaceholder"
              : "video.comments.compose.placeholder",
          )}
          sendLabel={t("video.comments.compose.send")}
        />
      ) : (
        <View
          style={[
            styles.notice,
            {borderTopColor: theme.colors.divider, padding: theme.spacing.md},
          ]}
          testID={"comment-compose-unavailable"}>
          <AppText align={"center"} color={"textSecondary"} variant={"label"}>
            {t(
              comments.signedIn
                ? "video.comments.compose.unavailable"
                : "video.comments.compose.signedOut",
            )}
          </AppText>
        </View>
      )
    ) : null;

  let body: React.ReactNode;

  if (loading) {
    body = (
      <View
        accessibilityLabel={t("video.comments.loading")}
        accessibilityRole={"progressbar"}
        style={[
          styles.loading,
          {padding: theme.spacing.lg, gap: theme.spacing.lg},
        ]}>
        {Array.from({length: skeletonCount}).map((_, index) => (
          <View key={index} style={{gap: theme.spacing.sm}}>
            <Skeleton height={16} width={"40%"} />
            <Skeleton height={14} />
            <Skeleton height={14} width={"70%"} />
          </View>
        ))}
      </View>
    );
  } else if (error) {
    body = (
      <ErrorState
        message={t("video.comments.error.message")}
        onRetry={retry}
        title={t("video.comments.error.title")}
      />
    );
  } else if (comments.disabled) {
    body = (
      <View style={styles.empty} testID={"comment-list-disabled"}>
        <EmptyState
          message={t("video.comments.disabled.message")}
          title={t("video.comments.disabled.title")}
        />
      </View>
    );
  } else if (rows.length === 0) {
    body = (
      <View style={styles.empty} testID={"comment-list-empty"}>
        <EmptyState
          message={t("video.comments.empty.message")}
          title={t("video.comments.empty.title")}
        />
      </View>
    );
  } else if (Platform.isTV) {
    // A `FlatList` here rendered no cells at all inside the TV side panel —
    // the panel stayed empty while the same box showed the description fine.
    // Focus-driven scrolling mounts every row anyway, so the virtualized list
    // bought nothing and the plain scroll view is both the fix and less.
    body = (
      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing.lg,
          gap: theme.spacing.lg,
        }}
        onScroll={event => {
          const {contentOffset, contentSize, layoutMeasurement} =
            event.nativeEvent;
          const remaining =
            contentSize.height - contentOffset.y - layoutMeasurement.height;

          if (remaining < layoutMeasurement.height) {
            fetchMore();
          }
        }}
        scrollEventThrottle={64}
        style={styles.list}
        testID={"comment-list"}>
        {rows.map(row => (
          <React.Fragment key={row.key}>{renderRow(row)}</React.Fragment>
        ))}
        {loadingMore ? (
          <ActivityIndicator
            accessibilityLabel={t("video.comments.loading")}
            color={theme.colors.textSecondary}
            style={{padding: theme.spacing.lg}}
          />
        ) : null}
      </ScrollView>
    );
  } else {
    const List = inSheet ? BottomSheetFlatList : FlatList;

    body = (
      <List
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator
              accessibilityLabel={t("video.comments.loading")}
              color={theme.colors.textSecondary}
              style={{padding: theme.spacing.lg}}
            />
          ) : undefined
        }
        contentContainerStyle={{
          padding: theme.spacing.lg,
          gap: theme.spacing.lg,
          flexGrow: 1,
        }}
        data={rows}
        keyExtractor={(item: CommentRow) => item.key}
        keyboardShouldPersistTaps={"handled"}
        onEndReached={fetchMore}
        onEndReachedThreshold={0.6}
        renderItem={renderItem}
        style={styles.list}
        testID={"comment-list"}
      />
    );
  }

  return (
    <View style={styles.container}>
      {sortBar}
      {body}
      {composer ? (
        // The sheet reaches the bottom edge, so the field has to clear the
        // home indicator itself.
        <View style={{paddingBottom: insets.bottom}}>{composer}</View>
      ) : null}
    </View>
  );
}

interface SortBarProps {
  sort: CommentSort;
  onChange: (sort: CommentSort) => void;
}

function SortBar({sort, onChange}: SortBarProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const chips = sorts.map(entry => (
    <Chip
      key={entry}
      label={t(
        entry === "top"
          ? "video.comments.sort.top"
          : "video.comments.sort.newest",
      )}
      onPress={() => onChange(entry)}
      selected={sort === entry}
      testID={`comment-sort-${entry}`}
    />
  ));
  const style = [
    styles.sortBar,
    {
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.sm,
    },
  ];

  // On TV the row is a guide of its own, like the tab row above it, so a
  // move up from the first comment lands on a sort chip.
  return Platform.isTV ? (
    <TVFocusGuideView autoFocus style={style}>
      {chips}
    </TVFocusGuideView>
  ) : (
    <View
      accessibilityLabel={t("video.comments.sort.label")}
      accessibilityRole={"tablist"}
      style={style}>
      {chips}
    </View>
  );
}

interface CommentRowViewProps {
  comment: YTComment;
  expanded: boolean;
  isReply: boolean;
  links?: CommentListProps["links"];
  onOpenChannel?: (channelId: string) => void;
  onRate?: (id: string, action: CommentRatingAction) => void;
  onReply?: (target: ReplyTarget) => void;
  onToggleReplies: (threadId: string) => void;
}

function CommentRowView({
  comment,
  expanded,
  isReply,
  links,
  onOpenChannel,
  onRate,
  onReply,
  onToggleReplies,
}: CommentRowViewProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const [focused, setFocused] = useState(false);
  const [textExpanded, setTextExpanded] = useState(false);
  const model = useMemo(
    () => createCommentViewModel(comment, {translate: t}),
    [comment, t],
  );
  const size = isReply ? replyAvatarSize : avatarSize;
  const canToggleReplies = !isReply && Boolean(model.replyLabel);
  const openChannel =
    onOpenChannel && model.authorChannelId
      ? () => onOpenChannel(model.authorChannelId!)
      : undefined;
  const collapsed = model.collapsible && !textExpanded;
  const content = (
    <>
      <Pressable
        accessibilityLabel={
          openChannel && model.authorName
            ? t("video.comments.openChannel", {name: model.authorName})
            : undefined
        }
        accessibilityRole={openChannel ? "button" : undefined}
        disabled={!openChannel || Platform.isTV}
        focusable={false}
        onPress={openChannel}>
        <Image
          accessibilityIgnoresInvertColors
          contentFit={"cover"}
          source={model.avatarUrl ? {uri: model.avatarUrl} : undefined}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: theme.colors.surfaceRaised,
          }}
        />
      </Pressable>
      <View style={[styles.content, {gap: theme.spacing.xs}]}>
        <AuthorLine model={model} />
        {Platform.isTV ? (
          <AppText numberOfLines={12} variant={"bodySmall"}>
            {model.text}
          </AppText>
        ) : (
          <Pressable
            disabled={!model.collapsible}
            onPress={() => setTextExpanded(previous => !previous)}>
            <LinkedText
              durationSeconds={links?.durationSeconds}
              numberOfLines={collapsed ? commentCollapsedLines : 0}
              onHashtagPress={links?.onHashtagPress}
              onLinkPress={links?.onLinkPress}
              onTimestampPress={links?.onTimestampPress}
              text={model.text}
              variant={"bodySmall"}
            />
            {model.collapsible ? (
              <AppText color={"textSecondary"} variant={"labelSmall"}>
                {t(
                  collapsed
                    ? "video.comments.readMore"
                    : "video.comments.showLess",
                )}
              </AppText>
            ) : null}
          </Pressable>
        )}
        {Platform.isTV ? (
          <TVMetadata model={model} />
        ) : (
          <CommentToolbar
            model={model}
            onRate={onRate}
            onReply={
              onReply
                ? () => onReply({commentId: model.id, name: model.authorName})
                : undefined
            }
          />
        )}
        {canToggleReplies && !Platform.isTV ? (
          <Pressable
            accessibilityRole={"button"}
            hitSlop={8}
            onPress={() => onToggleReplies(model.id)}
            style={[styles.inline, {gap: theme.spacing.xs}]}
            testID={"comment-replies-toggle"}>
            <MaterialIcons
              color={theme.colors.brand}
              name={expanded ? "expand-less" : "expand-more"}
              size={18}
            />
            <AppText style={{color: theme.colors.brand}} variant={"label"}>
              {expanded ? t("video.comments.hideReplies") : model.replyLabel}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </>
  );
  const rowStyle = [
    styles.row,
    {
      gap: theme.spacing.md,
      marginStart: isReply ? avatarSize + theme.spacing.md : 0,
    },
  ];

  if (!Platform.isTV) {
    return (
      <View
        accessibilityLabel={model.accessibilityLabel}
        style={rowStyle}
        testID={isReply ? "comment-reply" : "comment-row"}>
        {content}
      </View>
    );
  }

  // On TV the row is the focus target; select opens or closes its replies.
  return (
    <Pressable
      accessibilityLabel={model.accessibilityLabel}
      accessibilityRole={canToggleReplies ? "button" : "text"}
      collapsable={false}
      focusable
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      onPress={canToggleReplies ? () => onToggleReplies(model.id) : undefined}
      style={[
        rowStyle,
        {
          backgroundColor: focused
            ? theme.colors.surfacePressed
            : theme.colors.focusResting,
          borderColor: focused ? theme.colors.focus : theme.colors.focusResting,
          borderRadius: theme.radii.card,
          borderWidth: 3,
          padding: theme.spacing.sm,
        },
      ]}>
      {content}
    </Pressable>
  );
}

function AuthorLine({model}: {model: CommentViewModel}) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const name = model.authorName;

  return (
    <View style={[styles.inline, {gap: theme.spacing.xs}]}>
      {model.pinned ? (
        <MaterialIcons
          accessibilityLabel={t("video.comments.pinned")}
          color={theme.colors.textSecondary}
          name={"push-pin"}
          size={14}
        />
      ) : null}
      {name ? (
        <View
          style={
            model.channelOwner
              ? [
                  styles.ownerName,
                  {
                    backgroundColor: theme.colors.surfacePressed,
                    borderRadius: theme.radii.round,
                    paddingHorizontal: theme.spacing.sm,
                  },
                ]
              : undefined
          }>
          <AppText
            color={model.channelOwner ? "textPrimary" : "textSecondary"}
            numberOfLines={1}
            variant={"labelSmall"}>
            {name}
          </AppText>
        </View>
      ) : null}
      {model.verified ? (
        <MaterialIcons
          accessibilityLabel={t("video.comments.verified")}
          color={theme.colors.textSecondary}
          name={"check-circle"}
          size={12}
        />
      ) : null}
      {model.memberBadgeUrl ? (
        <Image
          accessibilityLabel={t("video.comments.member")}
          source={{uri: model.memberBadgeUrl}}
          style={styles.badge}
        />
      ) : null}
      {model.metadataLine ? (
        <AppText
          color={"textSecondary"}
          numberOfLines={1}
          style={styles.shrink}
          variant={"labelSmall"}>
          {name ? `· ${model.metadataLine}` : model.metadataLine}
        </AppText>
      ) : null}
    </View>
  );
}

interface CommentToolbarProps {
  model: CommentViewModel;
  onRate?: (id: string, action: CommentRatingAction) => void;
  onReply?: () => void;
}

/** Like, dislike, reply, and the creator's heart, as in YouTube's toolbar. */
function CommentToolbar({model, onRate, onReply}: CommentToolbarProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const rateEnabled = Boolean(onRate && model.canRate);

  return (
    <View style={[styles.inline, {gap: theme.spacing.lg}]}>
      <Pressable
        accessibilityLabel={t("video.comments.like")}
        accessibilityRole={"button"}
        accessibilityState={{
          disabled: !rateEnabled,
          selected: model.liked,
        }}
        disabled={!rateEnabled}
        hitSlop={8}
        onPress={() => onRate?.(model.id, "like")}
        style={[styles.inline, {gap: theme.spacing.xs}]}
        testID={"comment-like"}>
        <MaterialIcons
          color={model.liked ? theme.colors.brand : theme.colors.textSecondary}
          name={model.liked ? "thumb-up" : "thumb-up-off-alt"}
          size={16}
        />
        {model.likeCount ? (
          <AppText color={"textSecondary"} variant={"labelSmall"}>
            {model.likeCount}
          </AppText>
        ) : null}
      </Pressable>
      {rateEnabled ? (
        <Pressable
          accessibilityLabel={t("video.comments.dislike")}
          accessibilityRole={"button"}
          accessibilityState={{selected: model.disliked}}
          hitSlop={8}
          onPress={() => onRate?.(model.id, "dislike")}
          testID={"comment-dislike"}>
          <MaterialIcons
            color={
              model.disliked ? theme.colors.brand : theme.colors.textSecondary
            }
            name={model.disliked ? "thumb-down" : "thumb-down-off-alt"}
            size={16}
          />
        </Pressable>
      ) : null}
      {onReply && model.canReply ? (
        <Pressable
          accessibilityLabel={t("video.comments.reply")}
          accessibilityRole={"button"}
          hitSlop={8}
          onPress={onReply}
          testID={"comment-reply-button"}>
          <MaterialIcons
            color={theme.colors.textSecondary}
            name={"reply"}
            size={18}
          />
        </Pressable>
      ) : null}
      {model.hearted ? <Heart model={model} /> : null}
    </View>
  );
}

/** Counts and the heart as plain text; a remote cannot reach small buttons. */
function TVMetadata({model}: {model: CommentViewModel}) {
  const {theme} = useAppTheme();

  return (
    <View style={[styles.inline, {gap: theme.spacing.md}]}>
      {model.likeCount ? (
        <View style={[styles.inline, {gap: theme.spacing.xs}]}>
          <MaterialIcons
            color={theme.colors.textSecondary}
            name={"thumb-up-off-alt"}
            size={18}
          />
          <AppText color={"textSecondary"} variant={"labelSmall"}>
            {model.likeCount}
          </AppText>
        </View>
      ) : null}
      {model.replyLabel ? (
        <AppText color={"textSecondary"} variant={"labelSmall"}>
          {model.replyLabel}
        </AppText>
      ) : null}
      {model.hearted ? <Heart model={model} /> : null}
    </View>
  );
}

function Heart({model}: {model: CommentViewModel}) {
  const {t} = useTranslation();

  return (
    <View accessibilityLabel={t("video.comments.hearted")} style={styles.heart}>
      {model.heartThumbnailUrl ? (
        <Image
          source={{uri: model.heartThumbnailUrl}}
          style={styles.heartAvatar}
        />
      ) : null}
      <MaterialIcons
        color={"#FF4E45"}
        name={"favorite"}
        size={12}
        style={model.heartThumbnailUrl ? styles.heartIcon : undefined}
      />
    </View>
  );
}

interface RepliesStatusRowProps {
  status: "loading" | "error" | "more";
  onPress: () => void;
}

function RepliesStatusRow({status, onPress}: RepliesStatusRowProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const [focused, setFocused] = useState(false);

  if (status === "loading") {
    return (
      <ActivityIndicator
        accessibilityLabel={t("video.comments.repliesLoading")}
        color={theme.colors.textSecondary}
        style={[styles.replyStatus, {marginStart: avatarSize}]}
      />
    );
  }

  return (
    <Pressable
      accessibilityRole={"button"}
      focusable
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      onPress={onPress}
      style={[
        styles.inline,
        styles.replyStatus,
        {
          gap: theme.spacing.xs,
          marginStart: avatarSize + theme.spacing.md,
          borderColor: focused ? theme.colors.focus : theme.colors.focusResting,
          borderRadius: theme.radii.control,
          borderWidth: Platform.isTV ? 3 : 0,
          padding: Platform.isTV ? theme.spacing.sm : 0,
        },
      ]}
      testID={"comment-replies-more"}>
      <MaterialIcons
        color={status === "error" ? theme.colors.error : theme.colors.brand}
        name={status === "error" ? "refresh" : "subdirectory-arrow-right"}
        size={18}
      />
      <AppText
        style={{
          color: status === "error" ? theme.colors.error : theme.colors.brand,
        }}
        variant={"label"}>
        {t(
          status === "error"
            ? "video.comments.repliesError"
            : "video.comments.moreReplies",
        )}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
  },
  empty: {
    flex: 1,
    justifyContent: "center",
  },
  loading: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  notice: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sortBar: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  content: {
    flex: 1,
  },
  inline: {
    flexDirection: "row",
    alignItems: "center",
  },
  ownerName: {
    paddingVertical: 1,
  },
  shrink: {
    flexShrink: 1,
  },
  badge: {
    width: 14,
    height: 14,
  },
  heart: {
    width: 22,
    height: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  heartAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  heartIcon: {
    position: "absolute",
    bottom: -2,
    right: -2,
  },
  replyStatus: {
    alignSelf: "flex-start",
  },
});
