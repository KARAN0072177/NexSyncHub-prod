"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { WorkspaceChannelDTO } from "@/lib/workspace-data";

export type CachedChannelPayload = {
  messages: Record<string, unknown>[];
  cursor: string | null;
  cursorId?: string | null;
  firstUnreadId: string | null;
  seenUsers: string[];
  cachedAt: number;
};

type WorkspaceDataContextValue = {
  workspaceId: string;
  currentUserId: string;
  channels: WorkspaceChannelDTO[];
  addChannel: (channel: WorkspaceChannelDTO) => void;
  unreadCounts: Record<string, number>;
  clearUnreadCount: (channelId: string) => void;
  incrementUnreadCount: (channelId: string) => void;
  consumeUnreadCount: (channelId: string) => number;
  getCachedChannel: (channelId: string) => CachedChannelPayload | undefined;
  setCachedChannel: (channelId: string, payload: CachedChannelPayload) => void;
  seedCachedChannel: (channelId: string, payload: CachedChannelPayload) => void;
  preloadChannelMessages: (channelId: string) => Promise<CachedChannelPayload | null>;
  appendMessageToCachedChannel: (
    channelId: string,
    msg: Record<string, unknown>
  ) => void;
  updateMessageInCachedChannel: (
    channelId: string,
    messageId: string,
    patch: Record<string, unknown>
  ) => void;
};

const PRELOAD_FRESHNESS_MS = 20_000;
const CHANNEL_FETCH_LIMIT = 50;

function mergePreloadedMessages(
  existingMessages: Record<string, unknown>[],
  latestMessages: Record<string, unknown>[]
): { merged: Record<string, unknown>[]; preservedHistory: boolean } {
  if (existingMessages.length === 0) {
    return { merged: latestMessages, preservedHistory: false };
  }
  if (latestMessages.length === 0) {
    return { merged: existingMessages, preservedHistory: true };
  }

  const latestIds = new Set(latestMessages.map((m) => String(m._id)));
  const hasOverlap = existingMessages.some((m) => latestIds.has(String(m._id)));
  if (!hasOverlap) {
    return { merged: latestMessages, preservedHistory: false };
  }

  const latestById = new Map(latestMessages.map((m) => [String(m._id), m]));
  const updatedExisting = existingMessages.map(
    (m) => latestById.get(String(m._id)) ?? m
  );
  const existingIds = new Set(existingMessages.map((m) => String(m._id)));
  const brandNew = latestMessages.filter((m) => !existingIds.has(String(m._id)));

  return {
    merged: [...updatedExisting, ...brandNew],
    preservedHistory: true,
  };
}

const WorkspaceDataContext = createContext<WorkspaceDataContextValue | null>(null);

function extractReadersFromLastMessage(
  lastMsg: Record<string, unknown> | undefined,
  currentUserId: string
): string[] {
  if (!lastMsg) return [];
  let readers =
    (lastMsg.readBy as unknown) ??
    (lastMsg.seenBy as unknown) ??
    (lastMsg.viewedBy as unknown) ??
    (lastMsg.readers as unknown) ??
    [];
  if (!Array.isArray(readers) && typeof readers === "object" && readers !== null) {
    readers = Object.keys(readers);
  }
  const seen = new Set<string>();
  if (Array.isArray(readers)) {
    for (const entry of readers) {
      const id =
        typeof entry === "string"
          ? entry
          : (entry as { _id?: string; user?: string; id?: string } | null)?._id ||
            (entry as { _id?: string; user?: string; id?: string } | null)?.user ||
            (entry as { _id?: string; user?: string; id?: string } | null)?.id;
      if (id && String(id) !== String(currentUserId)) {
        seen.add(String(id));
      }
    }
  }
  return Array.from(seen);
}

