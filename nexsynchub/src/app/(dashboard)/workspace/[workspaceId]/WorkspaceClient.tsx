"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Hash, Loader2 } from "lucide-react";

import ChatArea from "./ChatArea";

type WorkspaceChannel = {
  _id: string;
  name?: string;
  workspace?: string;
  isSystem?: boolean;
};

type ChannelListResponse = {
  channels?: WorkspaceChannel[];
};

export default function WorkspaceClient({
  workspaceId,
}: {
  workspaceId: string;
}) {
  const [channelState, setChannelState] = useState<{
    workspaceId: string;
    channels: WorkspaceChannel[];
  }>({
    workspaceId: "",
    channels: [],
  });
  const searchParams = useSearchParams();
  const queryChannelId = searchParams.get("channel");

  useEffect(() => {
    let cancelled = false;

    const fetchChannels = async () => {
      try {
        const res = await fetch(`/api/channel/list?workspaceId=${workspaceId}`);
        const data = (await res.json()) as ChannelListResponse;

        if (!res.ok || cancelled) return;

        setChannelState({
          workspaceId,
          channels: data.channels || [],
        });
      } catch (err) {
        console.error(err);
      }
    };

    fetchChannels();

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  useEffect(() => {
    const handleChannelCreated = (event: Event) => {
      const created = (
        event as CustomEvent<{ channel?: WorkspaceChannel }>
      ).detail?.channel;
      if (!created?._id) return;

      setChannelState((prev) => {
        if (prev.workspaceId !== workspaceId) return prev;
        if (prev.channels.some((ch) => ch._id === created._id)) return prev;
        return {
          ...prev,
          channels: [...prev.channels, created],
        };
      });
    };

    window.addEventListener("channel-created", handleChannelCreated);
    return () => {
      window.removeEventListener("channel-created", handleChannelCreated);
    };
  }, [workspaceId]);

  const loading = channelState.workspaceId !== workspaceId;
  const channels = useMemo(
    () => (channelState.workspaceId === workspaceId ? channelState.channels : []),
    [channelState, workspaceId]
  );

  const selectedChannel = useMemo(() => {
    if (!channels.length) return null;
    if (queryChannelId) {
      return channels.find((channel) => channel._id === queryChannelId) || channels[0];
    }
    return channels[0];
  }, [channels, queryChannelId]);

  if (!selectedChannel) {
    return (
      <div className="flex items-center justify-center h-full">
        {!loading && channels.length === 0 ? (
          <div className="text-center p-8 rounded-2xl bg-gray-900/50 border border-gray-800">
            <Hash className="w-10 h-10 text-gray-600 mx-auto mb-3" />
            <p className="text-gray-400">No channels found</p>
          </div>
        ) : (
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
        )}
      </div>
    );
  }

  return <ChatArea channel={selectedChannel} />;
}
