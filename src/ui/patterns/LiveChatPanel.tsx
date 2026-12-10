import {MaterialIcons} from "@expo/vector-icons";
import {BottomSheetFlatList} from "@gorhom/bottom-sheet";
import {Image} from "expo-image";
import React, {useCallback, useMemo, useRef, useState} from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TVFocusGuideView,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {MessageComposer} from "./MessageComposer";
import {liveChatRoleColors} from "./liveChatColors";

import type {LiveChatMessage} from "@/extraction/liveChatModel";
import type {LiveChat, LiveChatFilter} from "@/hooks/liveChat/useLiveChat";
import {useTranslation} from "@/localization";
import {AppText, Chip, EmptyState, ErrorState} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

const filters: LiveChatFilter[] = ["top", "all"];
const avatarSize = 24;
/** Scrolled further from the newest message than this, the chat stops following. */
const followThreshold = 80;
/** YouTube rejects longer chat messages. */
const maxMessageLength = 200;

interface LiveChatPanelProps {
  chat: LiveChat;
  /** Inside a bottom sheet the list has to be the sheet's own scrollable. */
  inSheet?: boolean;
}

/**
 * The chat of a running stream. New messages arrive at the bottom, as in
 * YouTube's chat, and the list follows them until the viewer scrolls back.
 * Writing stays on touch surfaces.
 */
export function LiveChatPanel({chat, inSheet = false}: LiveChatPanelProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const {messages, status} = chat;

  const send = useCallback(
    async (text: string) => {
      try {
        await chat.send(text);
      } catch (reason) {
        showMessage({
          type: "warning",
          message: t("video.liveChat.compose.error"),
          description: reason,
        });
        throw reason;
      }
    },
    [chat, t],
  );

  let body: React.ReactNode;

  if (status === "error") {
    body = (
      <ErrorState
        message={t("video.liveChat.error.message")}
        onRetry={chat.retry}
        title={t("video.liveChat.error.title")}
      />
    );
  } else if (status === "unavailable") {
    body = (
      <View style={styles.centered} testID={"live-chat-unavailable"}>
        <EmptyState
          message={t("video.liveChat.unavailable.message")}
          title={t("video.liveChat.unavailable.title")}
        />
      </View>
    );
  } else if (status === "ended" && messages.length === 0) {
    body = (
      <View style={styles.centered}>
        <EmptyState
          message={t("video.liveChat.ended.message")}
          title={t("video.liveChat.ended.title")}
        />
      </View>
    );
  } else if (messages.length === 0) {
    body = (
      <View
        accessibilityLabel={t(
          status === "connecting"
            ? "video.liveChat.connecting"
            : "video.liveChat.waiting",
        )}
        style={[styles.centered, {gap: theme.spacing.md}]}
        testID={"live-chat-waiting"}>
        <ActivityIndicator color={theme.colors.textSecondary} />
        <AppText color={"textSecondary"} variant={"bodySmall"}>
          {t(
            status === "connecting"
              ? "video.liveChat.connecting"
              : "video.liveChat.waiting",
          )}
        </AppText>
      </View>
    );
  } else {
    body = Platform.isTV ? (
      <TVMessageList messages={messages} />
    ) : (
      <TouchMessageList inSheet={inSheet} messages={messages} />
    );
  }

  const live = status === "live";
  let footer: React.ReactNode = null;

  if (!Platform.isTV && live) {
    if (chat.canSend) {
      footer = (
        <MessageComposer
          inSheet={inSheet}
          maxLength={maxMessageLength}
          onSubmit={send}
          placeholder={t("video.liveChat.compose.placeholder")}
          sendLabel={t("video.liveChat.compose.send")}
        />
      );
    } else {
      footer = (
        <View
          style={[
            styles.notice,
            {
              borderTopColor: theme.colors.divider,
              padding: theme.spacing.md,
            },
          ]}>
          <AppText align={"center"} color={"textSecondary"} variant={"label"}>
            {chat.restriction ??
              t(
                chat.signedIn
                  ? "video.liveChat.compose.unavailable"
                  : "video.liveChat.compose.signedOut",
              )}
          </AppText>
        </View>
      );
    }
  } else if (status === "ended" && messages.length > 0) {
    footer = (
      <View
        style={[
          styles.notice,
          {borderTopColor: theme.colors.divider, padding: theme.spacing.md},
        ]}>
        <AppText align={"center"} color={"textSecondary"} variant={"label"}>
          {t("video.liveChat.ended.message")}
        </AppText>
      </View>
    );
  }

  return (
    <View style={styles.container} testID={"live-chat"}>
      {chat.canFilter && status !== "unavailable" ? (
        <FilterBar filter={chat.filter} onChange={chat.setFilter} />
      ) : null}
      {body}
      {footer ? (
        // The sheet reaches the bottom edge, so the field has to clear the
        // home indicator itself.
        <View style={{paddingBottom: insets.bottom}}>{footer}</View>
      ) : null}
    </View>
  );
}

