"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

export type ChatSource = {
  id: string;
  source: string;
  section: string;
  category: string;
  text: string;
  score: number;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  confidence?: number;
  sources?: ChatSource[];
  isError?: boolean;
};

interface AiAssistantContextType {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  messages: ChatMessage[];
  isGenerating: boolean;
  streamingMessageId: string | null;
  sendMessage: (text: string) => Promise<void>;
  stopGeneration: () => void;
  clearHistory: () => void;
}

const AiAssistantContext = createContext<AiAssistantContextType | undefined>(
  undefined
);

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Hi! I am the NexSyncHub AI assistant. Ask me anything about our platform's workspace structure, user permissions, task workflows, notification settings, or billing plans!",
};

export function AiAssistantProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    null
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const typewriterTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );

  const cleanupTimersAndRequests = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (typewriterTimerRef.current) {
      clearInterval(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupTimersAndRequests();
    };
  }, [cleanupTimersAndRequests]);

  const stopGeneration = useCallback(() => {
    cleanupTimersAndRequests();
    setIsGenerating(false);
    setStreamingMessageId(null);
  }, [cleanupTimersAndRequests]);

  const animateCachedAnswer = useCallback(
    (
      assistantMsgId: string,
      fullAnswer: string,
      confidence: number | undefined,
      sources: ChatSource[]
    ) => {
      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        confidence,
        sources,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setIsGenerating(false);
      setStreamingMessageId(assistantMsgId);

      // Smooth ChatGPT/Gemini-like progressive reveal (~18ms ticks, finishes in ~0.4s-1.5s)
      const totalLen = fullAnswer.length;
      const charsPerTick = Math.max(2, Math.min(10, Math.ceil(totalLen / 55)));
      let cursor = 0;

      typewriterTimerRef.current = setInterval(() => {
        cursor = Math.min(totalLen, cursor + charsPerTick);
        // Snap forward to next word boundary when close so words don't flicker half-cut
        while (
          cursor < totalLen &&
          fullAnswer[cursor] !== " " &&
          fullAnswer[cursor] !== "\n" &&
          cursor % charsPerTick !== 0
        ) {
          cursor += 1;
        }
        const slice = fullAnswer.slice(0, cursor);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId ? { ...m, content: slice } : m
          )
        );

        if (cursor >= totalLen) {
          if (typewriterTimerRef.current) {
            clearInterval(typewriterTimerRef.current);
            typewriterTimerRef.current = null;
          }
          setStreamingMessageId(null);
        }
      }, 18);
    },
    []
  );

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim()) return;

      cleanupTimersAndRequests();

      const userMsg: ChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        role: "user",
        content: text,
      };

      setMessages((prev) => [...prev, userMsg]);
      setIsGenerating(true);
      setStreamingMessageId(null);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch("/api/ai/query", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Failed to query assistant");
        }

        const contentType = res.headers.get("content-type") || "";
        const assistantMsgId = `${Date.now()}-ai-${Math.random()
          .toString(36)
          .slice(2)}`;

        if (contentType.includes("application/json") || !res.body) {
          const data = (await res.json()) as {
            answer?: string;
            confidence?: number;
            sources?: ChatSource[];
          };
          animateCachedAnswer(
            assistantMsgId,
            data.answer || "",
            data.confidence,
            data.sources || []
          );
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let hasCreatedBubble = false;
        let metaConfidence: number | undefined;
        let metaSources: ChatSource[] = [];

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            let event: {
              type?: string;
              text?: string;
              confidence?: number;
              sources?: ChatSource[];
              error?: string;
            };
            try {
              event = JSON.parse(trimmed);
            } catch {
              continue;
            }

            if (event.type === "meta") {
              metaConfidence = event.confidence;
              metaSources = event.sources || [];
            } else if (event.type === "delta" && event.text) {
              if (!hasCreatedBubble) {
                hasCreatedBubble = true;
                setIsGenerating(false);
                setStreamingMessageId(assistantMsgId);
                setMessages((prev) => [
                  ...prev,
                  {
                    id: assistantMsgId,
                    role: "assistant",
                    content: event.text || "",
                    confidence: metaConfidence,
                    sources: metaSources,
                  },
                ]);
              } else {
                const deltaText = event.text;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, content: m.content + deltaText }
                      : m
                  )
                );
              }
            } else if (event.type === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        confidence: event.confidence ?? m.confidence,
                        sources: event.sources ?? m.sources,
                      }
                    : m
                )
              );
              setStreamingMessageId(null);
            } else if (event.type === "error") {
              throw new Error(event.error || "Failed to stream response");
            }
          }
        }

        setIsGenerating(false);
        setStreamingMessageId(null);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setIsGenerating(false);
          setStreamingMessageId(null);
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while communicating with the assistant.";
        const errorMsg: ChatMessage = {
          id: `${Date.now()}-err-${Math.random().toString(36).slice(2)}`,
          role: "assistant",
          content: message,
          isError: true,
        };
        setMessages((prev) => [...prev, errorMsg]);
        setIsGenerating(false);
        setStreamingMessageId(null);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [animateCachedAnswer, cleanupTimersAndRequests]
  );

  const clearHistory = useCallback(() => {
    cleanupTimersAndRequests();
    setIsGenerating(false);
    setStreamingMessageId(null);
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content:
          "History cleared! Ask me anything about NexSyncHub's architecture, permissions, workspace settings, notifications, or Stripe billing.",
      },
    ]);
  }, [cleanupTimersAndRequests]);

  return (
    <AiAssistantContext.Provider
      value={{
        isOpen,
        setIsOpen,
        messages,
        isGenerating,
        streamingMessageId,
        sendMessage,
        stopGeneration,
        clearHistory,
      }}
    >
      {children}
    </AiAssistantContext.Provider>
  );
}

export function useAiAssistant() {
  const context = useContext(AiAssistantContext);
  if (!context) {
    throw new Error(
      "useAiAssistant must be used within an AiAssistantProvider"
    );
  }
  return context;
}