export function WorkspaceDataProvider({
  workspaceId,
  currentUserId,
  initialChannels,
  initialUnreadCounts,
  children,
}: {
  workspaceId: string;
  currentUserId: string;
  initialChannels: WorkspaceChannelDTO[];
  initialUnreadCounts: Record<string, number>;
  children: React.ReactNode;
}) {
  const [channels, setChannels] = useState<WorkspaceChannelDTO[]>(initialChannels);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>(
    initialUnreadCounts
  );

  const channelCacheRef = useRef<Map<string, CachedChannelPayload>>(new Map());
  const preloadPromisesRef = useRef<
    Map<string, Promise<CachedChannelPayload | null>>
  >(new Map());
  const consumedUnreadRef = useRef<Map<string, number>>(new Map());
  const unreadCountsRef = useRef(unreadCounts);

  useEffect(() => {
    unreadCountsRef.current = unreadCounts;
  }, [unreadCounts]);

  useEffect(() => {
    setChannels(initialChannels);
  }, [initialChannels]);

  useEffect(() => {
    setUnreadCounts(initialUnreadCounts);
  }, [initialUnreadCounts]);

  useEffect(() => {
    channelCacheRef.current.clear();
    preloadPromisesRef.current.clear();
    consumedUnreadRef.current.clear();
  }, [workspaceId, currentUserId]);

  const addChannel = useCallback((channel: WorkspaceChannelDTO) => {
    setChannels((prev) => {
      if (prev.some((ch) => ch._id === channel._id)) return prev;
      return [...prev, channel];
    });
  }, []);

  const clearUnreadCount = useCallback((channelId: string) => {
    const existingCount = unreadCountsRef.current[channelId] || 0;
    if (existingCount > 0) {
      consumedUnreadRef.current.set(channelId, existingCount);
    }
    setUnreadCounts((prev) => {
      if ((prev[channelId] || 0) === 0) return prev;
      return { ...prev, [channelId]: 0 };
    });
  }, []);

  const incrementUnreadCount = useCallback((channelId: string) => {
    setUnreadCounts((prev) => ({
      ...prev,
      [channelId]: (prev[channelId] || 0) + 1,
    }));
  }, []);

  const consumeUnreadCount = useCallback((channelId: string): number => {
    const consumed = consumedUnreadRef.current.get(channelId);
    if (consumed !== undefined) {
      consumedUnreadRef.current.delete(channelId);
      return consumed;
    }
    return unreadCountsRef.current[channelId] || 0;
  }, []);

  const getCachedChannel = useCallback((channelId: string) => {
    return channelCacheRef.current.get(channelId);
  }, []);

  const setCachedChannel = useCallback(
    (channelId: string, payload: CachedChannelPayload) => {
      channelCacheRef.current.set(channelId, payload);
    },
    []
  );

  const seedCachedChannel = useCallback(
    (channelId: string, payload: CachedChannelPayload) => {
      if (!channelCacheRef.current.has(channelId)) {
        channelCacheRef.current.set(channelId, payload);
      }
    },
    []
  );

  const preloadChannelMessages = useCallback(
    async (channelId: string): Promise<CachedChannelPayload | null> => {
      if (!channelId) return null;

      const existing = channelCacheRef.current.get(channelId);
      if (existing && Date.now() - existing.cachedAt < PRELOAD_FRESHNESS_MS) {
        return existing;
      }

      const inFlight = preloadPromisesRef.current.get(channelId);
      if (inFlight) {
        return inFlight;
      }

      const promise = (async (): Promise<CachedChannelPayload | null> => {
        try {
          const params = new URLSearchParams({
            channelId,
            workspaceId,
            limit: String(CHANNEL_FETCH_LIMIT),
          });
          const res = await fetch(`/api/message/list?${params.toString()}`);
          const data = await res.json();

          if (!res.ok) return null;

          const fetchedMessages = (data.messages ?? []) as Record<string, unknown>[];
          const latestExisting = channelCacheRef.current.get(channelId);
          const { merged: messages, preservedHistory } = latestExisting
            ? mergePreloadedMessages(latestExisting.messages, fetchedMessages)
            : { merged: fetchedMessages, preservedHistory: false };

          const seenUsers = extractReadersFromLastMessage(
            messages[messages.length - 1],
            currentUserId
          );

          const payload: CachedChannelPayload = {
            messages,
            cursor: preservedHistory
              ? latestExisting!.cursor
              : (data.nextCursor ?? null),
            cursorId: preservedHistory
              ? (latestExisting!.cursorId ?? null)
              : (data.nextCursorId ?? null),
            firstUnreadId: preservedHistory
              ? latestExisting!.firstUnreadId
              : null,
            seenUsers,
            cachedAt: Date.now(),
          };

          channelCacheRef.current.set(channelId, payload);
          return payload;
        } catch (err) {
          console.error("Failed to preload channel messages:", err);
          return null;
        } finally {
          preloadPromisesRef.current.delete(channelId);
        }
      })();

      preloadPromisesRef.current.set(channelId, promise);
      return promise;
    },
    [workspaceId, currentUserId]
  );

  const appendMessageToCachedChannel = useCallback(
    (channelId: string, msg: Record<string, unknown>) => {
      const existing = channelCacheRef.current.get(channelId);
      if (!existing) return;

      const incomingId = msg?._id ? String(msg._id) : "";
      if (
        incomingId &&
        existing.messages.some((m) => String(m._id) === incomingId)
      ) {
        return;
      }

      channelCacheRef.current.set(channelId, {
        ...existing,
        messages: [...existing.messages, msg],
        seenUsers: [],
        cachedAt: Date.now(),
      });
    },
    []
  );

  const updateMessageInCachedChannel = useCallback(
    (channelId: string, messageId: string, patch: Record<string, unknown>) => {
      const existing = channelCacheRef.current.get(channelId);
      if (!existing) return;

      const targetId = String(messageId);
      if (!existing.messages.some((m) => String(m._id) === targetId)) {
        return;
      }

      channelCacheRef.current.set(channelId, {
        ...existing,
        messages: existing.messages.map((m) =>
          String(m._id) === targetId ? { ...m, ...patch } : m
        ),
        cachedAt: Date.now(),
      });
    },
    []
  );

  return (
    <WorkspaceDataContext.Provider
      value={{
        workspaceId,
        currentUserId,
        channels,
        addChannel,
        unreadCounts,
        clearUnreadCount,
        incrementUnreadCount,
        consumeUnreadCount,
        getCachedChannel,
        setCachedChannel,
        seedCachedChannel,
        preloadChannelMessages,
        appendMessageToCachedChannel,
        updateMessageInCachedChannel,
      }}
    >
      {children}
    </WorkspaceDataContext.Provider>
  );
}

export function useWorkspaceData() {
  const ctx = useContext(WorkspaceDataContext);
  if (!ctx) {
    throw new Error("useWorkspaceData must be used inside WorkspaceDataProvider");
  }
  return ctx;
}
