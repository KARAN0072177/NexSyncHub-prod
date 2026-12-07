"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { GripHorizontal, X } from "lucide-react";
import { EmojiStyle, Theme, type EmojiClickData } from "emoji-picker-react";

const LazyEmojiPicker = dynamic(() => import("emoji-picker-react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[390px] w-[320px] sm:w-[340px] items-center justify-center bg-gray-900/95 text-xs text-gray-400">
      Loading emojis...
    </div>
  ),
});

type AnchorRect = {
  top: number;
  left: number;
  right: number;
  bottom: number;
};

const HEADER_HEIGHT = 34;
const PICKER_HEIGHT = 390;
const VIEWPORT_PADDING = 12;

function getPickerDimensions() {
  const viewportWidth =
    typeof window !== "undefined" ? window.innerWidth : 1024;
  const viewportHeight =
    typeof window !== "undefined" ? window.innerHeight : 768;
  const pickerWidth =
    viewportWidth < 400 ? Math.max(280, viewportWidth - 24) : 340;
  const totalHeight = PICKER_HEIGHT + HEADER_HEIGHT;
  return { viewportWidth, viewportHeight, pickerWidth, totalHeight };
}

function computeInitialPosition(anchorRect: AnchorRect) {
  const { viewportWidth, viewportHeight, pickerWidth, totalHeight } =
    getPickerDimensions();
  const gap = 8;

  const left = Math.min(
    Math.max(anchorRect.left - pickerWidth / 2 + 14, VIEWPORT_PADDING),
    viewportWidth - pickerWidth - VIEWPORT_PADDING
  );

  const spaceBelow = viewportHeight - anchorRect.bottom - VIEWPORT_PADDING - gap;
  const spaceAbove = anchorRect.top - VIEWPORT_PADDING - gap;
  const openAbove = spaceBelow < totalHeight && spaceAbove > spaceBelow;

  const top = openAbove
    ? Math.max(VIEWPORT_PADDING, anchorRect.top - totalHeight - gap)
    : Math.min(
        viewportHeight - totalHeight - VIEWPORT_PADDING,
        anchorRect.bottom + gap
      );

  return { left, top, width: pickerWidth };
}

export function EmojiReactionPicker({
  anchorRect,
  onSelect,
  onClose,
  closeOnSelect = true,
}: {
  anchorRect: AnchorRect;
  onSelect: (emoji: string) => void;
  onClose: () => void;
  closeOnSelect?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(() =>
    computeInitialPosition(anchorRect)
  );
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
  } | null>(null);

  useEffect(() => {
    setPosition(computeInitialPosition(anchorRect));
  }, [anchorRect]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [onClose]);

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (event: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      const { viewportWidth, viewportHeight, pickerWidth, totalHeight } =
        getPickerDimensions();

      const nextLeft = Math.min(
        Math.max(drag.origLeft + (event.clientX - drag.startX), VIEWPORT_PADDING),
        viewportWidth - pickerWidth - VIEWPORT_PADDING
      );
      const nextTop = Math.min(
        Math.max(drag.origTop + (event.clientY - drag.startY), VIEWPORT_PADDING),
        viewportHeight - totalHeight - VIEWPORT_PADDING
      );

      setPosition((prev) => ({ ...prev, left: nextLeft, top: nextTop }));
    };

    const handlePointerUp = () => {
      dragStateRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isDragging]);

  return (
    <div
      ref={containerRef}
      style={{ top: position.top, left: position.left, width: position.width }}
      className="fixed z-[9999] overflow-hidden rounded-2xl border border-gray-700/80 bg-gray-900 shadow-2xl shadow-black/80 ring-1 ring-white/10"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Drag Handle Bar */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          e.preventDefault();
          dragStateRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origLeft: position.left,
            origTop: position.top,
          };
          setIsDragging(true);
        }}
        className={`flex h-[34px] items-center justify-between border-b border-gray-800 bg-gray-950/90 px-3 select-none ${
          isDragging ? "cursor-grabbing" : "cursor-grab"
        }`}
        title="Drag to move"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400">
          <GripHorizontal size={14} className="text-gray-500" />
          <span>Emojis</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-gray-400 hover:bg-gray-800 hover:text-gray-200 transition-colors cursor-pointer"
          title="Close"
        >
          <X size={13} />
        </button>
      </div>

      <LazyEmojiPicker
        theme={Theme.DARK}
        emojiStyle={EmojiStyle.NATIVE}
        width="100%"
        height={PICKER_HEIGHT}
        lazyLoadEmojis
        searchPlaceholder="Search emojis..."
        previewConfig={{ showPreview: false }}
        onEmojiClick={(emojiData: EmojiClickData) => {
          onSelect(emojiData.emoji);
          if (closeOnSelect) {
            onClose();
          }
        }}
      />
    </div>
  );
}
