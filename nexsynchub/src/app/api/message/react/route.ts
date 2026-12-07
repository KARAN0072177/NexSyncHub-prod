import { after, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";

import Message from "@/models/Message";
import Channel from "@/models/Channel";
import Membership from "@/models/Membership";

import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";

type LeanReactionMessage = {
  _id: unknown;
  channel: unknown;
  isDeleted?: boolean;
  reactions?: Array<{
    emoji: string;
    users?: unknown[];
  }>;
};

export async function PATCH(req: Request) {
  try {
    const [, session] = await Promise.all([connectDB(), requireAuth()]);

    const body = (await req.json()) as {
      messageId?: unknown;
      emoji?: unknown;
    };

    const messageId =
      typeof body?.messageId === "string" ? body.messageId.trim() : "";
    const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : "";

    if (!messageId || !mongoose.Types.ObjectId.isValid(messageId)) {
      return NextResponse.json(
        { error: "Valid message ID required" },
        { status: 400 }
      );
    }

    if (!emoji || emoji.length > 32) {
      return NextResponse.json(
        { error: "Valid emoji required" },
        { status: 400 }
      );
    }

    const message = await Message.findById(messageId)
      .select("channel reactions isDeleted")
      .lean<LeanReactionMessage | null>();

    if (!message) {
      return NextResponse.json(
        { error: "Message not found" },
        { status: 404 }
      );
    }

    if (message.isDeleted) {
      return NextResponse.json(
        { error: "Cannot react to a deleted message" },
        { status: 400 }
      );
    }

    const channel = await Channel.findById(message.channel)
      .select("workspace")
      .lean<{ workspace?: unknown } | null>();

    if (!channel?.workspace) {
      return NextResponse.json(
        { error: "Channel not found" },
        { status: 404 }
      );
    }

    const membership = await Membership.findOne({
      user: session.user.id,
      workspace: channel.workspace,
    })
      .select("_id")
      .lean<{ _id: unknown } | null>();

    if (!membership) {
      return NextResponse.json(
        { error: "Access denied" },
        { status: 403 }
      );
    }

    const currentUserId = String(session.user.id);
    const existingReactions = Array.isArray(message.reactions)
      ? message.reactions
      : [];

    const hadSameEmoji = existingReactions.some(
      (r) =>
        r.emoji === emoji &&
        (r.users || []).some((id) => String(id) === currentUserId)
    );

    const nextReactions: Array<{ emoji: string; users: string[] }> = [];
    let addedToExisting = false;

    for (const reaction of existingReactions) {
      const filteredUsers = (reaction.users || [])
        .map((id) => String(id))
        .filter((id) => id !== currentUserId);

      if (reaction.emoji === emoji && !hadSameEmoji) {
        filteredUsers.push(currentUserId);
        addedToExisting = true;
      }

      if (filteredUsers.length > 0) {
        nextReactions.push({
          emoji: reaction.emoji,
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

    await Message.updateOne(
      { _id: message._id },
      { $set: { reactions: nextReactions } }
    );

    const channelId = String(message.channel);
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL;

    if (socketUrl) {
      after(async () => {
        try {
          await fetch(`${socketUrl}/emit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              channelId,
              event: "message_reaction_update",
              data: {
                messageId: message._id,
                reactions: nextReactions,
              },
            }),
            signal: AbortSignal.timeout(3000),
          });
        } catch (err) {
          console.error("REACTION SOCKET EMIT ERROR:", err);
        }
      });
    }

    return NextResponse.json({
      success: true,
      messageId: message._id,
      reactions: nextReactions,
    });
  } catch (error) {
    console.error("REACTION ERROR:", error);
    return handleApiError(error);
  }
}