interface FilterBarProps {
  filter: LiveChatFilter;
  onChange: (filter: LiveChatFilter) => void;
}

function FilterBar({filter, onChange}: FilterBarProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const chips = filters.map(entry => (
    <Chip
      key={entry}
      label={t(
        entry === "top"
          ? "video.liveChat.filter.top"
          : "video.liveChat.filter.all",
      )}
      onPress={() => onChange(entry)}
      selected={filter === entry}
      testID={`live-chat-filter-${entry}`}
    />
  ));
  const style = [
    styles.filterBar,
    {
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.sm,
    },
  ];

  return Platform.isTV ? (
    <TVFocusGuideView autoFocus style={style}>
      {chips}
    </TVFocusGuideView>
  ) : (
    <View
      accessibilityLabel={t("video.liveChat.filter.label")}
      accessibilityRole={"tablist"}
      style={style}>
      {chips}
    </View>
  );
}

interface MessageListProps {
  messages: LiveChatMessage[];
  inSheet?: boolean;
}

/**
 * An inverted list: its start is the newest message, so it stays at the
 * bottom without being scrolled there after every batch.
 */
function TouchMessageList({messages, inSheet = false}: MessageListProps) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const listRef = useRef<FlatList<LiveChatMessage>>(null);
  const [following, setFollowing] = useState(true);
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const List = inSheet ? BottomSheetFlatList : FlatList;

  const renderItem = useCallback<ListRenderItem<LiveChatMessage>>(
    ({item}) => <LiveChatMessageRow message={item} />,
    [],
  );

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setFollowing(event.nativeEvent.contentOffset.y < followThreshold);
    },
    [],
  );

  return (
    <View style={styles.list}>
      <List
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingVertical: theme.spacing.sm,
          gap: theme.spacing.sm,
        }}
        data={newestFirst}
        inverted
        keyExtractor={(item: LiveChatMessage) => item.id}
        keyboardShouldPersistTaps={"handled"}
        // Keeps what the viewer reads in place while new messages arrive.
        maintainVisibleContentPosition={
          following ? undefined : {minIndexForVisible: 0}
        }
        onScroll={onScroll}
        // `BottomSheetFlatList` forwards the ref to the inner list.
        ref={listRef as never}
        renderItem={renderItem}
        scrollEventThrottle={100}
        style={styles.list}
        testID={"live-chat-list"}
      />
      {following ? null : (
        <Pressable
          accessibilityLabel={t("video.liveChat.jumpToLatest")}
          accessibilityRole={"button"}
          onPress={() => {
            listRef.current?.scrollToOffset({offset: 0, animated: true});
            setFollowing(true);
          }}
          style={[
            styles.jump,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderRadius: theme.radii.round,
              padding: theme.spacing.sm,
            },
          ]}
          testID={"live-chat-jump"}>
          <MaterialIcons
            color={theme.colors.textPrimary}
            name={"arrow-downward"}
            size={20}
          />
        </Pressable>
      )}
    </View>
  );
}

/**
 * A remote does not scroll through a chat it only watches, so the TV list
 * holds no focus targets and keeps itself at the newest message.
 */
function TVMessageList({messages}: MessageListProps) {
  const {theme} = useAppTheme();
  const scrollRef = useRef<ScrollViewInstance>(null);

  return (
    <ScrollView
      contentContainerStyle={{
        padding: theme.spacing.lg,
        gap: theme.spacing.md,
      }}
      onContentSizeChange={() =>
        scrollRef.current?.scrollToEnd({animated: false})
      }
      ref={scrollRef}
      style={styles.list}
      testID={"live-chat-list"}>
      {messages.map(message => (
        <LiveChatMessageRow key={message.id} message={message} />
      ))}
    </ScrollView>
  );
}

