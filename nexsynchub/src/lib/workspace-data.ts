import { cache } from "react";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import Channel from "@/models/Channel";
import Membership from "@/models/Membership";
import ChannelRead from "@/models/ChannelRead";
import Message from "@/models/Message";
import "@/models/User";
import {
  getWorkspaceActivityChannel,
  WORKSPACE_ACTIVITY_CHANNEL_NAME,
} from "@/lib/workspace-activity";

export type WorkspaceChannelDTO = {
  _id: string;
  name: string;
  workspace: string;
  isSystem: boolean;
};

export type WorkspaceMemberDTO = {
  _id: string;
  role: string;
  workspace: string;
  user: {
    _id: string;
    username?: string;
    email?: string;
    displayName?: string;
    bio?: string;
    avatar?: string;
    createdAt?: string;
  };
};

type RawChannelRow = {
  _id: unknown;
  name?: string;
  workspace: unknown;
  isSystem?: boolean;
};

type RawMemberRow = {
  _id: unknown;
  role: string;
  workspace: unknown;
  user?: {
    _id?: unknown;
    username?: string;
    email?: string;
    displayName?: string;
    bio?: string;
    avatar?: string;
    createdAt?: Date | string;
  } | null;
};

export const getWorkspaceChannels = cache(
  async (workspaceId: string): Promise<WorkspaceChannelDTO[]> => {
    await connectDB();

    let rawChannels = await Channel.find({ workspace: workspaceId })
      .select("_id name workspace isSystem")
      .sort({ isSystem: -1, createdAt: 1 })
      .lean<RawChannelRow[]>();

    const hasSystemChannel = rawChannels.some(
      (ch) => ch.name === WORKSPACE_ACTIVITY_CHANNEL_NAME
    );

    if (!hasSystemChannel) {
      await getWorkspaceActivityChannel(String(workspaceId));
      rawChannels = await Channel.find({ workspace: workspaceId })
        .select("_id name workspace isSystem")
        .sort({ isSystem: -1, createdAt: 1 })
        .lean<RawChannelRow[]>();
    }

    return rawChannels.map((ch) => ({
      _id: String(ch._id),
      name: ch.name || "",
      workspace: String(ch.workspace),
      isSystem: Boolean(ch.isSystem),
    }));
  }
);

export const getWorkspaceUnreadCounts = cache(
  async (
    workspaceId: string,
    userId: string
  ): Promise<Record<string, number>> => {
    await connectDB();

    const channels = await getWorkspaceChannels(workspaceId);
    const unreadCounts: Record<string, number> = {};

    for (const ch of channels) {
      unreadCounts[ch._id] = 0;
    }

    if (channels.length === 0) {
      return unreadCounts;
    }

    const channelObjectIds = channels
      .filter((ch) => Types.ObjectId.isValid(ch._id))
      .map((ch) => new Types.ObjectId(ch._id));

    if (channelObjectIds.length === 0) {
      return unreadCounts;
    }

    const readStates = await ChannelRead.find({
      user: userId,
      channel: { $in: channelObjectIds },
    })
      .select("channel lastReadAt")
      .lean<{ channel: Types.ObjectId; lastReadAt?: Date }[]>();

    const readStateByChannel = new Map(
      readStates.map((state) => [
        String(state.channel),
        state.lastReadAt || new Date(0),
      ])
    );

    const senderId = Types.ObjectId.isValid(userId)
      ? new Types.ObjectId(userId)
      : userId;

    const unreadConditions = channelObjectIds.map((channelId) => ({
      channel: channelId,
      createdAt: {
        $gt: readStateByChannel.get(String(channelId)) || new Date(0),
      },
    }));

    const rows = await Message.aggregate<{
      _id: Types.ObjectId;
      count: number;
    }>([
      {
        $match: {
          channel: { $in: channelObjectIds },
          sender: { $ne: senderId },
          $or: unreadConditions,
        },
      },
      {
        $group: {
          _id: "$channel",
          count: { $sum: 1 },
        },
      },
    ]);

    for (const row of rows) {
      unreadCounts[String(row._id)] = row.count;
    }

    return unreadCounts;
  }
);

export const getWorkspaceMembers = cache(
  async (workspaceId: string): Promise<WorkspaceMemberDTO[]> => {
    await connectDB();

    const members = await Membership.find({ workspace: workspaceId })
      .select("_id role workspace user")
      .populate("user", "username email displayName bio avatar createdAt")
      .lean<RawMemberRow[]>();

    return members
      .filter((m) => m.user?._id)
      .map((m) => ({
        _id: String(m._id),
        role: m.role,
        workspace: String(m.workspace),
        user: {
          _id: String(m.user!._id),
          username: m.user!.username,
          email: m.user!.email,
          displayName: m.user!.displayName,
          bio: m.user!.bio,
          avatar: m.user!.avatar,
          createdAt: m.user!.createdAt
            ? new Date(m.user!.createdAt).toISOString()
            : undefined,
        },
      }));
  }
);
