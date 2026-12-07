// ChatArea.tsx
"use client";

import { useEffect, useState, useRef, useCallback, Fragment, useLayoutEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { socket } from "@/lib/socket";
import { useWorkspaceData } from "./WorkspaceDataProvider";
import type { WorkspaceMemberDTO } from "@/lib/workspace-data";
import type { SerializedMessageDTO } from "@/lib/channel-messages";
import { generateClientThumbnail } from "@/lib/media-thumbnail";
import {
    Send,
    Paperclip,
    X,
    Image as ImageIcon,
    File,
    Loader2,
    CheckCheck,
    Users,
    MoreVertical,
    Flag,
    User,
    Smile,
    Plus,
    ChevronDown,
    CheckCircle2,
    XCircle,
    Mail,
    CalendarDays,
    BadgeCheck,
    Clock,
    RotateCcw,
    AlertCircle,
    Play,
    Download,
    ExternalLink,
    Pencil,
    Trash2,
    Check,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

import WorkspacePresence from "@/components/chat/WorkspacePresence";
import { EmojiReactionPicker } from "@/components/chat/EmojiReactionPicker";

type Attachment = {
    key: string;
    thumbnailKey?: string;
    url: string;
    thumbnailUrl?: string;
    type: "image" | "video" | "file";
    name?: string;
    size?: number;
};

type OlderMessagesBuffer = {
    cursor: string;
    cursorId?: string | null;
    messages: any[];
    nextCursor: string | null;
    nextCursorId?: string | null;
};

const MESSAGE_BATCH_SIZE = 50;
const SCROLL_PREFETCH_THRESHOLD_PX = 750;
const MARK_READ_DEBOUNCE_MS = 1500;
const TYPING_EMIT_THROTTLE_MS = 1000;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_SAFE_REQUEST_BYTES = 4_400_000;
const DEFAULT_QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];
const RECENT_REACTIONS_STORAGE_KEY = "nexsynchub_recent_reactions";

type ReactionEntry = {
    emoji: string;
    users?: unknown[];
};

function extractReactionUserId(entry: unknown): string {
    if (typeof entry === "string") return entry;
    if (entry && typeof entry === "object") {
        const obj = entry as { _id?: unknown; id?: unknown; user?: unknown };
        const raw = obj._id ?? obj.id ?? obj.user;
        return raw ? String(raw) : "";
    }
    return "";
}

function computeOptimisticReactions(
    reactions: unknown,
    currentUserId: string,
    emoji: string
): Array<{ emoji: string; users: string[] }> {
    const existing = Array.isArray(reactions) ? (reactions as ReactionEntry[]) : [];
    const hadSameEmoji = existing.some(
        (r) =>
            r.emoji === emoji &&
            (r.users || []).some((u) => extractReactionUserId(u) === currentUserId)
    );

    const nextReactions: Array<{ emoji: string; users: string[] }> = [];
    let addedToExisting = false;

    for (const r of existing) {
        const filteredUsers = (r.users || [])
            .map(extractReactionUserId)
            .filter((id) => Boolean(id) && id !== currentUserId);

        if (r.emoji === emoji && !hadSameEmoji) {
            filteredUsers.push(currentUserId);
            addedToExisting = true;
        }

        if (filteredUsers.length > 0) {
            nextReactions.push({
                emoji: r.emoji,
                users: filteredUsers,
            });
        }
    }

    if (!hadSameEmoji && !addedToExisting) {
        nextReactions.push({
            emoji,
            users: [currentUserId],
        });
    }

    return nextReactions;
}

function formatFileSize(bytes?: number) {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function readApiResponse<T = Record<string, unknown>>(
    res: Response
): Promise<{
    ok: boolean;
    status: number;
    data: T | null;
    errorMessage: string | null;
}> {
    let rawText = "";
    try {
        rawText = await res.text();
    } catch {
        rawText = "";
    }

    let data: T | null = null;
    if (rawText) {
        try {
            data = JSON.parse(rawText) as T;
        } catch {
            data = null;
        }
    }

    if (res.ok) {
        return { ok: true, status: res.status, data, errorMessage: null };
    }

    const record =
        data && typeof data === "object" ? (data as Record<string, unknown>) : null;
    const jsonError =
        typeof record?.error === "string" && record.error.trim()
            ? record.error.trim()
            : typeof record?.message === "string" && record.message.trim()
                ? record.message.trim()
                : "";

    let errorMessage = jsonError;
    if (!errorMessage) {
        if (res.status === 413) {
            errorMessage =
                "File is too large for the server. Maximum allowed size is 4 MB.";
        } else if (res.status === 401) {
            errorMessage = "Your session expired. Please sign in again.";
        } else if (res.status === 403) {
            errorMessage = "You don't have permission to perform this action.";
        } else if (res.status === 415) {
            errorMessage =
                "Unsupported file format. Please upload a valid file.";
        } else if (res.status >= 500) {
            errorMessage =
                "Server error occurred. Please try again in a moment.";
        } else {
            const cleanText = rawText
                .replace(/<[^>]*>/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            errorMessage =
                cleanText && cleanText.length <= 180
                    ? cleanText
                    : `Request failed (HTTP ${res.status}).`;
        }
    }

    return { ok: false, status: res.status, data, errorMessage };
}

function mergeServerMessage(
    list: Record<string, unknown>[],
    serverMsg: Record<string, unknown>,
    clientTempId?: string
): Record<string, unknown>[] {
    const resolvedTempId =
        clientTempId ||
        (typeof serverMsg?.clientTempId === "string" ? serverMsg.clientTempId : undefined);
    const serverId = serverMsg?._id ? String(serverMsg._id) : "";
    const hasServerId = Boolean(
        serverId && list.some((item) => String(item._id) === serverId)
    );

    if (resolvedTempId) {
        const hasTemp = list.some(
            (item) =>
                item.clientTempId === resolvedTempId ||
                String(item._id) === String(resolvedTempId)
        );

        if (hasTemp) {
            const mergedItem = { ...serverMsg, clientTempId: resolvedTempId };
            return list.reduce<Record<string, unknown>[]>((acc, item) => {
                const matchesTemp =
                    item.clientTempId === resolvedTempId ||
                    String(item._id) === String(resolvedTempId);
                const matchesServer = Boolean(serverId && String(item._id) === serverId);

                if (matchesTemp) {
                    if (!serverId || !acc.some((x) => String(x._id) === serverId)) {
                        acc.push(mergedItem);
                    }
                    return acc;
                }

                if (matchesServer && hasServerId) {
                    acc.push(mergedItem);
                    return acc;
                }

                acc.push(item);
                return acc;
            }, []);
        }
    }

    if (hasServerId) {
        return list;
    }

    return [...list, serverMsg];
}

function ChatMessagesSkeleton() {
    const rows = [
        { side: "left", width: "w-[58%]", lines: ["w-44", "w-72", "w-52"] },
        { side: "right", width: "w-[46%]", lines: ["w-40", "w-56"] },
        { side: "left", width: "w-[64%]", lines: ["w-52", "w-80", "w-44"] },
        { side: "right", width: "w-[52%]", lines: ["w-48", "w-64"] },
        { side: "left", width: "w-[50%]", lines: ["w-36", "w-60"] },
    ];

    return (
        <div className="h-full px-5 py-5 overflow-hidden">
            <div className="flex items-center justify-center gap-3 mb-7">
                <div className="h-px w-20 bg-gradient-to-r from-transparent via-indigo-500/30 to-transparent" />
                <div className="flex items-center gap-2 rounded-full border border-indigo-500/15 bg-indigo-500/10 px-3 py-1.5">
                    <Loader2 size={12} className="animate-spin text-indigo-300" />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-200/80">
                        Loading channel
                    </span>
                </div>
                <div className="h-px w-20 bg-gradient-to-r from-transparent via-indigo-500/30 to-transparent" />
            </div>

            <div className="space-y-5">
                {rows.map((row, index) => {
                    const isRight =
                        row.side === "right";

                    return (
                        <motion.div
                            key={index}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.28, delay: index * 0.05 }}
                            className={`flex items-end gap-3 ${isRight ? "justify-end" : "justify-start"}`}
                        >
                            {!isRight && (
                                <div className="h-9 w-9 shrink-0 rounded-2xl border border-white/5 bg-gray-800/70">
                                    <div className="h-full w-full animate-pulse rounded-2xl bg-gradient-to-br from-gray-700/80 to-gray-900/80" />
                                </div>
                            )}

                            <div
                                className={`${row.width} max-w-[680px] rounded-2xl border p-4 shadow-lg`}
                                style={{
                                    background: isRight
                                        ? "linear-gradient(135deg, rgba(79,70,229,0.20), rgba(37,99,235,0.13))"
                                        : "rgba(15,23,42,0.72)",
                                    borderColor: isRight
                                        ? "rgba(99,102,241,0.20)"
                                        : "rgba(255,255,255,0.07)",
                                }}
                            >
                                <div className="mb-3 flex items-center gap-2">
                                    <div className="h-2.5 w-20 animate-pulse rounded-full bg-white/12" />
                                    <div className="h-2 w-10 animate-pulse rounded-full bg-white/7" />
                                </div>
                                <div className="space-y-2.5">
                                    {row.lines.map((line, lineIndex) => (
                                        <div
                                            key={lineIndex}
                                            className={`h-3 animate-pulse rounded-full bg-gradient-to-r from-white/14 via-white/7 to-white/12 ${line}`}
                                        />
                                    ))}
                                </div>
                            </div>

                            {isRight && (
                                <div className="h-9 w-9 shrink-0 rounded-2xl border border-indigo-400/10 bg-indigo-500/15">
                                    <div className="h-full w-full animate-pulse rounded-2xl bg-gradient-to-br from-indigo-400/30 to-blue-500/10" />
                                </div>
                            )}
                        </motion.div>
                    );
                })}
            </div>
        </div>
    );
}

export default function ChatArea({
    channel,
    initialChannelId = null,
    initialMessages = [],
    initialNextCursor = null,
    initialNextCursorId = null,
    initialMembers = [],
}: {
    channel: any;
    initialChannelId?: string | null;
    initialMessages?: SerializedMessageDTO[];
    initialNextCursor?: string | null;
    initialNextCursorId?: string | null;
    initialMembers?: WorkspaceMemberDTO[];
}) {
    const {
        consumeUnreadCount,
        getCachedChannel,
        setCachedChannel,
        seedCachedChannel,
        preloadChannelMessages,
        clearUnreadCount,
    } = useWorkspaceData();

    const hasInitialSsrData = Boolean(
        initialChannelId &&
            channel?._id &&
            String(channel._id) === String(initialChannelId)
    );

    const [messages, setMessages] = useState<any[]>(() =>
        hasInitialSsrData ? initialMessages : []
    );
    const [content, setContent] = useState("");
    const [loadingChannelMessages, setLoadingChannelMessages] = useState(
        !hasInitialSsrData
    );
    const [loadedChannelId, setLoadedChannelId] = useState<string | null>(() =>
        hasInitialSsrData && initialChannelId ? String(initialChannelId) : null
    );
    const [isContextMode, setIsContextMode] = useState(false);
    const [typingUsers, setTypingUsers] = useState<any[]>([]);
    const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastTypingEmitRef = useRef<number>(0);
    const [seenUsers, setSeenUsers] = useState<Set<string>>(new Set());
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [selectedMessage, setSelectedMessage] = useState<any>(null);
    const [showTaskModal, setShowTaskModal] = useState(false);
    const [members, setMembers] = useState<any[]>(initialMembers);
    const [assignee, setAssignee] = useState("");
    const [activeHighlight, setActiveHighlight] = useState<string | null>(null);
    const [attachments, setAttachments] = useState<Attachment[]>([]);
    const [isDraggingOver, setIsDraggingOver] = useState(false);
    const [cursor, setCursor] = useState<string | null>(() =>
        hasInitialSsrData ? initialNextCursor : null
    );
    const [cursorId, setCursorId] = useState<string | null>(() =>
        hasInitialSsrData ? initialNextCursorId : null
    );
    const [loadingMore, setLoadingMore] = useState(false);
    const [firstUnreadId, setFirstUnreadId] = useState<string | null>(null);
    const [showScrollBottom, setShowScrollBottom] = useState(false);
    const [lightboxMedia, setLightboxMedia] = useState<{
        url: string;
        type: "image" | "video";
        name?: string;
    } | null>(null);
    const [showMentions, setShowMentions] = useState(false);
    const [mentionQuery, setMentionQuery] = useState("");
    const [mentionIndex, setMentionIndex] = useState<number>(0);
    const [filteredMentions, setFilteredMentions] = useState<any[]>([]);
    const [hoveredMention, setHoveredMention] = useState<{
        member: any;
        left: number;
        top?: number;
        bottom?: number;
        maxHeight: number;
        placement: "top" | "bottom";
    } | null>(null);
    const [hoveringReactionDetails, setHoveringReactionDetails] = useState(false);
    const mentionHoverTimeout = useRef<any>(null);
    const [emojiPickerTarget, setEmojiPickerTarget] = useState<
        | {
              mode: "reaction";
              messageId: string;
              anchorRect: { top: number; left: number; right: number; bottom: number };
          }
        | {
              mode: "composer";
              anchorRect: { top: number; left: number; right: number; bottom: number };
          }
        | null
    >(null);
    const messageInputRef = useRef<HTMLTextAreaElement>(null);
    const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState("");
    const [isSavingEdit, setIsSavingEdit] = useState(false);
    const [deleteConfirmMessage, setDeleteConfirmMessage] = useState<Record<string, unknown> | null>(null);
    const [isDeletingMessage, setIsDeletingMessage] = useState(false);
    const [recentReactions, setRecentReactions] = useState<string[]>([]);
    const latestReactionSeqRef = useRef<Map<string, number>>(new Map());

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(RECENT_REACTIONS_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) {
                setRecentReactions(
                    parsed.filter((item): item is string => typeof item === "string").slice(0, 6)
                );
            }
        } catch {
            // Ignore storage errors
        }
    }, []);

    const quickReactionEmojis = useMemo(() => {
        const combined = [...recentReactions, ...DEFAULT_QUICK_REACTIONS];
        const unique: string[] = [];
        for (const emoji of combined) {
            if (!unique.includes(emoji)) {
                unique.push(emoji);
            }
            if (unique.length >= 6) break;
        }
        return unique;
    }, [recentReactions]);

    const [toast, setToast] = useState<{ show: boolean; message: string; type: "success" | "error" | null }>({ show: false, message: "", type: null });

    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    const dismissToast = useCallback(() => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
            toastTimerRef.current = null;
        }
        setToast((p) => ({ ...p, show: false }));
    }, []);

    const showToast = useCallback((message: string, type: "success" | "error" = "success") => {
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        setToast({ show: true, message, type });
        toastTimerRef.current = setTimeout(() => {
            setToast((p) => ({ ...p, show: false }));
            toastTimerRef.current = null;
        }, type === "error" ? 6000 : 4000);
    }, []);

    const router = useRouter();
    const searchParams = useSearchParams();
    const highlightMessageId = searchParams.get("message");

    const bottomRef = useRef<HTMLDivElement>(null);
    const messagesContainerRef = useRef<HTMLDivElement>(null);
    const prevScrollRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
    const skipAutoScrollRef = useRef(false);
    const pendingScrollToBottomRef = useRef<boolean>(
        hasInitialSsrData && !highlightMessageId
    );
    const isProgrammaticBottomScrollRef = useRef(false);
    const lastScrollTopRef = useRef(0);
    const loadedChannelIdRef = useRef<string | null>(
        hasInitialSsrData && initialChannelId ? String(initialChannelId) : null
    );

    const setChannelLoaded = useCallback((nextId: string | null) => {
        loadedChannelIdRef.current = nextId;
        setLoadedChannelId(nextId);
    }, []);
    const messagesRef = useRef<any[]>(hasInitialSsrData ? initialMessages : []);
    const cursorRef = useRef<string | null>(
        hasInitialSsrData ? initialNextCursor : null
    );
    const cursorIdRef = useRef<string | null>(
        hasInitialSsrData ? initialNextCursorId : null
    );
    const seededInitialChannelRef = useRef<string | null>(
        hasInitialSsrData && initialChannelId ? String(initialChannelId) : null
    );
    const loadedMembersWorkspaceRef = useRef<string>(
        initialMembers.length > 0 && channel?.workspace ? String(channel.workspace) : ""
    );
    const dragCounterRef = useRef(0);
    const uploadingRef = useRef(false);
    const olderMessagesBufferRef = useRef<Map<string, OlderMessagesBuffer>>(new Map());
    const prefetchPromisesRef = useRef<Map<string, Promise<OlderMessagesBuffer | null>>>(new Map());
    const loadingMoreLockRef = useRef(false);
    const activeChannelIdRef = useRef<string>(channel?._id ? String(channel._id) : "");
    const activeWorkspaceIdRef = useRef<string>(channel?.workspace ? String(channel.workspace) : "");
    const markReadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingReadChannelRef = useRef<string | null>(null);
    const { data: session } = useSession();

    useEffect(() => {
        messagesRef.current = messages;
    }, [messages]);

    const applyCursor = useCallback(
        (nextCursor: string | null, nextCursorId: string | null = null) => {
            cursorRef.current = nextCursor;
            cursorIdRef.current = nextCursorId;
            setCursor(nextCursor);
            setCursorId(nextCursorId);
        },
        [getCachedChannel, setCachedChannel]
    );

    const userId = session?.user?.id;
    const username = session?.user?.username;
    const isSystemChannel = channel?.isSystem || channel?.name === "workspace-activity";

    const getMessageSenderId = useCallback((message: any) => {
        const sender =
            message?.sender;

        if (!sender) {
            return null;
        }

        if (typeof sender === "string") {
            return sender;
        }

        return sender._id || sender.id || null;
    }, []);

    const getFirstUnreadMessageId = useCallback((
        channelMessages: any[],
        unreadCount: number
    ) => {
        if (!unreadCount) return null;

        let remaining =
            unreadCount;

        for (let index = channelMessages.length - 1; index >= 0; index -= 1) {
            const senderId =
                getMessageSenderId(channelMessages[index]);

            if (senderId && String(senderId) === String(userId)) {
                continue;
            }

            remaining -= 1;

            if (remaining === 0) {
                return channelMessages[index]._id;
            }
        }

        return null;
    }, [getMessageSenderId, userId]);

    const markChannelRead = useCallback(
        async (channelId: string) => {
            try {
                const res = await fetch("/api/channel/read", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ channelId }),
                });

                if (res.ok) {
                    window.dispatchEvent(
                        new CustomEvent("channel-read", {
                            detail: {
                                channelId,
                            },
                        })
                    );
                }
            } catch (err) {
                console.error("Failed to mark channel as read:", err);
            }
        },
        [getCachedChannel, setCachedChannel]
    );

    const scheduleMarkChannelRead = useCallback(
        (channelId: string) => {
            if (!channelId) return;

            if (typeof document !== "undefined" && document.visibilityState !== "visible") {
                pendingReadChannelRef.current = channelId;
                return;
            }

            if (markReadTimerRef.current) {
                clearTimeout(markReadTimerRef.current);
            }

            markReadTimerRef.current = setTimeout(() => {
                markReadTimerRef.current = null;
                pendingReadChannelRef.current = null;
                void markChannelRead(channelId);
            }, MARK_READ_DEBOUNCE_MS);
        },
        [markChannelRead]
    );

    const prefetchOlderMessages = useCallback(
        async (
            channelId: string,
            workspaceId: string,
            cursorToPrefetch: string | null,
            cursorIdToPrefetch: string | null = null
        ): Promise<OlderMessagesBuffer | null> => {
            if (!channelId || !cursorToPrefetch) return null;

            const normalizedCursorId = cursorIdToPrefetch ?? null;
            const prefetchKey = `${channelId}:${cursorToPrefetch}:${normalizedCursorId || ""}`;
            const existingBuffer = olderMessagesBufferRef.current.get(channelId);

            if (
                existingBuffer?.cursor === cursorToPrefetch &&
                (existingBuffer.cursorId ?? null) === normalizedCursorId
            ) {
                return existingBuffer;
            }

            const existingPromise = prefetchPromisesRef.current.get(prefetchKey);
            if (existingPromise) {
                return existingPromise;
            }

            const fetchPromise = (async (): Promise<OlderMessagesBuffer | null> => {
                try {
                    const params = new URLSearchParams({
                        channelId,
                        cursor: cursorToPrefetch,
                        limit: String(MESSAGE_BATCH_SIZE),
                    });
                    if (workspaceId) {
                        params.set("workspaceId", workspaceId);
                    }
                    if (normalizedCursorId) {
                        params.set("cursorId", normalizedCursorId);
                    }

                    const res = await fetch(`/api/message/list?${params.toString()}`);
                    const parsed = await readApiResponse<{
                        messages?: Record<string, unknown>[];
                        nextCursor?: string | null;
                        nextCursorId?: string | null;
                    }>(res);

                    if (!parsed.ok || !parsed.data) return null;
                    const data = parsed.data;

                    const bufferEntry: OlderMessagesBuffer = {
                        cursor: cursorToPrefetch,
                        cursorId: normalizedCursorId,
                        messages: data.messages ?? [],
                        nextCursor: data.nextCursor ?? null,
                        nextCursorId: data.nextCursorId ?? null,
                    };

                    olderMessagesBufferRef.current.set(channelId, bufferEntry);
                    return bufferEntry;
                } catch (error) {
                    console.error("Failed to prefetch older messages:", error);
                    return null;
                } finally {
                    prefetchPromisesRef.current.delete(prefetchKey);
                }
            })();

            prefetchPromisesRef.current.set(prefetchKey, fetchPromise);
            return fetchPromise;
        },
        [getCachedChannel, setCachedChannel]
    );

    const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
        const container = messagesContainerRef.current;
        if (!container) return;
        if (behavior === "smooth") {
            isProgrammaticBottomScrollRef.current = true;
            container.scrollTo({
                top: container.scrollHeight,
                behavior: "smooth",
            });
        } else {
            isProgrammaticBottomScrollRef.current = false;
            container.scrollTop = container.scrollHeight;
            lastScrollTopRef.current = container.scrollTop;
        }
    }, []);

    useEffect(() => {
        activeChannelIdRef.current = channel?._id ? String(channel._id) : "";
        activeWorkspaceIdRef.current = channel?.workspace ? String(channel.workspace) : "";
        loadingMoreLockRef.current = false;
        prevScrollRef.current = null;
        skipAutoScrollRef.current = false;
        pendingScrollToBottomRef.current = false;
        isProgrammaticBottomScrollRef.current = false;
        lastScrollTopRef.current = 0;
        setLoadingMore(false);
        setShowScrollBottom(false);
        setIsContextMode(false);
        setEmojiPickerTarget(null);
        setEditingMessageId(null);
        setEditDraft("");
        setDeleteConfirmMessage(null);
        if (markReadTimerRef.current) {
            clearTimeout(markReadTimerRef.current);
            markReadTimerRef.current = null;
        }
        pendingReadChannelRef.current = null;
        lastTypingEmitRef.current = 0;
        if (typingTimeout.current) {
            clearTimeout(typingTimeout.current);
            typingTimeout.current = null;
        }
    }, [channel?._id, channel?.workspace]);

    useEffect(() => {
        if (!lightboxMedia) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setLightboxMedia(null);
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [lightboxMedia]);

    useEffect(() => {
        const handleVisibilityChange = () => {
            if (
                document.visibilityState === "visible" &&
                pendingReadChannelRef.current &&
                pendingReadChannelRef.current === activeChannelIdRef.current
            ) {
                const targetChannelId = pendingReadChannelRef.current;
                pendingReadChannelRef.current = null;
                scheduleMarkChannelRead(targetChannelId);
            }
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => {
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            if (markReadTimerRef.current) {
                clearTimeout(markReadTimerRef.current);
            }
        };
    }, [scheduleMarkChannelRead]);

    useEffect(() => {
        return () => {
            if (mentionHoverTimeout.current) {
                clearTimeout(mentionHoverTimeout.current);
            }
        };
    }, []);

    // 🔥 Load messages around a deep-linked target without overwriting full channel cache
    const loadMessageContext = useCallback(
        async (messageId: string, targetChannelId: string) => {
            setLoadingChannelMessages(true);
            try {
                const res = await fetch(
                    `/api/message/context?messageId=${messageId}`
                );

                const parsed = await readApiResponse<{
                    messages?: Array<
                        Record<string, unknown> & {
                            readBy?: unknown[] | Record<string, unknown>;
                            seenBy?: unknown[] | Record<string, unknown>;
                            viewedBy?: unknown[] | Record<string, unknown>;
                            readers?: unknown[] | Record<string, unknown>;
                        }
                    >;
                }>(res);

                if (!parsed.ok || !Array.isArray(parsed.data?.messages)) {
                    showToast(
                        parsed.errorMessage || "Failed to load message context",
                        "error"
                    );
                    return;
                }

                if (activeChannelIdRef.current !== targetChannelId) {
                    return;
                }

                const contextMessages = parsed.data.messages;
                skipAutoScrollRef.current = true;
                pendingScrollToBottomRef.current = false;
                setIsContextMode(true);
                setMessages(contextMessages);

                if (contextMessages.length > 0) {
                    const lastMsg = contextMessages[contextMessages.length - 1];

                    let readers =
                        lastMsg.readBy ||
                        lastMsg.seenBy ||
                        lastMsg.viewedBy ||
                        lastMsg.readers ||
                        [];
                    if (
                        !Array.isArray(readers) &&
                        readers &&
                        typeof readers === "object"
                    ) {
                        readers = Object.keys(readers);
                    }

                    const initialSeen = new Set<string>();
                    if (Array.isArray(readers)) {
                        readers.forEach((u) => {
                            const readerObj =
                                u && typeof u === "object"
                                    ? (u as { _id?: unknown; user?: unknown; id?: unknown })
                                    : null;
                            const id =
                                readerObj?._id ||
                                readerObj?.user ||
                                readerObj?.id ||
                                (typeof u === "string" ? u : null);
                            if (id && String(id) !== String(userId)) {
                                initialSeen.add(String(id));
                            }
                        });
                    }
                    setSeenUsers(initialSeen);
                } else {
                    setSeenUsers(new Set());
                }

                applyCursor(null, null);
                setChannelLoaded(targetChannelId);
                void markChannelRead(targetChannelId);
            } catch (err) {
                console.error("Context load failed:", err);
                showToast("Network error while loading message context", "error");
            } finally {
                if (activeChannelIdRef.current === targetChannelId) {
                    setLoadingChannelMessages(false);
                }
            }
        },
        [applyCursor, markChannelRead, setChannelLoaded, showToast, userId]
    );

    // 🔥 HANDLE HIGHLIGHT
    useEffect(() => {
        if (!highlightMessageId) return;

        const targetExists = messages.some(
            (m) => String(m._id) === String(highlightMessageId)
        );

        if (!targetExists) return; // ⛔ wait until message is loaded

        let hideTimer: ReturnType<typeof setTimeout> | null = null;
        const scrollTimer = setTimeout(() => {
            const el = document.getElementById(`msg-${highlightMessageId}`);
            const container = messagesContainerRef.current;

            if (el && container) {
                const containerRect = container.getBoundingClientRect();
                const elRect = el.getBoundingClientRect();
                const targetTop =
                    container.scrollTop +
                    (elRect.top - containerRect.top) -
                    container.clientHeight / 2 +
                    elRect.height / 2;
                container.scrollTo({
                    top: Math.max(0, targetTop),
                    behavior: "smooth",
                });
                setActiveHighlight(highlightMessageId);
                hideTimer = setTimeout(() => setActiveHighlight(null), 3000);
            }
        }, 100);

        return () => {
            clearTimeout(scrollTimer);
            if (hideTimer) clearTimeout(hideTimer);
        };
    }, [messages, highlightMessageId]);

    // 📩 Load or restore channel messages cleanly (SSR-seeded on open, hover-preloaded on switch)
    useEffect(() => {
        if (!channel?._id) return;
        let cancelled = false;
        const channelId = String(channel._id);
        const workspaceIdStr = String(channel.workspace);

        const queueScrollToBottom = () => {
            if (highlightMessageId) return;
            pendingScrollToBottomRef.current = true;
        };

        // 1) Initial mount already hydrated from server SSR
        if (seededInitialChannelRef.current === channelId) {
            seededInitialChannelRef.current = null;
            const unreadCount = consumeUnreadCount(channelId);
            const nextFirstUnreadId =
                unreadCount > 0 && initialMessages.length > 0
                    ? getFirstUnreadMessageId(initialMessages, unreadCount)
                    : null;

            seedCachedChannel(channelId, {
                messages: initialMessages,
                cursor: initialNextCursor,
                cursorId: initialNextCursorId,
                firstUnreadId: nextFirstUnreadId,
                seenUsers: [],
                cachedAt: Date.now(),
            });

            if (highlightMessageId) {
                const targetInSsr = initialMessages.some(
                    (m) => String(m._id) === String(highlightMessageId)
                );
                if (!targetInSsr) {
                    void loadMessageContext(highlightMessageId, channelId);
                    return;
                }
            }

            setFirstUnreadId(nextFirstUnreadId);
            clearUnreadCount(channelId);
            setIsContextMode(false);
            setChannelLoaded(channelId);
            queueScrollToBottom();
            void prefetchOlderMessages(
                channelId,
                workspaceIdStr,
                initialNextCursor,
                initialNextCursorId
            );
            void markChannelRead(channelId);
            return;
        }

        const unreadCount = consumeUnreadCount(channelId);
        clearUnreadCount(channelId);

        const cached = getCachedChannel(channelId);

        if (highlightMessageId) {
            const targetInCurrent =
                loadedChannelIdRef.current === channelId &&
                messagesRef.current.some(
                    (m) => String(m._id) === String(highlightMessageId)
                );
            if (targetInCurrent) {
                return;
            }

            const targetInCache = cached?.messages.some(
                (m) => String(m._id) === String(highlightMessageId)
            );
            if (cached && targetInCache) {
                skipAutoScrollRef.current = true;
                pendingScrollToBottomRef.current = false;
                setIsContextMode(false);
                setMessages(cached.messages);
                applyCursor(cached.cursor, cached.cursorId ?? null);
                setFirstUnreadId(cached.firstUnreadId);
                setSeenUsers(new Set(cached.seenUsers));
                setLoadingChannelMessages(false);
                setChannelLoaded(channelId);
                return;
            }

            void loadMessageContext(highlightMessageId, channelId);
            return () => {
                cancelled = true;
            };
        }

        if (cached) {
            skipAutoScrollRef.current = true;
            setIsContextMode(false);
            setMessages(cached.messages);
            applyCursor(cached.cursor, cached.cursorId ?? null);
            const computedFirstUnread =
                unreadCount > 0 && cached.messages.length > 0
                    ? getFirstUnreadMessageId(cached.messages, unreadCount)
                    : cached.firstUnreadId;
            setFirstUnreadId(computedFirstUnread);
            setSeenUsers(new Set(cached.seenUsers));
            setLoadingChannelMessages(false);
            setChannelLoaded(channelId);
            queueScrollToBottom();
            void prefetchOlderMessages(
                channelId,
                workspaceIdStr,
                cached.cursor,
                cached.cursorId ?? null
            );
            void markChannelRead(channelId);

            // Background sync only if stale (>15s), appending any missed newer messages cleanly
            if (Date.now() - cached.cachedAt >= 15_000) {
                void (async () => {
                    try {
                        const res = await fetch(
                            `/api/message/list?channelId=${channelId}&workspaceId=${workspaceIdStr}&limit=${MESSAGE_BATCH_SIZE}`
                        );
                        if (!res.ok || cancelled || activeChannelIdRef.current !== channelId) {
                            return;
                        }
                        const data = await res.json();
                        const incoming = (data.messages ?? []) as Record<string, unknown>[];
                        if (incoming.length === 0) return;

                        setMessages((prev) => {
                            let merged = prev;
                            for (const item of incoming) {
                                merged = mergeServerMessage(merged, item);
                            }
                            return merged;
                        });
                    } catch {
                        // Silent background refresh fallback
                    }
                })();
            }

            return () => {
                cancelled = true;
            };
        }

        // 2) Cold switch (not yet hovered/cached) -> fetch /api/message/list only (no unread-counts block)
        setChannelLoaded(null);
        setIsContextMode(false);
        setMessages([]);
        applyCursor(null, null);
        setSeenUsers(new Set());
        setFirstUnreadId(null);
        setLoadingChannelMessages(true);

        const loadColdChannel = async () => {
            try {
                const loaded = await preloadChannelMessages(channelId);
                if (cancelled || activeChannelIdRef.current !== channelId || !loaded) {
                    return;
                }

                const nextFirstUnreadId =
                    unreadCount > 0 && loaded.messages.length > 0
                        ? getFirstUnreadMessageId(loaded.messages, unreadCount)
                        : null;

                skipAutoScrollRef.current = true;
                setMessages(loaded.messages);
                applyCursor(loaded.cursor, loaded.cursorId ?? null);
                setSeenUsers(new Set(loaded.seenUsers));
                setFirstUnreadId(nextFirstUnreadId);
                setChannelLoaded(channelId);
                setLoadingChannelMessages(false);

                setCachedChannel(channelId, {
                    ...loaded,
                    firstUnreadId: nextFirstUnreadId,
                });

                queueScrollToBottom();
                void prefetchOlderMessages(
                    channelId,
                    workspaceIdStr,
                    loaded.cursor,
                    loaded.cursorId ?? null
                );
                void markChannelRead(channelId);
            } finally {
                if (!cancelled && activeChannelIdRef.current === channelId) {
                    setLoadingChannelMessages(false);
                }
            }
        };

        void loadColdChannel();

        return () => {
            cancelled = true;
        };
    }, [
        channel._id,
        channel.workspace,
        userId,
        highlightMessageId,
        consumeUnreadCount,
        clearUnreadCount,
        getCachedChannel,
        setCachedChannel,
        seedCachedChannel,
        preloadChannelMessages,
        markChannelRead,
        getFirstUnreadMessageId,
        applyCursor,
        prefetchOlderMessages,
        loadMessageContext,
        setChannelLoaded,
        initialMessages,
        initialNextCursor,
        initialNextCursorId,
    ]);

    useEffect(() => {
        const channelId = channel?._id ? String(channel._id) : "";
        if (
            !channelId ||
            loadingChannelMessages ||
            loadedChannelId !== channelId ||
            isContextMode
        ) {
            return;
        }

        setCachedChannel(channelId, {
            messages,
            cursor,
            cursorId,
            firstUnreadId,
            seenUsers: Array.from(seenUsers),
            cachedAt: Date.now(),
        });
    }, [
        channel?._id,
        loadedChannelId,
        isContextMode,
        messages,
        cursor,
        cursorId,
        firstUnreadId,
        seenUsers,
        loadingChannelMessages,
        setCachedChannel,
    ]);

    // 🔥 Load more messages (pagination with early prefetch & zero scroll jump)
    const loadMoreMessages = useCallback(async () => {
        const currentCursor = cursorRef.current;
        const currentCursorId = cursorIdRef.current;
        const channelId = activeChannelIdRef.current;
        const workspaceId = activeWorkspaceIdRef.current;

        if (!currentCursor || !channelId || loadingMoreLockRef.current) return;

        const container = messagesContainerRef.current;
        loadingMoreLockRef.current = true;

        const applyPrependedBatch = (batch: OlderMessagesBuffer) => {
            if (activeChannelIdRef.current !== channelId) return;

            skipAutoScrollRef.current = true;
            if (container) {
                prevScrollRef.current = {
                    scrollHeight: container.scrollHeight,
                    scrollTop: container.scrollTop,
                };
            }

            olderMessagesBufferRef.current.delete(channelId);

            setMessages((prev) => {
                const existingIds = new Set(prev.map((m) => String(m._id)));
                const newMessages = batch.messages.filter(
                    (m: any) => !existingIds.has(String(m._id))
                );

                return [...newMessages, ...prev];
            });

            const nextCursorVal = batch.nextCursor ?? null;
            const nextCursorIdVal = batch.nextCursorId ?? null;
            applyCursor(nextCursorVal, nextCursorIdVal);

            void prefetchOlderMessages(
                channelId,
                workspaceId,
                nextCursorVal,
                nextCursorIdVal
            );
        };

        try {
            const bufferedBatch = olderMessagesBufferRef.current.get(channelId);

            if (
                bufferedBatch?.cursor === currentCursor &&
                (bufferedBatch.cursorId ?? null) === (currentCursorId ?? null)
            ) {
                applyPrependedBatch(bufferedBatch);
                return;
            }

            setLoadingMore(true);

            const batch = await prefetchOlderMessages(
                channelId,
                workspaceId,
                currentCursor,
                currentCursorId
            );

            if (batch) {
                applyPrependedBatch(batch);
            } else {
                showToast("Could not load older messages. Scroll up to retry.", "error");
            }
        } finally {
            setLoadingMore(false);
            loadingMoreLockRef.current = false;
        }
    }, [applyCursor, prefetchOlderMessages, showToast]);

    // 🔥 Maintain scroll position smoothly before browser repaints
    useLayoutEffect(() => {
        const container = messagesContainerRef.current;
        if (!container) return;

        if (prevScrollRef.current) {
            const heightDiff = container.scrollHeight - prevScrollRef.current.scrollHeight;
            container.scrollTop = prevScrollRef.current.scrollTop + heightDiff;
            prevScrollRef.current = null;
            lastScrollTopRef.current = container.scrollTop;
            return;
        }

        if (pendingScrollToBottomRef.current && !loadingChannelMessages) {
            pendingScrollToBottomRef.current = false;
            isProgrammaticBottomScrollRef.current = false;
            container.scrollTop = container.scrollHeight;
            lastScrollTopRef.current = container.scrollTop;
            setShowScrollBottom(false);
        }
    }, [messages, channel?._id, loadedChannelId, loadingChannelMessages]);

    useEffect(() => {
        if (loadingChannelMessages || isContextMode || !cursor) return;
        const container = messagesContainerRef.current;
        if (!container) return;

        if (
            container.scrollHeight <= container.clientHeight + 40 &&
            !loadingMoreLockRef.current
        ) {
            void loadMoreMessages();
        }
    }, [messages, cursor, loadingChannelMessages, isContextMode, loadMoreMessages]);

    useEffect(() => {
        const container = messagesContainerRef.current;
        if (!container) return;

        const cancelProgrammaticBottomScroll = () => {
            isProgrammaticBottomScrollRef.current = false;
        };

        const handleScroll = () => {
            setHoveredMention(null);
            setHoveringReactionDetails(false);
            setEmojiPickerTarget(null);

            const currentScrollTop = container.scrollTop;
            const previousScrollTop = lastScrollTopRef.current;
            lastScrollTopRef.current = currentScrollTop;

            const distanceFromBottom =
                container.scrollHeight - currentScrollTop - container.clientHeight;
            const isNearBottom = distanceFromBottom < 300;
            setShowScrollBottom(!isNearBottom);

            if (distanceFromBottom < 40) {
                isProgrammaticBottomScrollRef.current = false;
            }

            if (isProgrammaticBottomScrollRef.current && currentScrollTop < previousScrollTop) {
                isProgrammaticBottomScrollRef.current = false;
            }

            if (
                !isProgrammaticBottomScrollRef.current &&
                currentScrollTop < SCROLL_PREFETCH_THRESHOLD_PX
            ) {
                void loadMoreMessages();
            }
        };

        container.addEventListener("scroll", handleScroll, { passive: true });
        container.addEventListener("wheel", cancelProgrammaticBottomScroll, { passive: true });
        container.addEventListener("touchstart", cancelProgrammaticBottomScroll, { passive: true });

        return () => {
            container.removeEventListener("scroll", handleScroll);
            container.removeEventListener("wheel", cancelProgrammaticBottomScroll);
            container.removeEventListener("touchstart", cancelProgrammaticBottomScroll);
        };
    }, [loadMoreMessages, username, channel?._id]);

    // 👥 Fetch members only if not already provided by SSR for this workspace
    useEffect(() => {
        const wsId = channel?.workspace ? String(channel.workspace) : "";
        if (!wsId || loadedMembersWorkspaceRef.current === wsId) return;

        let cancelled = false;
        const fetchMembers = async () => {
            try {
                const res = await fetch(`/api/workspace/members?workspaceId=${wsId}`);
                const parsed = await readApiResponse<{ members?: WorkspaceMemberDTO[] }>(res);
                if (parsed.ok && Array.isArray(parsed.data?.members) && !cancelled) {
                    loadedMembersWorkspaceRef.current = wsId;
                    setMembers(parsed.data.members);
                }
            } catch {
                // Ignore fetch failure
            }
        };
        void fetchMembers();

        return () => {
            cancelled = true;
        };
    }, [channel?.workspace]);

    // 🔥 FILE UPLOAD (PARALLEL + CLIENT THUMBNAILS — shared by picker, paste, & drag-and-drop)
    const uploadFiles = useCallback(
        async (rawFiles: File[]) => {
            if (isSystemChannel) return;
            if (uploadingRef.current) {
                showToast("Please wait for upload to finish", "error");
                return;
            }
            if (rawFiles.length === 0) return;

            uploadingRef.current = true;
            setUploading(true);
            try {
                const results = await Promise.all(
                    rawFiles.map(
                        async (
                            file
                        ): Promise<{ attachment: Attachment | null; error: string | null }> => {
                            if (file.size === 0) {
                                return {
                                    attachment: null,
                                    error: `${file.name} is empty (0 bytes) and cannot be uploaded.`,
                                };
                            }

                            if (file.size > MAX_UPLOAD_BYTES) {
                                return {
                                    attachment: null,
                                    error: `${file.name} is too large (${formatFileSize(file.size)}). Maximum upload size is 4 MB.`,
                                };
                            }

                            try {
                                let thumbBlob: Blob | null = null;
                                try {
                                    thumbBlob = await generateClientThumbnail(file);
                                } catch {
                                    thumbBlob = null;
                                }

                                const formData = new FormData();
                                formData.append("file", file);
                                if (
                                    thumbBlob &&
                                    file.size + thumbBlob.size <= MAX_SAFE_REQUEST_BYTES
                                ) {
                                    const thumbMimeExt =
                                        thumbBlob.type === "image/png" ? "png" : "jpg";
                                    formData.append(
                                        "thumbnail",
                                        thumbBlob,
                                        `thumb-${file.name}.${thumbMimeExt}`
                                    );
                                }

                                const res = await fetch("/api/upload", {
                                    method: "POST",
                                    body: formData,
                                });

                                const parsed = await readApiResponse<Attachment>(res);

                                if (!parsed.ok || !parsed.data) {
                                    const reason =
                                        parsed.errorMessage || `Upload failed (HTTP ${res.status}).`;
                                    const message = reason
                                        .toLowerCase()
                                        .includes(file.name.toLowerCase())
                                        ? reason
                                        : `${file.name}: ${reason}`;
                                    return { attachment: null, error: message };
                                }

                                return {
                                    attachment: {
                                        key: parsed.data.key,
                                        thumbnailKey: parsed.data.thumbnailKey,
                                        url: parsed.data.url,
                                        thumbnailUrl: parsed.data.thumbnailUrl,
                                        type: parsed.data.type,
                                        name: parsed.data.name,
                                        size: parsed.data.size,
                                    },
                                    error: null,
                                };
                            } catch (err) {
                                const message =
                                    err instanceof TypeError
                                        ? `Network error while uploading ${file.name}. Check your connection and try again.`
                                        : `Upload failed for ${file.name}. Please try again.`;
                                return { attachment: null, error: message };
                            }
                        }
                    )
                );

                const uploadedFiles = results
                    .map((item) => item.attachment)
                    .filter((item): item is Attachment => item !== null);
                const uploadErrors = results
                    .map((item) => item.error)
                    .filter((msg): msg is string => Boolean(msg));

                if (uploadedFiles.length > 0) {
                    setAttachments((prev) => [...prev, ...uploadedFiles]);
                }

                if (uploadErrors.length === 1) {
                    showToast(uploadErrors[0], "error");
                } else if (uploadErrors.length > 1) {
                    const preview = uploadErrors.slice(0, 2).join("\n");
                    const remaining = uploadErrors.length - 2;
                    showToast(
                        remaining > 0
                            ? `${preview}\n+${remaining} more upload error${remaining > 1 ? "s" : ""}.`
                            : preview,
                        "error"
                    );
                }
            } finally {
                uploadingRef.current = false;
                setUploading(false);
                if (fileInputRef.current) fileInputRef.current.value = "";
            }
        },
        [isSystemChannel, showToast]
    );

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files ? Array.from(e.target.files) : [];
        void uploadFiles(files);
    };

    const handlePasteMedia = useCallback(
        (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
            if (isSystemChannel) return;

            const clipboardFiles: File[] = [];
            if (e.clipboardData?.files?.length) {
                clipboardFiles.push(...Array.from(e.clipboardData.files));
            } else if (e.clipboardData?.items?.length) {
                for (const item of Array.from(e.clipboardData.items)) {
                    if (item.kind === "file") {
                        const file = item.getAsFile();
                        if (file) clipboardFiles.push(file);
                    }
                }
            }

            if (clipboardFiles.length === 0) return;

            e.preventDefault();
            const normalizedFiles = clipboardFiles.map((file, idx) => {
                if (file.name && file.name !== "image.png") return file;
                const ext = file.type.split("/")[1]?.split(";")[0] || "png";
                const suffix = clipboardFiles.length > 1 ? `-${idx + 1}` : "";
                return new globalThis.File(
                    [file],
                    `pasted-${Date.now()}${suffix}.${ext}`,
                    { type: file.type || "image/png" }
                );
            });
            void uploadFiles(normalizedFiles);
        },
        [isSystemChannel, uploadFiles]
    );

    const handleDragEnter = useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            if (isSystemChannel) return;
            if (!e.dataTransfer?.types?.includes("Files")) return;
            e.preventDefault();
            e.stopPropagation();
            dragCounterRef.current += 1;
            setIsDraggingOver(true);
        },
        [isSystemChannel]
    );

    const handleDragOver = useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            if (isSystemChannel) return;
            if (!e.dataTransfer?.types?.includes("Files")) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = "copy";
            }
        },
        [isSystemChannel]
    );

    const handleDragLeave = useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            if (isSystemChannel) return;
            if (!e.dataTransfer?.types?.includes("Files")) return;
            e.preventDefault();
            e.stopPropagation();
            dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
            if (dragCounterRef.current === 0) {
                setIsDraggingOver(false);
            }
        },
        [isSystemChannel]
    );

    const handleDropFiles = useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            if (isSystemChannel) return;
            e.preventDefault();
            e.stopPropagation();
            dragCounterRef.current = 0;
            setIsDraggingOver(false);

            const droppedFiles = e.dataTransfer?.files
                ? Array.from(e.dataTransfer.files)
                : [];
            if (droppedFiles.length > 0) {
                void uploadFiles(droppedFiles);
            }
        },
        [isSystemChannel, uploadFiles]
    );

    const removeAttachment = (index: number) => {
        setAttachments((prev) => prev.filter((_, i) => i !== index));
    };

    // 🔥 SOCKET LISTENERS
    useEffect(() => {
        if (!channel?._id) return;

        const targetChannelId = String(channel._id);

        const joinChannelRoom = () => {
            socket.emit("join_channel", targetChannelId);
        };

        joinChannelRoom();

        const handleReceiveMessage = (msg: Record<string, unknown>) => {
            const msgChannelId = String(msg.channel);
            const isCurrentChannel = msgChannelId === targetChannelId;

            if (!isCurrentChannel) {
                return;
            }

            setMessages((prev) => mergeServerMessage(prev, msg));
            setSeenUsers(new Set());

            const senderId = getMessageSenderId(msg);
            const isOwnIncoming = Boolean(senderId && String(senderId) === String(userId));
            if (!isOwnIncoming) {
                scheduleMarkChannelRead(targetChannelId);
            }
        };

        const handleUserTyping = ({
            user,
            channelId,
        }: {
            user: { id: string; username?: string };
            channelId: string;
        }) => {
            if (String(channelId) !== targetChannelId) return;
            if (user.id === userId) return;

            setTypingUsers((prev) => {
                if (prev.find((u) => u.id === user.id)) {
                    return prev;
                }
                return [...prev, user];
            });
        };

        const handleUserStopTyping = ({
            user,
            channelId,
        }: {
            user: { id: string };
            channelId: string;
        }) => {
            if (String(channelId) !== targetChannelId) return;
            if (user.id === userId) return;

            setTypingUsers((prev) => prev.filter((u) => u.id !== user.id));
        };

        const handleMessageSeen = (payload: { userId?: string; user?: string } | string) => {
            const seenId =
                typeof payload === "string"
                    ? payload
                    : payload?.userId || payload?.user;
            if (!seenId || String(seenId) === String(userId)) return;
            setSeenUsers((prev) => new Set(prev).add(String(seenId)));
        };

        const handleReactionUpdate = ({
            messageId,
            reactions,
        }: {
            messageId: string;
            reactions: unknown;
        }) => {
            setMessages((prev) =>
                prev.map((msg) =>
                    String(msg._id) !== String(messageId)
                        ? msg
                        : { ...msg, reactions }
                )
            );
        };

        const handleMessageUpdated = ({
            messageId,
            content: updatedContent,
            isEdited,
            editedAt,
        }: {
            messageId?: string;
            content?: string;
            isEdited?: boolean;
            editedAt?: string;
        }) => {
            if (!messageId) return;
            setMessages((prev) =>
                prev.map((msg) =>
                    String(msg._id) !== String(messageId)
                        ? msg
                        : {
                              ...msg,
                              content: updatedContent ?? msg.content,
                              isEdited: isEdited ?? true,
                              editedAt: editedAt ?? msg.editedAt,
                          }
                )
            );
        };

        const handleMessageDeleted = ({
            messageId,
            deletedAt,
            deletedByUsername,
        }: {
            messageId?: string;
            deletedAt?: string;
            deletedByUsername?: string;
        }) => {
            if (!messageId) return;
            const targetId = String(messageId);
            setMessages((prev) =>
                prev.map((msg) =>
                    String(msg._id) !== targetId
                        ? msg
                        : {
                              ...msg,
                              content: "",
                              attachments: [],
                              reactions: [],
                              isEdited: false,
                              editedAt: null,
                              isDeleted: true,
                              deletedAt: deletedAt ?? new Date().toISOString(),
                              deletedByUsername: deletedByUsername || "Someone",
                          }
                )
            );
            setEditingMessageId((prev) => (prev === targetId ? null : prev));
            setDeleteConfirmMessage((prev) =>
                prev && String(prev._id) === targetId ? null : prev
            );
        };

        socket.on("connect", joinChannelRoom);
        socket.on("receive_message", handleReceiveMessage);
        socket.on("user_typing", handleUserTyping);
        socket.on("user_stop_typing", handleUserStopTyping);
        socket.on("message_seen", handleMessageSeen);
        socket.on("message_reaction_update", handleReactionUpdate);
        socket.on("message_updated", handleMessageUpdated);
        socket.on("message_deleted", handleMessageDeleted);

        return () => {
            socket.off("connect", joinChannelRoom);
            socket.off("receive_message", handleReceiveMessage);
            socket.off("user_typing", handleUserTyping);
            socket.off("user_stop_typing", handleUserStopTyping);
            socket.off("message_seen", handleMessageSeen);
            socket.off("message_reaction_update", handleReactionUpdate);
            socket.off("message_updated", handleMessageUpdated);
            socket.off("message_deleted", handleMessageDeleted);
        };
    }, [channel._id, userId, getMessageSenderId, scheduleMarkChannelRead]);

    // 📌 Auto scroll to bottom (only if already near bottom and not prepending older pages)
    useEffect(() => {
        if (skipAutoScrollRef.current) {
            skipAutoScrollRef.current = false;
            return;
        }
        if (loadingChannelMessages || pendingScrollToBottomRef.current) return;
        const container = messagesContainerRef.current;
        if (!container) return;
        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100;
        if (isNearBottom) {
            scrollToBottom("smooth");
        }
    }, [messages, loadingChannelMessages, scrollToBottom]);

    // 🔥 Open task modal
    const openTaskModal = useCallback((msg: any) => {
        if (!msg) return;
        setSelectedMessage({ ...msg, priority: "medium" });
        setShowTaskModal(true);
    }, []);

    const currentUserRole = useMemo(() => {
        if (!userId) return "";
        const selfMember = members.find(
            (m) => String(m?.user?._id || m?.user?.id || m?.user) === String(userId)
        );
        return String(selfMember?.role || "").toUpperCase();
    }, [members, userId]);

    const canEditMessage = useCallback(
        (msg: Record<string, unknown>) => {
            if (
                msg.optimisticStatus ||
                msg.isDeleted ||
                msg.type === "system" ||
                msg.type === "task_activity"
            ) {
                return false;
            }
            const senderId = getMessageSenderId(msg);
            return Boolean(senderId && userId && String(senderId) === String(userId));
        },
        [getMessageSenderId, userId]
    );

    const canDeleteMessage = useCallback(
        (msg: Record<string, unknown>) => {
            if (
                msg.optimisticStatus ||
                msg.isDeleted ||
                msg.type === "system" ||
                msg.type === "task_activity"
            ) {
                return false;
            }
            const senderId = getMessageSenderId(msg);
            if (!senderId || !userId) return false;
            if (String(senderId) === String(userId)) {
                return true;
            }
            if (currentUserRole !== "ADMIN") {
                return false;
            }
            const senderMember = members.find(
                (m) => String(m?.user?._id || m?.user?.id || m?.user) === String(senderId)
            );
            const senderRole = String(senderMember?.role || "").toUpperCase();
            return senderRole === "MEMBER";
        },
        [currentUserRole, getMessageSenderId, members, userId]
    );

    const startEditingMessage = useCallback((msg: Record<string, unknown>) => {
        setEditingMessageId(String(msg._id));
        setEditDraft(typeof msg.content === "string" ? msg.content : "");
    }, []);

    const cancelEditingMessage = useCallback(() => {
        setEditingMessageId(null);
        setEditDraft("");
    }, []);

    const handleSaveEdit = useCallback(async () => {
        if (!editingMessageId || isSavingEdit) return;
        const targetMsg = messagesRef.current.find(
            (m) => String(m._id) === editingMessageId
        );
        if (!targetMsg) return;

        const trimmed = editDraft.trim();
        const hasAttachments =
            Array.isArray(targetMsg.attachments) && targetMsg.attachments.length > 0;
        if (!trimmed && !hasAttachments) {
            showToast("Message cannot be empty.", "error");
            return;
        }

        const prevContent = targetMsg.content;
        const prevIsEdited = Boolean(targetMsg.isEdited);
        const prevEditedAt = targetMsg.editedAt;

        if (trimmed === String(prevContent || "").trim()) {
            cancelEditingMessage();
            return;
        }

        setIsSavingEdit(true);
        const optimisticEditedAt = new Date().toISOString();

        // Update UI immediately on confirm click and persist to server
        setMessages((prev) =>
            prev.map((m) =>
                String(m._id) !== editingMessageId
                    ? m
                    : {
                          ...m,
                          content: trimmed,
                          isEdited: true,
                          editedAt: optimisticEditedAt,
                      }
            )
        );
        cancelEditingMessage();

        try {
            const res = await fetch("/api/message/edit", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    messageId: String(targetMsg._id),
                    content: trimmed,
                }),
            });
            const parsed = await readApiResponse<{
                content?: string;
                isEdited?: boolean;
                editedAt?: string;
            }>(res);

            if (!parsed.ok) {
                setMessages((prev) =>
                    prev.map((m) =>
                        String(m._id) !== String(targetMsg._id)
                            ? m
                            : {
                                  ...m,
                                  content: prevContent,
                                  isEdited: prevIsEdited,
                                  editedAt: prevEditedAt,
                              }
                    )
                );
                showToast(parsed.errorMessage || "Failed to edit message.", "error");
                return;
            }

            if (parsed.data) {
                setMessages((prev) =>
                    prev.map((m) =>
                        String(m._id) !== String(targetMsg._id)
                            ? m
                            : {
                                  ...m,
                                  content: parsed.data!.content ?? trimmed,
                                  isEdited: parsed.data!.isEdited ?? true,
                                  editedAt: parsed.data!.editedAt ?? optimisticEditedAt,
                              }
                    )
                );
            }
        } catch {
            setMessages((prev) =>
                prev.map((m) =>
                    String(m._id) !== String(targetMsg._id)
                        ? m
                        : {
                              ...m,
                              content: prevContent,
                              isEdited: prevIsEdited,
                              editedAt: prevEditedAt,
                          }
                )
            );
            showToast("Network error while editing message.", "error");
        } finally {
            setIsSavingEdit(false);
        }
    }, [cancelEditingMessage, editDraft, editingMessageId, isSavingEdit, showToast]);

    const handleConfirmDelete = useCallback(async () => {
        if (!deleteConfirmMessage || isDeletingMessage) return;
        const targetId = String(deleteConfirmMessage._id);
        setIsDeletingMessage(true);

        try {
            const res = await fetch("/api/message/delete", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messageId: targetId }),
            });
            const parsed = await readApiResponse<{
                deletedAt?: string;
                deletedByUsername?: string;
            }>(res);

            if (!parsed.ok) {
                showToast(
                    parsed.errorMessage || "Failed to delete message.",
                    "error"
                );
                return;
            }

            const deleterName =
                parsed.data?.deletedByUsername || username || "You";
            const deletedAt =
                parsed.data?.deletedAt || new Date().toISOString();

            setMessages((prev) =>
                prev.map((m) =>
                    String(m._id) !== targetId
                        ? m
                        : {
                              ...m,
                              content: "",
                              attachments: [],
                              reactions: [],
                              isEdited: false,
                              editedAt: null,
                              isDeleted: true,
                              deletedAt,
                              deletedByUsername: deleterName,
                          }
                )
            );
            setEditingMessageId((prev) => (prev === targetId ? null : prev));
            setDeleteConfirmMessage(null);
        } catch {
            showToast("Network error while deleting message.", "error");
        } finally {
            setIsDeletingMessage(false);
        }
    }, [deleteConfirmMessage, isDeletingMessage, showToast, username]);

    // 🔥 Create task from message
    const handleCreateTask = async () => {
        if (!selectedMessage || !channel) return;
        try {
            const res = await fetch("/api/task/create", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: selectedMessage.content,
                    workspaceId: channel.workspace,
                    channelId: channel._id,
                    priority: selectedMessage.priority,
                    linkedMessage: selectedMessage?._id,
                    assignee: assignee || undefined,
                }),
            });
            const parsed = await readApiResponse(res);
            if (!parsed.ok) {
                showToast(parsed.errorMessage || "Failed to create task", "error");
                return;
            }
            showToast("Task created successfully!", "success");
            setShowTaskModal(false);
        } catch {
            showToast("Network error while creating task", "error");
        }
    };

    // 🔥 Handle reactions (instant optimistic + single atomic server update)
    const handleReaction = useCallback(
        async (messageId: string, emoji: string) => {
            if (!userId) return;

            const normalizedMessageId = String(messageId);
            const currentUserId = String(userId);
            const targetMsg = messagesRef.current.find(
                (m) => String(m._id) === normalizedMessageId
            );
            const previousReactions = Array.isArray(targetMsg?.reactions)
                ? targetMsg.reactions
                : [];

            const nextSeq =
                (latestReactionSeqRef.current.get(normalizedMessageId) || 0) + 1;
            latestReactionSeqRef.current.set(normalizedMessageId, nextSeq);

            const optimisticReactions = computeOptimisticReactions(
                previousReactions,
                currentUserId,
                emoji
            );

            const didAddEmoji = optimisticReactions.some(
                (r) => r.emoji === emoji && r.users.includes(currentUserId)
            );

            if (didAddEmoji) {
                setRecentReactions((prev) => {
                    const updated = [emoji, ...prev.filter((item) => item !== emoji)].slice(0, 6);
                    try {
                        window.localStorage.setItem(
                            RECENT_REACTIONS_STORAGE_KEY,
                            JSON.stringify(updated)
                        );
                    } catch {
                        // Ignore storage errors
                    }
                    return updated;
                });
            }

            setMessages((prev) =>
                prev.map((m) =>
                    String(m._id) !== normalizedMessageId
                        ? m
                        : { ...m, reactions: optimisticReactions }
                )
            );

            try {
                const reactRes = await fetch("/api/message/react", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        messageId: normalizedMessageId,
                        emoji,
                    }),
                });
                const reactParsed = await readApiResponse<{
                    reactions?: Array<{ emoji: string; users: string[] }>;
                }>(reactRes);

                if (latestReactionSeqRef.current.get(normalizedMessageId) !== nextSeq) {
                    return;
                }

                if (!reactParsed.ok) {
                    setMessages((prev) =>
                        prev.map((m) =>
                            String(m._id) !== normalizedMessageId
                                ? m
                                : { ...m, reactions: previousReactions }
                        )
                    );
                    showToast(
                        reactParsed.errorMessage || "Failed to update reaction",
                        "error"
                    );
                    return;
                }

                if (Array.isArray(reactParsed.data?.reactions)) {
                    setMessages((prev) =>
                        prev.map((m) =>
                            String(m._id) !== normalizedMessageId
                                ? m
                                : { ...m, reactions: reactParsed.data!.reactions }
                        )
                    );
                }
            } catch (err) {
                console.error("REACTION ERROR:", err);
                if (latestReactionSeqRef.current.get(normalizedMessageId) === nextSeq) {
                    setMessages((prev) =>
                        prev.map((m) =>
                            String(m._id) !== normalizedMessageId
                                ? m
                                : { ...m, reactions: previousReactions }
                        )
                    );
                    showToast("Network error while updating reaction", "error");
                }
            }
        },
        [showToast, userId]
    );

    const openEmojiPicker = useCallback(
        (messageId: string, anchorEl: HTMLElement) => {
            const rect = anchorEl.getBoundingClientRect();
            setEmojiPickerTarget((prev) =>
                prev?.mode === "reaction" && prev.messageId === messageId
                    ? null
                    : {
                          mode: "reaction",
                          messageId,
                          anchorRect: {
                              top: rect.top,
                              left: rect.left,
                              right: rect.right,
                              bottom: rect.bottom,
                          },
                      }
            );
        },
        []
    );

    const openComposerEmojiPicker = useCallback((anchorEl: HTMLElement) => {
        const rect = anchorEl.getBoundingClientRect();
        setEmojiPickerTarget((prev) =>
            prev?.mode === "composer"
                ? null
                : {
                      mode: "composer",
                      anchorRect: {
                          top: rect.top,
                          left: rect.left,
                          right: rect.right,
                          bottom: rect.bottom,
                      },
                  }
        );
    }, []);

    const insertEmojiAtCursor = useCallback(
        (emoji: string) => {
            const input = messageInputRef.current;
            if (!input) {
                setContent((prev) => prev + emoji);
                return;
            }

            const start = input.selectionStart ?? content.length;
            const end = input.selectionEnd ?? content.length;

            setContent((prev) => {
                const safeStart = Math.min(start, prev.length);
                const safeEnd = Math.min(end, prev.length);
                return prev.slice(0, safeStart) + emoji + prev.slice(safeEnd);
            });

            requestAnimationFrame(() => {
                const nextPos = start + emoji.length;
                input.focus();
                input.setSelectionRange(nextPos, nextPos);
            });
        },
        [content.length]
    );

    const dispatchMessageSend = useCallback(
        async ({
            outgoingContent,
            outgoingAttachments,
            targetChannelId,
            targetWorkspaceId,
            clientTempId,
        }: {
            outgoingContent: string;
            outgoingAttachments: Attachment[];
            targetChannelId: string;
            targetWorkspaceId: string;
            clientTempId: string;
        }) => {
            const updateTargetMessages = (
                updater: (list: Record<string, unknown>[]) => Record<string, unknown>[]
            ) => {
                if (activeChannelIdRef.current === targetChannelId) {
                    setMessages(updater);
                }

                const cached = getCachedChannel(targetChannelId);
                if (cached) {
                    setCachedChannel(targetChannelId, {
                        ...cached,
                        messages: updater(cached.messages),
                        cachedAt: Date.now(),
                    });
                }
            };

            try {
                const res = await fetch("/api/message/send", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        content: outgoingContent,
                        channelId: targetChannelId,
                        workspaceId: targetWorkspaceId,
                        attachments: outgoingAttachments.map(
                            ({ key, thumbnailKey, type, name, size }) => ({
                                key,
                                ...(thumbnailKey ? { thumbnailKey } : {}),
                                type,
                                name,
                                size,
                            })
                        ),
                        clientTempId,
                    }),
                });
                const parsed = await readApiResponse<{ data?: Record<string, unknown> }>(res);

                if (parsed.ok && parsed.data?.data) {
                    updateTargetMessages((prev) =>
                        mergeServerMessage(prev, parsed.data!.data as Record<string, unknown>, clientTempId)
                    );
                } else {
                    const errMsg = parsed.errorMessage || "Failed to send message";
                    updateTargetMessages((prev) =>
                        prev.map((m) =>
                            m.clientTempId === clientTempId || String(m._id) === clientTempId
                                ? { ...m, optimisticStatus: "failed", errorMessage: errMsg }
                                : m
                        )
                    );
                    showToast(errMsg, "error");
                }
            } catch {
                const errMsg = "Network error while sending message";
                updateTargetMessages((prev) =>
                    prev.map((m) =>
                        m.clientTempId === clientTempId || String(m._id) === clientTempId
                            ? { ...m, optimisticStatus: "failed", errorMessage: errMsg }
                            : m
                    )
                );
                showToast(errMsg, "error");
            }
        },
        [getCachedChannel, setCachedChannel, showToast]
    );

    // ✉️ Send message (optimistic + instant composer reset)
    const handleSend = async () => {
        if (isSystemChannel || uploading) return;
        const trimmedContent = content.trim();
        if (!trimmedContent && attachments.length === 0) return;

        const targetChannelId = String(channel._id);
        const targetWorkspaceId = String(channel.workspace);
        const outgoingAttachments = [...attachments];
        const clientTempId =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? `temp-${crypto.randomUUID()}`
                : `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;

        const sessionUser = session?.user as
            | {
                  username?: string | null;
                  email?: string | null;
                  avatar?: string | null;
                  image?: string | null;
              }
            | undefined;

        const optimisticMsg = {
            _id: clientTempId,
            clientTempId,
            content: trimmedContent,
            attachments: outgoingAttachments,
            reactions: [],
            channel: targetChannelId,
            sender: {
                _id: userId,
                username: username || sessionUser?.username || "You",
                email: sessionUser?.email || "",
                avatar: sessionUser?.avatar || sessionUser?.image || "",
            },
            type: "user",
            createdAt: new Date().toISOString(),
            optimisticStatus: "sending",
        };

        if (typingTimeout.current) {
            clearTimeout(typingTimeout.current);
            typingTimeout.current = null;
        }
        lastTypingEmitRef.current = 0;
        if (userId && username) {
            socket.emit("typing_stop", {
                channelId: targetChannelId,
                user: { id: userId, username },
            });
        }

        setMessages((prev) => [...prev, optimisticMsg]);
        setSeenUsers(new Set());
        setContent("");
        setAttachments([]);
        setShowMentions(false);
        if (fileInputRef.current) fileInputRef.current.value = "";

        requestAnimationFrame(() => {
            scrollToBottom("smooth");
        });

        void dispatchMessageSend({
            outgoingContent: trimmedContent,
            outgoingAttachments,
            targetChannelId,
            targetWorkspaceId,
            clientTempId,
        });
    };

    const handleRetrySend = useCallback((failedMsg: Record<string, unknown>) => {
        const clientTempId = String(failedMsg.clientTempId || failedMsg._id || "");
        if (!clientTempId) return;

        const targetChannelId = String(failedMsg.channel || channel._id);
        const targetWorkspaceId = String(channel.workspace);
        const outgoingContent = String(failedMsg.content || "");
        const outgoingAttachments = Array.isArray(failedMsg.attachments)
            ? (failedMsg.attachments as Attachment[])
            : [];

        setMessages((prev) =>
            prev.map((m) =>
                m.clientTempId === clientTempId || String(m._id) === clientTempId
                    ? { ...m, optimisticStatus: "sending", errorMessage: undefined }
                    : m
            )
        );

        void dispatchMessageSend({
            outgoingContent,
            outgoingAttachments,
            targetChannelId,
            targetWorkspaceId,
            clientTempId,
        });
    }, [channel._id, channel.workspace, dispatchMessageSend]);

    const handleDismissFailed = useCallback((clientTempId: string) => {
        setMessages((prev) =>
            prev.filter((m) => m.clientTempId !== clientTempId && String(m._id) !== clientTempId)
        );
    }, []);

    const handleTyping = (
        e: React.ChangeEvent<
            HTMLInputElement | HTMLTextAreaElement
        >
    ) => {

        const value = e.target.value;

        setContent(value);

        // ===================================
        // 🔥 MENTION DETECTION
        // ===================================

        const cursorPos =
            e.target.selectionStart ?? value.length;

        const textBeforeCursor =
            value.slice(0, cursorPos);

        const mentionMatch =
            textBeforeCursor.match(
                /@([a-zA-Z0-9_]*)$/
            );

        if (mentionMatch) {

            const query =
                mentionMatch[1].toLowerCase();

            setMentionQuery(query);

            const specialSuggestions: any[] = [];

            if ("all".startsWith(query) || "all".includes(query)) {
                specialSuggestions.push({
                    kind: "special",
                    key: "special-all",
                    tag: "all",
                    label: "@all",
                    description: "Notify everyone in this workspace",
                    roleTag: "EVERYONE",
                });
            }

            if ("admin".startsWith(query) || "admin".includes(query)) {
                specialSuggestions.push({
                    kind: "special",
                    key: "special-admin",
                    tag: "admin",
                    label: "@admin",
                    description: "Notify workspace admins",
                    roleTag: "ADMINS",
                });
            }

            const memberSuggestions: any[] = members
                .filter((m) =>
                    m.user?.username
                        ?.toLowerCase()
                        .includes(query)
                )
                .map((m) => ({
                    kind: "member",
                    key: m.user?._id || m.user?.username,
                    tag: m.user?.username || "",
                    member: m,
                }));

            const combined = [
                ...specialSuggestions,
                ...memberSuggestions,
            ];

            setFilteredMentions(combined);

            setShowMentions(
                combined.length > 0
            );

            setMentionIndex(0);

        } else {

            setShowMentions(false);

        }

        // ===================================
        // 🔥 SOCKET TYPING
        // ===================================

        if (!userId || !username)
            return;

        const now = Date.now();
        if (now - lastTypingEmitRef.current >= TYPING_EMIT_THROTTLE_MS) {
            lastTypingEmitRef.current = now;
            socket.emit(
                "typing_start",
                {
                    channelId: channel._id,
                    user: {
                        id: userId,
                        username,
                    },
                }
            );
        }

        if (typingTimeout.current)
            clearTimeout(
                typingTimeout.current
            );

        typingTimeout.current =
            setTimeout(() => {

                lastTypingEmitRef.current = 0;
                socket.emit(
                    "typing_stop",
                    {
                        channelId: channel._id,
                        user: {
                            id: userId,
                            username,
                        },
                    }
                );

            }, 1500);

    };

    const selectMention = (
        tag: string
    ) => {

        const newContent =
            content.replace(
                /@([a-zA-Z0-9_]*)$/,
                `@${tag} `
            );

        setContent(newContent);

        setShowMentions(false);

    };


    const getReactionUsernames = useCallback((userIds: any[]) => {
        if (!userIds || userIds.length === 0) return [];
        const usernames = userIds.map((id: any) => {
            const uId = typeof id === "object" ? id._id || id.id : id;
            if (String(uId) === String(userId)) return "You";
            const member = members.find((m) => String(m.user._id) === String(uId));
            return member?.user?.username || "Someone";
        });
        return usernames;
    }, [members, userId]);

    const formatJoinedDate = (date?: string) => {
        if (!date) return "";

        return new Date(date).toLocaleDateString(undefined, {
            month: "short",
            year: "numeric",
        });
    };

    const openMentionProfile = useCallback((
        member: any,
        element: HTMLElement
    ) => {
        if (mentionHoverTimeout.current) {
            clearTimeout(mentionHoverTimeout.current);
        }

        const bubble =
            element.closest("[data-message-bubble]") as HTMLElement | null;
        const rect = (bubble || element).getBoundingClientRect();
        const cardWidth = 320;
        const viewportPadding = 12;
        const gap = 10;
        const left = Math.min(
            Math.max(
                rect.left + rect.width / 2 - cardWidth / 2,
                viewportPadding
            ),
            window.innerWidth - cardWidth - viewportPadding
        );
        const spaceAbove = rect.top - gap - viewportPadding;
        const spaceBelow = window.innerHeight - rect.bottom - gap - viewportPadding;
        const hasSpaceAbove = spaceAbove >= 220 || spaceAbove >= spaceBelow;

        setHoveredMention({
            member,
            left,
            top: hasSpaceAbove ? undefined : rect.bottom + gap,
            bottom: hasSpaceAbove
                ? window.innerHeight - rect.top + gap
                : undefined,
            maxHeight: Math.max(
                180,
                hasSpaceAbove ? spaceAbove : spaceBelow
            ),
            placement: hasSpaceAbove ? "top" : "bottom",
        });
    }, []);

    const closeMentionProfile = useCallback(() => {
        if (mentionHoverTimeout.current) {
            clearTimeout(mentionHoverTimeout.current);
        }

        mentionHoverTimeout.current = setTimeout(() => {
            setHoveredMention(null);
        }, 120);
    }, []);

    const keepMentionProfileOpen = () => {
        if (mentionHoverTimeout.current) {
            clearTimeout(mentionHoverTimeout.current);
        }
    };

    const renderMessageContent = useCallback((msgText: string) => {
        if (!msgText) return null;

        const parts = msgText.split(/(@[a-zA-Z0-9_]+)/g);

        return parts.map((part, index) => {
            if (part.startsWith('@')) {
                const lower = part.toLowerCase();

                if (lower === "@all") {
                    return (
                        <span
                            key={index}
                            className="inline-flex items-center gap-1 font-semibold rounded-md px-1.5 py-0.5 bg-indigo-500/25 text-indigo-300 border border-indigo-500/40 text-xs sm:text-sm tracking-wide shadow-sm align-baseline select-none"
                            title="Workspace broadcast to all members"
                        >
                            <Users size={12} className="shrink-0 text-indigo-400" />
                            @all
                        </span>
                    );
                }

                if (lower === "@admin") {
                    return (
                        <span
                            key={index}
                            className="inline-flex items-center gap-1 font-semibold rounded-md px-1.5 py-0.5 bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs sm:text-sm tracking-wide shadow-sm align-baseline select-none"
                            title="Workspace broadcast to admins"
                        >
                            <BadgeCheck size={12} className="shrink-0 text-amber-400" />
                            @admin
                        </span>
                    );
                }

                const mentionedUsername = part.substring(1);
                const mentionedMember = members.find(
                    (member) =>
                        member.user?.username?.toLowerCase() ===
                        mentionedUsername.toLowerCase()
                );
                const isCurrentUserMention =
                    mentionedUsername.toLowerCase() === username?.toLowerCase();

                if (!mentionedMember) {
                    return (
                        <span
                            key={index}
                            className={`font-medium rounded px-1 py-0.5 ${isCurrentUserMention
                                ? "text-yellow-300"
                                : "text-indigo-400"
                                }`}
                        >
                            {part}
                        </span>
                    );
                }

                return (
                    <span
                        key={index}
                        className="inline-flex align-baseline"
                    >
                        <span
                            onMouseEnter={(event) =>
                                openMentionProfile(
                                    mentionedMember,
                                    event.currentTarget
                                )
                            }
                            onMouseLeave={closeMentionProfile}
                            onFocus={(event) =>
                                openMentionProfile(
                                    mentionedMember,
                                    event.currentTarget
                                )
                            }
                            onBlur={closeMentionProfile}
                            tabIndex={0}
                            className={`font-medium rounded px-1 py-0.5 cursor-default transition-colors ${isCurrentUserMention
                                ? "text-yellow-300"
                                : "text-indigo-400 hover:bg-indigo-500/20 cursor-pointer"
                                }`}
                        >
                            {part}
                        </span>
                    </span>
                );
            }
            return <Fragment key={index}>{part}</Fragment>;
        });
    }, [members, username, openMentionProfile, closeMentionProfile]);

    const renderedMessagesFeed = useMemo(() => {
        return messages.map((msg, index) => {
            const isOwnMessage = msg.sender?._id === userId || msg.sender === userId;
            const isDeleted = Boolean(msg.isDeleted);
            const showSeen =
                !isDeleted &&
                index === messages.length - 1 &&
                seenUsers.size > 0 &&
                isOwnMessage;
            const showUnreadBanner = firstUnreadId === msg._id;
            const hasReactions = !isDeleted && msg.reactions?.length > 0;
            const allowEdit = canEditMessage(msg);
            const allowDelete = canDeleteMessage(msg);
            const isEditingThis = editingMessageId === String(msg._id);

            if (msg.type === "system" || msg.type === "task_activity") {
                return (
                    <div key={msg._id} className="flex items-center gap-3 my-2">
                        <div className="flex-1 h-px bg-gradient-to-r from-transparent via-gray-700 to-transparent" />
                        <div className="text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-900/50 px-3 py-1 rounded-full border border-gray-800">
                            {msg.content}
                        </div>
                        <div className="flex-1 h-px bg-gradient-to-r from-transparent via-gray-700 to-transparent" />
                    </div>
                );
            }

            return (
                <Fragment key={msg.clientTempId || msg._id}>
                    {showUnreadBanner && (
                        <div className="flex items-center gap-3 my-2">
                            <div className="flex-1 h-px bg-gradient-to-r from-transparent via-red-500/70 to-transparent" />
                            <div className="text-xs font-medium text-red-400 uppercase tracking-wider bg-red-900/50 px-3 py-1 rounded-full border border-red-800">
                                New Messages
                            </div>
                            <div className="flex-1 h-px bg-gradient-to-r from-transparent via-red-500/70 to-transparent" />
                        </div>
                    )}
                    <div
                        id={`msg-${msg._id}`}
                        className={`flex relative w-full gap-2.5 ${isOwnMessage ? "justify-end" : "justify-start"
                            }`}
                    >
                        {!isOwnMessage && (
                            <div className="flex-shrink-0 mt-0.5">
                                {msg.sender?.avatar ? (
                                    <img src={msg.sender.avatar} alt="avatar" className="w-8 h-8 rounded-full object-cover shadow-sm border border-gray-700/50" />
                                ) : (
                                    <div className="w-8 h-8 rounded-full bg-gray-800 text-gray-400 flex items-center justify-center text-[11px] font-bold border border-gray-700">
                                        {msg.sender?.username?.[0]?.toUpperCase() || "?"}
                                    </div>
                                )}
                            </div>
                        )}

                        <div
                            className={`group relative w-fit max-w-[85%] md:max-w-[75%] transition-all duration-300 ${hasReactions ? "mb-4" : ""} ${activeHighlight === msg._id
                                ? "ring-2 ring-yellow-500/50 shadow-lg shadow-yellow-500/10 scale-[1.02]"
                                : ""
                                }`}
                        >
                            <div
                                data-message-bubble
                                className={`rounded-2xl px-4 py-2.5 ${
                                    isDeleted
                                        ? "bg-gray-900/60 border border-gray-800/80 text-gray-400"
                                        : isOwnMessage
                                            ? "bg-indigo-600/20 border border-indigo-500/30 text-gray-200"
                                            : "bg-gray-800/80 border border-gray-700 text-gray-200"
                                }`}
                            >
                                {!isDeleted && (!isOwnMessage || msg.isEdited) && (
                                    <div className={`flex items-center justify-between gap-2 ${!isOwnMessage || msg.isEdited ? "mb-1" : ""}`}>
                                        {!isOwnMessage ? (
                                            <p className="text-xs font-medium text-indigo-400">
                                                {msg.sender?.username ?? "Unknown"}
                                            </p>
                                        ) : (
                                            <span />
                                        )}
                                        {msg.isEdited && (
                                            <span
                                                className="text-[10px] font-medium uppercase tracking-wider text-gray-400/85 select-none"
                                                title={
                                                    msg.editedAt
                                                        ? `Edited ${new Date(msg.editedAt).toLocaleString()}`
                                                        : "Edited"
                                                }
                                            >
                                                edited
                                            </span>
                                        )}
                                    </div>
                                )}

                                {isDeleted ? (
                                    <div className="flex items-center gap-2 text-xs italic text-gray-400/90 py-0.5">
                                        <Trash2 size={13} className="shrink-0 text-gray-500" />
                                        <span>
                                            This message was deleted by{" "}
                                            <span className="font-medium text-gray-300 not-italic">
                                                {msg.deletedByUsername || "Someone"}
                                            </span>
                                        </span>
                                    </div>
                                ) : isEditingThis ? (
                                    <div className="min-w-[220px] sm:min-w-[280px] space-y-2">
                                        <textarea
                                            value={editDraft}
                                            onChange={(e) => setEditDraft(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" && !e.shiftKey) {
                                                    e.preventDefault();
                                                    void handleSaveEdit();
                                                } else if (e.key === "Escape") {
                                                    e.preventDefault();
                                                    cancelEditingMessage();
                                                }
                                            }}
                                            rows={2}
                                            autoFocus
                                            className="w-full rounded-xl bg-gray-900/90 border border-indigo-500/40 px-3 py-2 text-sm text-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-none"
                                        />
                                        <div className="flex items-center justify-end gap-2">
                                            <button
                                                type="button"
                                                onClick={cancelEditingMessage}
                                                className="rounded-lg px-2.5 py-1 text-xs font-medium text-gray-400 hover:bg-gray-800 hover:text-gray-200 transition-colors cursor-pointer"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isSavingEdit}
                                                onClick={() => void handleSaveEdit()}
                                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-1 text-xs font-semibold text-white transition-colors cursor-pointer"
                                            >
                                                <Check size={12} />
                                                Edit
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-sm whitespace-pre-wrap break-words">{renderMessageContent(msg.content)}</p>
                                )}

                                {!isDeleted && msg.attachments?.length > 0 && (
                                    <div className="mt-3 space-y-2">
                                        {msg.attachments.map((att: any, i: number) => {
                                            if (att.type?.startsWith("image")) {
                                                return (
                                                    <img
                                                        key={i}
                                                        src={att.thumbnailUrl || att.url}
                                                        alt={att.name || "attachment"}
                                                        loading="lazy"
                                                        decoding="async"
                                                        onClick={() =>
                                                            setLightboxMedia({
                                                                url: att.url,
                                                                type: "image",
                                                                name: att.name,
                                                            })
                                                        }
                                                        className="max-w-[240px] sm:max-w-[320px] max-h-[240px] sm:max-h-[320px] object-contain rounded-lg border border-gray-700 cursor-pointer hover:opacity-90 transition-opacity shadow-sm"
                                                    />
                                                );
                                            }
                                            if (att.type?.startsWith("video")) {
                                                return (
                                                    <button
                                                        key={i}
                                                        type="button"
                                                        onClick={() =>
                                                            setLightboxMedia({
                                                                url: att.url,
                                                                type: "video",
                                                                name: att.name,
                                                            })
                                                        }
                                                        className="group/vid relative block w-[240px] sm:w-[300px] aspect-video overflow-hidden rounded-lg border border-gray-700 bg-gray-900/90 text-left cursor-pointer hover:border-indigo-500/50 transition-all shadow-sm"
                                                        title={att.name || "Play video in full view"}
                                                    >
                                                        {att.thumbnailUrl ? (
                                                            <img
                                                                src={att.thumbnailUrl}
                                                                alt={att.name || "video preview"}
                                                                loading="lazy"
                                                                decoding="async"
                                                                className="h-full w-full object-cover opacity-85 group-hover/vid:opacity-100 group-hover/vid:scale-[1.02] transition-all duration-300"
                                                            />
                                                        ) : (
                                                            <div
                                                                className="h-full w-full flex flex-col items-center justify-center px-4 text-center"
                                                                style={{
                                                                    background:
                                                                        "radial-gradient(circle at 50% 45%, rgba(99,102,241,0.18), rgba(15,23,42,0.95) 75%)",
                                                                }}
                                                            >
                                                                <span className="mt-10 text-xs text-gray-300 truncate max-w-full">
                                                                    {att.name || "Video attachment"}
                                                                </span>
                                                            </div>
                                                        )}
                                                        <div className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover/vid:bg-black/15 transition-colors">
                                                            <div className="w-11 h-11 rounded-full bg-black/65 border border-white/25 backdrop-blur-md flex items-center justify-center text-white shadow-lg group-hover/vid:scale-110 transition-transform">
                                                                <Play size={18} className="ml-0.5 fill-white" />
                                                            </div>
                                                        </div>
                                                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
                                                            <span className="truncate rounded bg-black/65 px-2 py-0.5 text-[10px] font-medium text-gray-200 backdrop-blur-sm">
                                                                {att.name || "Video"}
                                                            </span>
                                                            {att.size ? (
                                                                <span className="shrink-0 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-gray-300 backdrop-blur-sm">
                                                                    {formatFileSize(att.size)}
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                    </button>
                                                );
                                            }
                                            return (
                                                <a
                                                    key={i}
                                                    href={att.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-2 p-2 bg-gray-900/50 rounded-lg border border-gray-700 text-indigo-400 hover:text-indigo-300 transition-colors"
                                                >
                                                    <File size={14} />
                                                    <span className="text-sm truncate">{att.name}</span>
                                                </a>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {hasReactions && (
                                <div
                                    onMouseEnter={() => setHoveringReactionDetails(true)}
                                    onMouseLeave={() => setHoveringReactionDetails(false)}
                                    className="absolute -bottom-4 left-3 z-20 flex items-center rounded-full border border-gray-800/90 bg-gray-900 px-1.5 py-0.5 shadow-[0_2px_6px_rgba(0,0,0,0.35)]"
                                >
                                    {msg.reactions.map((reaction: any, rIndex: number) => {
                                        const reacted =
                                            reaction.users?.some(
                                                (id: any) =>
                                                    String(typeof id === "object" ? id._id || id.id : id) === String(userId)
                                            );

                                        return (
                                            <div key={rIndex} className="relative group/reaction">
                                                <button
                                                    onClick={() =>
                                                        handleReaction(
                                                            msg._id,
                                                            reaction.emoji
                                                        )
                                                    }
                                                    className={`flex h-5 min-w-5 items-center justify-center gap-1 rounded-full px-0.5 text-[12px] transition-colors ${reacted
                                                        ? "text-white"
                                                        : "text-gray-100"
                                                        }`}
                                                >
                                                    <span className="leading-none">{reaction.emoji}</span>
                                                    {reaction.users?.length > 1 && (
                                                        <span className="pl-0.5 pr-0.5 text-[10px] font-semibold leading-none text-gray-300">
                                                            {reaction.users.length}
                                                        </span>
                                                    )}
                                                </button>

                                                <div className="absolute left-1/2 top-full z-[100] mt-1.5 flex -translate-x-1/2 flex-col gap-1 rounded-md border border-gray-700/50 bg-gray-800/95 px-3 py-2 text-[11px] text-gray-200 opacity-0 shadow-xl backdrop-blur-sm transition-all duration-200 pointer-events-none group-hover/reaction:opacity-100 whitespace-nowrap">
                                                    {getReactionUsernames(reaction.users).map((uname: string, idx: number) => (
                                                        <div key={idx} className="flex items-center justify-between gap-3">
                                                            <span className="font-medium text-gray-300">{uname}</span>
                                                            <span>{reaction.emoji}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        );
                                    })}
                                    <button
                                        type="button"
                                        onClick={(e) => openEmojiPicker(String(msg._id), e.currentTarget)}
                                        className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full text-gray-400 hover:bg-gray-800 hover:text-gray-100 transition-colors cursor-pointer"
                                        title="Add reaction"
                                    >
                                        <Plus size={12} />
                                    </button>
                                </div>
                            )}

                            {msg.optimisticStatus === "sending" && (
                                <div className="flex items-center justify-end gap-1 mt-1 text-[11px] text-gray-500">
                                    <Clock size={10} />
                                    <span>Sending...</span>
                                </div>
                            )}

                            {msg.optimisticStatus === "failed" && (
                                <div className="flex items-center justify-end gap-2 mt-1 text-[11px] text-rose-400">
                                    <span className="inline-flex items-center gap-1">
                                        <AlertCircle size={11} />
                                        Failed to send
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => handleRetrySend(msg)}
                                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 transition-colors"
                                    >
                                        <RotateCcw size={10} />
                                        Retry
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDismissFailed(String(msg.clientTempId || msg._id))}
                                        className="text-gray-400 hover:text-gray-200 transition-colors"
                                    >
                                        Dismiss
                                    </button>
                                </div>
                            )}

                            {showSeen && !msg.optimisticStatus && (
                                <div className="flex items-center justify-end gap-1 mt-1 text-xs text-gray-500">
                                    <CheckCheck size={12} className="text-green-500" />
                                    <span>Seen by {seenUsers.size}</span>
                                </div>
                            )}

                            {!msg.optimisticStatus && !isDeleted && !isEditingThis && (
                                <div
                                    className={`absolute -top-4 ${isOwnMessage ? "right-2" : "left-2"} transition-all duration-200 flex items-center z-10 ${hoveredMention || hoveringReactionDetails
                                        ? "opacity-0 pointer-events-none translate-y-2"
                                        : emojiPickerTarget?.mode === "reaction" &&
                                            emojiPickerTarget.messageId === String(msg._id)
                                            ? "opacity-100 translate-y-0"
                                            : "opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0"
                                        }`}
                                >
                                    <div className="flex items-center bg-gray-800 border border-gray-700 rounded-lg shadow-xl overflow-hidden">
                                        <div className="flex items-center px-1">
                                            {quickReactionEmojis.map((emoji) => (
                                                <button
                                                    key={emoji}
                                                    type="button"
                                                    onClick={() => handleReaction(msg._id, emoji)}
                                                    className="w-7 h-7 rounded hover:bg-gray-700 flex items-center justify-center text-sm transition-colors cursor-pointer"
                                                >
                                                    {emoji}
                                                </button>
                                            ))}
                                            <button
                                                type="button"
                                                onClick={(e) => openEmojiPicker(String(msg._id), e.currentTarget)}
                                                className="w-7 h-7 rounded hover:bg-gray-700 text-gray-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                                                title="More emojis"
                                            >
                                                <Smile size={14} />
                                            </button>
                                        </div>

                                        <div className="w-px h-4 bg-gray-700 mx-1" />

                                        <button
                                            type="button"
                                            onClick={() => openTaskModal(msg)}
                                            className="text-gray-300 hover:text-white hover:bg-gray-700 px-3 h-8 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                                            title="Convert to Task"
                                        >
                                            <Flag size={12} />
                                            Task
                                        </button>

                                        {allowEdit && (
                                            <>
                                                <div className="w-px h-4 bg-gray-700" />
                                                <button
                                                    type="button"
                                                    onClick={() => startEditingMessage(msg)}
                                                    className="text-gray-300 hover:text-white hover:bg-gray-700 px-2.5 h-8 text-xs flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                                                    title="Edit message"
                                                >
                                                    <Pencil size={12} />
                                                    Edit
                                                </button>
                                            </>
                                        )}

                                        {allowDelete && (
                                            <>
                                                <div className="w-px h-4 bg-gray-700" />
                                                <button
                                                    type="button"
                                                    onClick={() => setDeleteConfirmMessage(msg)}
                                                    className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 px-2.5 h-8 text-xs flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                                                    title="Delete message"
                                                >
                                                    <Trash2 size={12} />
                                                    Delete
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {isOwnMessage && (
                            <div className="flex-shrink-0 mt-0.5">
                                {msg.sender?.avatar || (session?.user as any)?.image || (session?.user as any)?.avatar ? (
                                    <img src={msg.sender?.avatar || (session?.user as any)?.image || (session?.user as any)?.avatar} alt="avatar" className="w-8 h-8 rounded-full object-cover shadow-sm border border-indigo-500/30" />
                                ) : (
                                    <div className="w-8 h-8 rounded-full bg-indigo-600/20 text-indigo-300 flex items-center justify-center text-[11px] font-bold border border-indigo-500/30">
                                        {username?.[0]?.toUpperCase() || "?"}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </Fragment>
            );
        });
    }, [
        messages,
        userId,
        username,
        seenUsers,
        firstUnreadId,
        activeHighlight,
        hoveredMention,
        hoveringReactionDetails,
        session,
        renderMessageContent,
        handleReaction,
        openEmojiPicker,
        quickReactionEmojis,
        emojiPickerTarget,
        getReactionUsernames,
        handleRetrySend,
        handleDismissFailed,
        openTaskModal,
        canEditMessage,
        canDeleteMessage,
        editingMessageId,
        editDraft,
        isSavingEdit,
        startEditingMessage,
        cancelEditingMessage,
        handleSaveEdit,
    ]);

    const renderHoveredMentionProfile = () => {
        if (!hoveredMention) return null;

        const mentionedUser = hoveredMention.member.user;
        const displayName = mentionedUser?.displayName || mentionedUser?.username || "Unknown user";
        const initials = displayName
            .slice(0, 2)
            .toUpperCase();
        const roleLabel = String(hoveredMention.member.role || "member").toLowerCase();

        return (
            <motion.div
                key={mentionedUser?._id || mentionedUser?.username}
                initial={{ opacity: 0, y: hoveredMention.placement === "top" ? 8 : -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: hoveredMention.placement === "top" ? 8 : -8, scale: 0.98 }}
                transition={{ duration: 0.15, ease: "easeOut" }}
                onMouseEnter={keepMentionProfileOpen}
                onMouseLeave={closeMentionProfile}
                style={{
                    left: hoveredMention.left,
                    top: hoveredMention.top,
                    bottom: hoveredMention.bottom,
                    maxHeight: hoveredMention.maxHeight,
                }}
                className="fixed z-[3000] w-80 overflow-hidden rounded-2xl border border-gray-700/70 bg-gray-950/95 shadow-2xl shadow-black/60 ring-1 ring-white/10 backdrop-blur-xl"
            >
                <div className="relative h-16 overflow-hidden bg-gray-900">
                    <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/45 via-sky-500/20 to-emerald-400/25" />
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-gray-950 via-gray-950/70 to-transparent" />
                    <div className="absolute right-4 top-4 rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide text-gray-100 backdrop-blur-md">
                        {roleLabel}
                    </div>
                </div>

                <div className="max-h-[calc(100vh-88px)] overflow-y-auto px-4 py-4">
                    <div className="mb-4 flex items-center gap-3">
                        {mentionedUser?.avatar ? (
                            <img
                                src={mentionedUser.avatar}
                                alt={displayName}
                                className="h-14 w-14 shrink-0 rounded-2xl border border-gray-700 object-cover shadow-lg"
                            />
                        ) : (
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-600 text-xl font-semibold text-white shadow-lg">
                                {initials}
                            </div>
                        )}

                        <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                                <h3 className="min-w-0 truncate text-base font-semibold leading-6 text-white">
                                    {displayName}
                                </h3>
                                <BadgeCheck size={15} className="shrink-0 text-indigo-300" />
                            </div>
                            <div className="truncate text-xs leading-5 text-gray-400">
                                @{mentionedUser?.username}
                            </div>
                        </div>
                    </div>

                    <div className="mb-3 rounded-xl border border-gray-800 bg-gray-900/45 px-3 py-2.5">
                        {mentionedUser?.bio ? (
                            <p className="line-clamp-3 text-xs leading-5 text-gray-300">
                                {mentionedUser.bio}
                            </p>
                        ) : (
                            <p className="text-xs leading-5 text-gray-500">
                                No bio added yet.
                            </p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        {mentionedUser?.email && (
                            <div className="flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-xs text-gray-300 transition-colors hover:bg-gray-900/70">
                                <Mail size={14} className="shrink-0 text-gray-500" />
                                <span className="min-w-0 truncate">{mentionedUser.email}</span>
                            </div>
                        )}

                        {mentionedUser?.createdAt && (
                            <div className="flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-xs text-gray-400">
                                <CalendarDays size={14} className="shrink-0 text-gray-500" />
                                <span>Joined {formatJoinedDate(mentionedUser.createdAt)}</span>
                            </div>
                        )}

                        <div className="flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-xs text-gray-400">
                            <User size={14} className="shrink-0 text-gray-500" />
                            <span className="capitalize">
                                Workspace {roleLabel}
                            </span>
                        </div>
                    </div>
                </div>
            </motion.div>
        );
    };

    if (!username) {
        return (
            <div className="flex items-center justify-center h-full bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950">
                <div className="text-center p-8 rounded-2xl bg-gray-900/50 border border-gray-800 backdrop-blur-sm">
                    <Users className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                    <p className="text-gray-400">Please set your username to start chatting.</p>
                </div>
            </div>
        );
    }

    if (!channel || !channel._id) {
        return (
            <div className="flex items-center justify-center h-full bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950">
                <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
            </div>
        );
    }

    return (
        <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDropFiles}
            className="relative flex flex-col h-full bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950"
        >
            {isDraggingOver && !isSystemChannel && (
                <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-400/70 bg-gray-950/85 backdrop-blur-md shadow-2xl">
                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
                        <Paperclip size={26} />
                    </div>
                    <p className="text-base font-semibold text-white">
                        Drop files to attach
                    </p>
                    <p className="mt-1 text-xs text-gray-400">
                        Images, videos, and documents up to 4 MB
                    </p>
                </div>
            )}
            {/* Header */}
            <div className="relative z-50 flex-shrink-0 px-5 py-4 border-b border-gray-800/50 backdrop-blur-sm bg-gray-900/30">
                <div className="flex items-center gap-3">
                    <div className="p-1.5 bg-indigo-500/10 rounded-lg border border-indigo-500/20">
                        <span className="text-indigo-400 font-bold text-lg">#</span>
                    </div>
                    <h2 className="font-semibold text-gray-200 tracking-tight">{channel.name}</h2>
                    <div className="ml-auto">
                        <WorkspacePresence
                            socket={socket}
                            workspaceId={channel.workspace}
                            members={members}
                            currentUserId={userId}
                        />
                    </div>
                </div>
            </div>

            {/* Messages Area */}
            <div className="flex-1 relative min-h-0">
                {loadingMore && !loadingChannelMessages && (
                    <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20">
                        <div className="flex items-center gap-2 rounded-full border border-indigo-500/20 bg-gray-950/90 px-3 py-1.5 backdrop-blur-md shadow-lg">
                            <Loader2 className="w-3.5 h-3.5 text-indigo-300 animate-spin" />
                            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-indigo-200/80">
                                Loading older messages
                            </span>
                        </div>
                    </div>
                )}

                <div
                    ref={messagesContainerRef}
                    style={{ overflowAnchor: "none" }}
                    className="h-full overflow-y-auto overflow-x-hidden px-5 py-4 space-y-4 scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-transparent"
                >

                    {loadingChannelMessages ? (
                        <ChatMessagesSkeleton />
                    ) : (
                        <>
                            {renderedMessagesFeed}
                            <div ref={bottomRef} />
                        </>
                    )}
                </div>

                {/* Context View Escape Pill */}
                {isContextMode && !loadingChannelMessages && (
                    <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
                        <button
                            type="button"
                            onClick={() => {
                                router.replace(`/workspace/${channel.workspace}?channel=${channel._id}`);
                            }}
                            className="pointer-events-auto flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-600/95 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-black/50 backdrop-blur-md transition-all cursor-pointer"
                        >
                            <span>Jump to latest messages</span>
                            <ChevronDown size={14} />
                        </button>
                    </div>
                )}

                {/* Scroll to Bottom Button */}
                {showScrollBottom && !loadingChannelMessages && !isContextMode && (
                    <button
                        onClick={() => scrollToBottom("smooth")}
                        className="absolute bottom-4 right-6 p-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full shadow-lg shadow-black/50 transition-all z-20 group"
                    >
                        <ChevronDown size={20} className="group-hover:translate-y-0.5 transition-transform" />
                    </button>
                )}
            </div>

            {/* Input Area */}
            {isSystemChannel ? (
                <div className="flex-shrink-0 border-t border-gray-800/50 bg-gray-900/30 px-4 py-3 text-center text-xs font-medium text-gray-500 backdrop-blur-sm">
                    Workspace activity is read-only.
                </div>
            ) : (
            <div className="flex-shrink-0 p-4 border-t border-gray-800/50 bg-gray-900/30 backdrop-blur-sm">
                {/* Typing indicator */}
                {typingUsers.length > 0 && (
                    <div className="mb-2 px-1">
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-gray-800/50 rounded-full border border-gray-700/50">
                            <Loader2 size={12} className="text-indigo-400 animate-spin" />
                            <span className="text-xs text-gray-400">
                                {typingUsers.length === 1
                                    ? `${typingUsers[0].username} is typing...`
                                    : `${typingUsers.map((u) => u.username).join(", ")} are typing...`}
                            </span>
                        </div>
                    </div>
                )}

                {/* Attachment previews */}
                {attachments.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-2">
                        {attachments.map((att, idx) => (
                            <div
                                key={idx}
                                className="relative group bg-gray-800/80 border border-gray-700 rounded-lg p-2 flex items-center gap-2"
                            >
                                {att.type === "image" ? (
                                    <ImageIcon size={16} className="text-indigo-400" />
                                ) : att.type === "video" ? (
                                    <File size={16} className="text-indigo-400" />
                                ) : (
                                    <File size={16} className="text-gray-400" />
                                )}
                                <span className="text-xs text-gray-300 max-w-[150px] truncate">{att.name}</span>
                                <span className="text-xs text-gray-500">{formatFileSize(att.size)}</span>
                                <button
                                    onClick={() => removeAttachment(idx)}
                                    className="ml-1 p-0.5 hover:bg-red-500/20 rounded transition-colors"
                                >
                                    <X size={12} className="text-gray-400 hover:text-red-400" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {/* Input row */}
                {/* Input row */}
                <div className="flex items-end gap-2">
                    <div className="flex-1 relative">

                        {showMentions && (
                            <div
                                className="
                                    absolute
                                    bottom-14
                                    left-0
                                    w-80
                                    max-h-72
                                    overflow-y-auto
                                    bg-gray-900/95
                                    border
                                    border-gray-700/80
                                    backdrop-blur-xl
                                    rounded-2xl
                                    shadow-2xl
                                    z-50
                                    p-1.5
                                    space-y-1
                                    scrollbar-thin scrollbar-thumb-gray-700
                                "
                            >
                                {filteredMentions.map((item: any, index: number) => {
                                    const active = index === mentionIndex;

                                    if (item.kind === "special") {
                                        const isAll = item.tag === "all";
                                        return (
                                            <button
                                                key={item.key}
                                                type="button"
                                                onClick={() => selectMention(item.tag)}
                                                className={`
                                                    w-full
                                                    flex
                                                    items-center
                                                    gap-3
                                                    px-3
                                                    py-2.5
                                                    rounded-xl
                                                    transition-all
                                                    text-left
                                                    ${active
                                                        ? isAll
                                                            ? "bg-indigo-600/25 border border-indigo-500/40 shadow-sm"
                                                            : "bg-amber-600/25 border border-amber-500/40 shadow-sm"
                                                        : "hover:bg-gray-800/80 border border-transparent"
                                                    }
                                                `}
                                            >
                                                <div
                                                    className={`
                                                        w-8
                                                        h-8
                                                        rounded-xl
                                                        flex
                                                        items-center
                                                        justify-center
                                                        shrink-0
                                                        ${isAll
                                                            ? "bg-indigo-500/20 text-indigo-400 border border-indigo-500/30"
                                                            : "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                                                        }
                                                    `}
                                                >
                                                    {isAll ? <Users size={16} /> : <BadgeCheck size={16} />}
                                                </div>

                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-1">
                                                        <span className={`text-sm font-semibold ${isAll ? "text-indigo-200" : "text-amber-200"}`}>
                                                            {item.label}
                                                        </span>
                                                        <span className={`text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded ${
                                                            isAll ? "bg-indigo-500/20 text-indigo-300" : "bg-amber-500/20 text-amber-300"
                                                        }`}>
                                                            {item.roleTag}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-gray-400 truncate">
                                                        {item.description}
                                                    </p>
                                                </div>
                                            </button>
                                        );
                                    }

                                    const member = item.member || item;
                                    if (!member || !member.user) return null;

                                    return (
                                        <button
                                            key={item.key || member.user._id}
                                            type="button"
                                            onClick={() => selectMention(item.tag || member.user.username)}
                                            className={`
                                                w-full
                                                flex
                                                items-center
                                                gap-3
                                                px-3
                                                py-2
                                                rounded-xl
                                                transition-all
                                                text-left
                                                ${active
                                                    ? "bg-indigo-600/20 border border-indigo-500/30 shadow-sm"
                                                    : "hover:bg-gray-800/80 border border-transparent"
                                                }
                                            `}
                                        >
                                            {member.user.avatar ? (
                                                <img
                                                    src={member.user.avatar}
                                                    alt="avatar"
                                                    className="w-8 h-8 rounded-full object-cover shrink-0 border border-gray-700"
                                                />
                                            ) : (
                                                <div className="w-8 h-8 rounded-full bg-gray-700/80 shrink-0 flex items-center justify-center text-xs font-semibold text-white border border-gray-600/50">
                                                    {member.user.username?.[0]?.toUpperCase() || "?"}
                                                </div>
                                            )}

                                            <div className="flex flex-col min-w-0">
                                                <span className="text-sm text-white font-medium truncate">
                                                    {member.user.username}
                                                </span>
                                                <span className="text-xs text-gray-400 capitalize">
                                                    {member.role?.toLowerCase() || "member"}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        <textarea
                            ref={messageInputRef}
                            value={content}
                            onChange={handleTyping}
                            onPaste={handlePasteMedia}
                            onKeyDown={(e) => {

                                // ===================================
                                // 🔥 MENTION NAVIGATION
                                // ===================================

                                if (
                                    showMentions &&
                                    filteredMentions.length > 0
                                ) {

                                    if (e.key === "ArrowDown") {

                                        e.preventDefault();

                                        setMentionIndex((prev) =>
                                            prev ===
                                                filteredMentions.length - 1
                                                ? 0
                                                : prev + 1
                                        );

                                        return;

                                    }

                                    if (e.key === "ArrowUp") {

                                        e.preventDefault();

                                        setMentionIndex((prev) =>
                                            prev === 0
                                                ? filteredMentions.length - 1
                                                : prev - 1
                                        );

                                        return;

                                    }

                                    if (e.key === "Enter" || e.key === "Tab") {

                                        e.preventDefault();

                                        const selectedItem =
                                            filteredMentions[mentionIndex];

                                        if (selectedItem) {
                                            selectMention(
                                                selectedItem.tag ||
                                                selectedItem.user?.username ||
                                                ""
                                            );
                                        }

                                        return;

                                    }

                                    if (e.key === "Escape") {

                                        setShowMentions(false);

                                        return;

                                    }

                                }

                                // ===================================
                                // 🔥 NORMAL SEND
                                // ===================================

                                if (
                                    e.key === "Enter" &&
                                    !e.shiftKey
                                ) {

                                    e.preventDefault();

                                    handleSend();

                                }

                            }}
                            placeholder="Type a message..."
                            rows={1}
                            className="w-full bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3 pr-20
        text-gray-200 placeholder:text-gray-500 focus:outline-none focus:ring-2 
        focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all resize-none"
                        />
                        <div className="absolute right-3 top-2.5 flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={(e) => openComposerEmojiPicker(e.currentTarget)}
                                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                    emojiPickerTarget?.mode === "composer"
                                        ? "text-indigo-400 bg-indigo-500/15"
                                        : "text-gray-400 hover:text-indigo-400"
                                }`}
                                title="Insert emoji"
                            >
                                <Smile size={18} />
                            </button>
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="p-1 rounded-lg text-gray-400 hover:text-indigo-400 transition-colors cursor-pointer"
                                title="Attach file"
                            >
                                <Paperclip size={18} />
                            </button>
                        </div>
                    </div>
                    <input
                        type="file"
                        multiple
                        ref={fileInputRef}
                        onChange={handleFileUpload}
                        className="hidden"
                    />
                    <button
                        disabled={uploading}
                        onClick={handleSend}
                        className="flex-shrink-0 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 
      disabled:cursor-not-allowed text-white rounded-xl px-5 py-3 transition-colors
      flex items-center gap-2 shadow-lg shadow-indigo-600/20"
                    >
                        {uploading ? (
                            <>
                                <Loader2 size={16} className="animate-spin" />
                                Uploading
                            </>
                        ) : (
                            <>
                                <Send size={16} />
                                Send
                            </>
                        )}
                    </button>
                </div>
            </div>
            )}

            <AnimatePresence>
                {renderHoveredMentionProfile()}
            </AnimatePresence>

            {/* Delete Message Confirmation Modal */}
            {deleteConfirmMessage && (
                <div className="fixed inset-0 z-[3200] flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
                        onClick={() => {
                            if (!isDeletingMessage) setDeleteConfirmMessage(null);
                        }}
                    />
                    <div className="relative w-full max-w-sm rounded-2xl border border-gray-800 bg-gray-900 p-6 shadow-2xl">
                        <div className="mb-4 flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
                                <Trash2 size={18} />
                            </div>
                            <div>
                                <h3 className="text-base font-semibold text-white">
                                    Delete Message?
                                </h3>
                                <p className="text-xs text-gray-400">
                                    This action cannot be undone.
                                </p>
                            </div>
                        </div>

                        <p className="text-sm text-gray-300 leading-relaxed">
                            Are you sure you want to delete this message?
                            {Array.isArray(deleteConfirmMessage.attachments) &&
                                deleteConfirmMessage.attachments.length > 0 && (
                                    <span className="block mt-2 text-xs text-rose-300/90">
                                        All attached media in this message will be permanently deleted from S3 storage, Media Hub, database, and chat.
                                    </span>
                                )}
                        </p>

                        <div className="mt-6 flex justify-end gap-2.5">
                            <button
                                type="button"
                                disabled={isDeletingMessage}
                                onClick={() => setDeleteConfirmMessage(null)}
                                className="rounded-lg border border-gray-700 bg-gray-800 px-4 py-2 text-xs font-medium text-gray-300 hover:bg-gray-700 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={isDeletingMessage}
                                onClick={() => void handleConfirmDelete()}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-600/20 transition-colors cursor-pointer"
                            >
                                {isDeletingMessage ? (
                                    <>
                                        <Loader2 size={13} className="animate-spin" />
                                        Deleting...
                                    </>
                                ) : (
                                    <>
                                        <Trash2 size={13} />
                                        Delete
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {emojiPickerTarget && (
                <EmojiReactionPicker
                    anchorRect={emojiPickerTarget.anchorRect}
                    closeOnSelect={emojiPickerTarget.mode === "reaction"}
                    onSelect={(emoji) => {
                        if (emojiPickerTarget.mode === "composer") {
                            insertEmojiAtCursor(emoji);
                        } else {
                            void handleReaction(emojiPickerTarget.messageId, emoji);
                        }
                    }}
                    onClose={() => setEmojiPickerTarget(null)}
                />
            )}

            {/* Task Modal */}
            {showTaskModal && selectedMessage && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
                        onClick={() => setShowTaskModal(false)}
                    />
                    <div className="relative bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
                        <h2 className="text-xl font-semibold text-white mb-5 flex items-center gap-2">
                            <Flag className="w-5 h-5 text-indigo-400" />
                            Convert to Task
                        </h2>

                        <div className="space-y-4">
                            {/* Title */}
                            <div>
                                <label className="block text-sm font-medium text-gray-400 mb-1.5">Title</label>
                                <input
                                    value={selectedMessage.content || ""}
                                    onChange={(e) =>
                                        setSelectedMessage({ ...selectedMessage, content: e.target.value })
                                    }
                                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5
                    text-gray-200 placeholder:text-gray-500 focus:ring-2 focus:ring-indigo-500/50 
                    focus:border-indigo-500/50 transition-all"
                                />
                            </div>

                            {/* Priority */}
                            <div>
                                <label className="block text-sm font-medium text-gray-400 mb-1.5">Priority</label>
                                <select
                                    value={selectedMessage.priority || "medium"}
                                    onChange={(e) =>
                                        setSelectedMessage({ ...selectedMessage, priority: e.target.value })
                                    }
                                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5
                    text-gray-200 focus:ring-2 focus:ring-indigo-500/50 transition-all"
                                >
                                    <option value="low">Low</option>
                                    <option value="medium">Medium</option>
                                    <option value="high">High</option>
                                </select>
                            </div>

                            {/* Assignee */}
                            <div>
                                <label className="block text-sm font-medium text-gray-400 mb-1.5">
                                    Assignee (optional)
                                </label>
                                <select
                                    value={assignee}
                                    onChange={(e) => setAssignee(e.target.value)}
                                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5
                    text-gray-200 focus:ring-2 focus:ring-indigo-500/50 transition-all"
                                >
                                    <option value="">Unassigned</option>
                                    {members.map((m) => (
                                        <option key={m.user._id} value={m.user._id}>
                                            {m.user.username}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="flex justify-end gap-3 mt-6">
                            <button
                                onClick={() => setShowTaskModal(false)}
                                className="px-4 py-2 rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 
                  transition-colors border border-gray-700"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleCreateTask}
                                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white 
                  transition-colors shadow-lg shadow-indigo-600/20 flex items-center gap-2"
                            >
                                <Flag size={14} />
                                Create Task
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Custom Toast Notification */}
            <AnimatePresence>
                {toast.show && (
                    <motion.div
                        initial={{ opacity: 0, y: 50, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 20, scale: 0.95 }}
                        className={`fixed bottom-6 right-6 z-[1000] max-w-md flex items-start gap-3 px-5 py-4 rounded-2xl shadow-2xl border ${toast.type === "success" ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-red-500/10 border-red-500/20'} backdrop-blur-md`}
                    >
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${toast.type === "success" ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                            {toast.type === "success" ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                        </div>
                        <span className="text-sm font-medium text-gray-200 whitespace-pre-line break-words leading-relaxed">{toast.message}</span>
                        <button onClick={dismissToast} className="ml-2 mt-0.5 text-gray-500 hover:text-gray-300 transition-colors">
                            <XCircle size={14} />
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Full-Viewport Media Lightbox (Images & Videos) */}
            <AnimatePresence>
                {lightboxMedia && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[2000] flex flex-col items-center justify-center p-4 sm:p-8 bg-black/92 backdrop-blur-md"
                        onClick={() => setLightboxMedia(null)}
                    >
                        <div
                            className="absolute top-4 left-4 right-4 flex items-center justify-between gap-4 z-10"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <span className="truncate text-sm font-medium text-gray-200 max-w-md px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-md">
                                {lightboxMedia.name || (lightboxMedia.type === "video" ? "Video Preview" : "Image Preview")}
                            </span>
                            <div className="flex items-center gap-2">
                                <a
                                    href={lightboxMedia.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-2.5 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
                                    title="Open original in new tab"
                                >
                                    <ExternalLink size={18} />
                                </a>
                                <a
                                    href={lightboxMedia.url}
                                    download={lightboxMedia.name}
                                    className="p-2.5 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
                                    title="Download original"
                                >
                                    <Download size={18} />
                                </a>
                                <button
                                    type="button"
                                    onClick={() => setLightboxMedia(null)}
                                    className="p-2.5 bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
                                    title="Close"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                        </div>

                        {lightboxMedia.type === "video" ? (
                            <motion.video
                                initial={{ scale: 0.94, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.94, opacity: 0 }}
                                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                                src={lightboxMedia.url}
                                controls
                                autoPlay
                                playsInline
                                className="max-w-full max-h-[85vh] rounded-xl shadow-2xl border border-white/10 bg-black"
                                onClick={(e) => e.stopPropagation()}
                            />
                        ) : (
                            <motion.img
                                initial={{ scale: 0.9, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.9, opacity: 0 }}
                                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                                src={lightboxMedia.url}
                                alt={lightboxMedia.name || "Fullscreen attachment"}
                                className="max-w-full max-h-[88vh] object-contain rounded-lg shadow-2xl"
                                onClick={(e) => e.stopPropagation()}
                            />
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

