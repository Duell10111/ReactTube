import {useCallback, useEffect, useRef, useState} from "react";

import {useYoutubeContext, useYoutubeTVContext} from "@/context/YoutubeContext";
import {
  applyLiveChatEvents,
  type LiveChatEvent,
  type LiveChatMessage,
  parseLiveChatAction,
} from "@/extraction/liveChatModel";
import Logger from "@/utils/Logger";
import {YT, YTNodes} from "@/utils/Youtube";

const LOGGER = Logger.extend("LIVE_CHAT");

/**
 * Messages arrive one by one, several per second in a busy chat. They are
 * collected and rendered in batches so the list re-renders a few times a
 * second instead of once per message.
 */
const flushIntervalMs = 300;

export type LiveChatStatus =
  | "connecting"
  | "live"
  /** The stream has no chat, or it was turned off. */
  | "unavailable"
  | "ended"
  | "error";

export type LiveChatFilter = "top" | "all";

export interface LiveChat {
  messages: LiveChatMessage[];
  status: LiveChatStatus;
  filter: LiveChatFilter;
  /** YouTube offers "Top chat" and "Live chat" for this stream. */
  canFilter: boolean;
  setFilter: (filter: LiveChatFilter) => void;
  /** The session is signed in and the chat accepts its messages. */
  canSend: boolean;
  /** YouTube's reason why the viewer cannot chat, such as members-only. */
  restriction?: string;
  /** The app has a signed-in account, whether or not the chat accepts it. */
  signedIn: boolean;
  send: (text: string) => Promise<void>;
  retry: () => void;
}

/**
 * The live chat of a running stream, polled while `enabled` is set. The chat
 * is read through the signed-in session when there is one, so the viewer can
 * also write into it.
 */
export default function useLiveChat(
  videoId: string,
  channelId: string | undefined,
  enabled: boolean,
): LiveChat {
  const classicYoutube = useYoutubeContext();
  const tvYoutube = useYoutubeTVContext();
  const youtube = tvYoutube?.session.logged_in
    ? tvYoutube
    : (classicYoutube ?? tvYoutube);
  const fallbackYoutube =
    youtube === classicYoutube ? undefined : classicYoutube;
  const chatRef = useRef<YT.LiveChat>(undefined);
  const pendingRef = useRef<LiveChatEvent[]>([]);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [status, setStatus] = useState<LiveChatStatus>("connecting");
  const [filter, setFilterState] = useState<LiveChatFilter>("top");
  const [canFilter, setCanFilter] = useState(false);
  const [canSend, setCanSend] = useState(false);
  const [restriction, setRestriction] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  const flush = useCallback(() => {
    if (pendingRef.current.length === 0) {
      return;
    }

    const batch = pendingRef.current.splice(0);
    setMessages(previous => applyLiveChatEvents(previous, batch));
  }, []);

  useEffect(() => {
    if (!enabled || !youtube) {
      return;
    }

    let active = true;
    let chat: YT.LiveChat | undefined;
    const timer = setInterval(flush, flushIntervalMs);

    pendingRef.current = [];
    setMessages([]);
    setStatus("connecting");
    setFilterState("top");
    setCanFilter(false);
    setCanSend(false);
    setRestriction(undefined);

    // The TV video info the app plays from carries no chat, so the chat entry
    // point is read from the watch page instead of fetching the full web
    // video info with its player request. The signed-in TV session answers
    // that request with HTTP 400, so the signed-out session reads the chat
    // when the signed-in one cannot.
    const openWatchPage = async () => {
      try {
        return {
          source: youtube,
          next: await youtube.actions.execute("/next", {videoId, parse: true}),
        };
      } catch (reason) {
        if (!fallbackYoutube) {
          throw reason;
        }

        LOGGER.debug("Signed-in session cannot open the chat: ", reason);
        return {
          source: fallbackYoutube,
          next: await fallbackYoutube.actions.execute("/next", {
            videoId,
            parse: true,
          }),
        };
      }
    };

    openWatchPage()
      .then(({source, next}) => {
        if (!active) {
          return;
        }

        const sourceSignedIn = Boolean(source.session.logged_in);

        const node = next.contents_memo?.getType(YTNodes.LiveChat)?.[0];

        // A replay needs the player position to stay in sync, which the
        // library does not have; ended streams show their comments instead.
        if (!node?.continuation || node.is_replay) {
          setStatus("unavailable");
          return;
        }

        // The wrapper reads only these fields of a video info.
        chat = new YT.LiveChat({
          basic_info: {id: videoId, channel_id: channelId},
          actions: source.actions,
          livechat: node,
        } as unknown as YT.VideoInfo);
        chatRef.current = chat;

        chat.on("start", initial => {
          if (!active) {
            return;
          }

          pendingRef.current.push(
            ...initial.actions.flatMap(action => parseLiveChatAction(action)),
          );
          flush();
          setStatus("live");
          setCanFilter(
            (initial.header?.view_selector?.sub_menu_items?.length ?? 0) > 1,
          );

          const panel = initial.action_panel;

          if (panel?.is(YTNodes.LiveChatMessageInput)) {
            setCanSend(sourceSignedIn);
          } else if (panel?.is(YTNodes.LiveChatRestrictedParticipation)) {
            setRestriction(panel.message?.text || undefined);
          }
        });
        chat.on("chat-update", action => {
          if (active) {
            pendingRef.current.push(...parseLiveChatAction(action));
          }
        });
        chat.on("error", reason => {
          // The library retries on its own and ends the chat when it gives up.
          LOGGER.debug("Live chat request failed: ", reason);
        });
        chat.on("end", () => {
          if (active) {
            flush();
            setStatus("ended");
          }
        });
        chat.start();
      })
      .catch(reason => {
        LOGGER.warn("Could not open live chat: ", reason);

        if (active) {
          setStatus("error");
        }
      });

    return () => {
      active = false;
      clearInterval(timer);
      chat?.stop();
      chatRef.current = undefined;
    };
  }, [attempt, channelId, enabled, fallbackYoutube, flush, videoId, youtube]);

  const setFilter = useCallback(
    (next: LiveChatFilter) => {
      const chat = chatRef.current;

      if (!chat || next === filter) {
        return;
      }

      try {
        chat.applyFilter(next === "top" ? "TOP_CHAT" : "LIVE_CHAT");
        setFilterState(next);
      } catch (reason) {
        LOGGER.warn("Could not switch the live chat filter: ", reason);
      }
    },
    [filter],
  );

  const send = useCallback(
    async (text: string) => {
      const chat = chatRef.current;
      const trimmed = text.trim();

      if (!chat || !trimmed) {
        throw new Error("Live chat message cannot be sent");
      }

      const actions = await chat.sendMessage(trimmed);

      // The echo shows the message at once; the poll that brings it again
      // replaces it instead of adding a second copy.
      pendingRef.current.push(
        ...actions.flatMap(action => parseLiveChatAction(action)),
      );
      flush();
    },
    [flush],
  );

  const retry = useCallback(() => setAttempt(previous => previous + 1), []);

  return {
    messages,
    status,
    filter,
    canFilter,
    setFilter,
    canSend,
    restriction,
    signedIn: Boolean(youtube?.session.logged_in),
    send,
    retry,
  };
}
