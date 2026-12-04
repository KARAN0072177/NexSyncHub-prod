"use client";

import { useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { Hash } from "lucide-react";

import ChatArea from "./ChatArea";
import { useWorkspaceData } from "./WorkspaceDataProvider";
import type { WorkspaceMemberDTO } from "@/lib/workspace-data";
import type { SerializedMessageDTO } from "@/lib/channel-messages";

export default function WorkspaceClient({
  workspaceId,
  initialChannelId = null,
  initialMessages = [],
  initialNextCursor = null,
  initialNextCursorId = null,
  initialMembers = [],
}: {
  workspaceId: string;
  initialChannelId?: string | null;
  initialMessages?: SerializedMessageDTO[];
  initialNextCursor?: string | null;
  initialNextCursorId?: string | null;
  initialMembers?: WorkspaceMemberDTO[];
}) {
  const { channels, preloadChannelMessages } = useWorkspaceData();
  const searchParams = useSearchParams();
  const queryChannelId = searchParams.get("channel");

  const selectedChannel = useMemo(() => {
    if (!channels.length) return null;
    if (queryChannelId) {
      return channels.find((channel) => channel._id === queryChannelId) || channels[0];
    }
    return channels[0];
  }, [channels, queryChannelId]);

  // Quietly pre-warm the top 2 other channels shortly after opening workspace
  useEffect(() => {
    if (channels.length <= 1 || !selectedChannel?._id) return;

    const timer = setTimeout(() => {
      const candidates = channels
        .filter((ch) => ch._id !== selectedChannel._id)
        .slice(0, 2);

      for (const candidate of candidates) {
        void preloadChannelMessages(candidate._id);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [channels, selectedChannel?._id, preloadChannelMessages]);

  if (!selectedChannel) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center p-8 rounded-2xl bg-gray-900/50 border border-gray-800">
          <Hash className="w-10 h-10 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">No channels found</p>
        </div>
      </div>
    );
  }

  return (
    <ChatArea
      key={workspaceId}
      channel={selectedChannel}
      initialChannelId={initialChannelId}
      initialMessages={initialMessages}
      initialNextCursor={initialNextCursor}
      initialNextCursorId={initialNextCursorId}
      initialMembers={initialMembers}
    />
  );
}