const LiveChatMessageRow = React.memo(function LiveChatMessageRow({
  message,
}: {
  message: LiveChatMessage;
}) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const author = message.author;
  const deleted = message.deletedText !== undefined;
  const bodyText = deleted
    ? message.deletedText || t("video.liveChat.deleted")
    : message.text;

  if (message.kind === "system") {
    return (
      <AppText
        align={"center"}
        color={"textSecondary"}
        numberOfLines={0}
        style={styles.italic}
        variant={"labelSmall"}>
        {message.text}
      </AppText>
    );
  }

  if (message.kind !== "text") {
    return <HighlightedMessage bodyText={bodyText} message={message} />;
  }

  return (
    <View
      accessibilityLabel={[author?.name, bodyText].filter(Boolean).join(": ")}
      style={[styles.message, {gap: theme.spacing.sm}]}>
      <Avatar url={author?.avatarUrl} />
      <AppText numberOfLines={0} style={styles.flex} variant={"bodySmall"}>
        {author ? <AuthorName author={author} /> : null}
        {author ? "  " : null}
        <Text
          style={
            deleted
              ? [styles.italic, {color: theme.colors.textSecondary}]
              : undefined
          }>
          {bodyText}
        </Text>
      </AppText>
    </View>
  );
});

function AuthorName({
  author,
}: {
  author: NonNullable<LiveChatMessage["author"]>;
}) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const color = author.owner
    ? liveChatRoleColors.ownerText
    : author.moderator
      ? liveChatRoleColors.moderator
      : author.member
        ? liveChatRoleColors.member
        : theme.colors.textSecondary;
  const badges = [
    author.owner ? t("video.liveChat.owner") : undefined,
    author.moderator ? t("video.liveChat.moderator") : undefined,
    author.verified ? t("video.comments.verified") : undefined,
    author.member ? t("video.comments.member") : undefined,
  ].filter(Boolean);

  return (
    <Text
      accessibilityLabel={[author.name, ...badges].join(", ")}
      style={[
        styles.author,
        {color},
        author.owner && {backgroundColor: liveChatRoleColors.owner},
      ]}>
      {author.owner ? ` ${author.name} ` : author.name}
      {author.moderator ? " 🔧" : ""}
      {author.verified ? " ✓" : ""}
    </Text>
  );
}

function Avatar({url}: {url?: string}) {
  const {theme} = useAppTheme();

  return (
    <Image
      accessibilityIgnoresInvertColors
      source={url ? {uri: url} : undefined}
      style={[styles.avatar, {backgroundColor: theme.colors.surfaceRaised}]}
    />
  );
}

/** Super Chats, Super Stickers, and membership news, set off as cards. */
function HighlightedMessage({
  message,
  bodyText,
}: {
  message: LiveChatMessage;
  bodyText: string;
}) {
  const {theme} = useAppTheme();
  const {t} = useTranslation();
  const membership = message.kind === "membership" || message.kind === "gift";
  const background = membership
    ? liveChatRoleColors.membershipBody
    : (message.colors?.background ?? theme.colors.surfaceRaised);
  const header = membership
    ? liveChatRoleColors.membershipHeader
    : (message.colors?.header ?? background);
  const textColor = membership
    ? "#FFFFFF"
    : (message.colors?.text ?? theme.colors.textPrimary);
  const name = message.author?.name ?? "";
  const accessibilityLabel = message.amount
    ? [t("video.liveChat.paid", {name, amount: message.amount}), bodyText]
        .filter(Boolean)
        .join(": ")
    : [name, message.headline, bodyText].filter(Boolean).join(": ");

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.card,
        {borderRadius: theme.radii.card, backgroundColor: background},
      ]}
      testID={`live-chat-${message.kind}`}>
      <View
        style={[
          styles.cardHeader,
          {
            backgroundColor: header,
            gap: theme.spacing.sm,
            padding: theme.spacing.sm,
          },
        ]}>
        <Avatar url={message.author?.avatarUrl} />
        <View style={styles.flex}>
          <AppText
            numberOfLines={1}
            style={{color: textColor}}
            variant={"labelSmall"}>
            {name}
          </AppText>
          {message.amount || message.headline ? (
            <AppText
              numberOfLines={2}
              style={{color: textColor}}
              variant={"label"}>
              {message.amount ?? message.headline}
            </AppText>
          ) : null}
        </View>
        {message.stickerUrl ? (
          <Image source={{uri: message.stickerUrl}} style={styles.sticker} />
        ) : null}
      </View>
      {bodyText && message.kind !== "sticker" ? (
        <AppText
          numberOfLines={0}
          style={[
            {color: textColor, padding: theme.spacing.sm},
            message.deletedText !== undefined && styles.italic,
          ]}
          variant={"bodySmall"}>
          {bodyText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  list: {
    flex: 1,
  },
  filterBar: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  notice: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  message: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  flex: {
    flex: 1,
  },
  author: {
    fontWeight: "600",
  },
  italic: {
    fontStyle: "italic",
  },
  avatar: {
    width: avatarSize,
    height: avatarSize,
    borderRadius: avatarSize / 2,
  },
  card: {
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  sticker: {
    width: 56,
    height: 56,
  },
  jump: {
    position: "absolute",
    bottom: 12,
    alignSelf: "center",
  },
});
