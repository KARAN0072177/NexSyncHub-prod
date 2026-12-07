import { after, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Message from "@/models/Message";
import Channel from "@/models/Channel";
import Membership from "@/models/Membership";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";

type LeanEditMessage = {
  _id: unknown;
  channel: unknown;
  sender: unknown;
  type?: string;
  attachments?: unknown[];
  isDeleted?: boolean;
};

export async function PATCH(req: Request) {
  try {
    const [, session] = await Promise.all([connectDB(), requireAuth()]);

    const body = (await req.json()) as {
      messageId?: unknown;
      content?: unknown;
    };

    const messageId =
      typeof body?.messageId === "string" ? body.messageId.trim() : "";
    const content = typeof body?.content === "string" ? body.content.trim() : "";

    if (!messageId || !mongoose.Types.ObjectId.isValid(messageId)) {
      return NextResponse.json(
        { error: "Valid message ID required." },
        { status: 400 }
      );
    }

    if (content.length > 5000) {
      return NextResponse.json(
        { error: "Message is too long (maximum 5000 characters)." },
        { status: 400 }
      );
    }

    const message = await Message.findById(messageId)
      .select("channel sender type attachments isDeleted")
      .lean<LeanEditMessage | null>();

    if (!message) {
      return NextResponse.json(
        { error: "Message not found." },
        { status: 404 }
      );
    }

    if (message.isDeleted) {
      return NextResponse.json(
        { error: "Deleted messages cannot be edited." },
        { status: 400 }
      );
    }

    if (message.type && message.type !== "user") {
      return NextResponse.json(
        { error: "System messages cannot be edited." },
        { status: 403 }
      );
    }

    // Strict ownership check: ONLY the original author can edit their own message
    if (String(message.sender) !== String(session.user.id)) {
      return NextResponse.json(
        { error: "You can only edit your own messages." },
        { status: 403 }
      );
    }

    const hasAttachments =
      Array.isArray(message.attachments) && message.attachments.length > 0;
    if (!content && !hasAttachments) {
      return NextResponse.json(
        { error: "Message cannot be empty." },
        { status: 400 }
      );
    }

    const channel = await Channel.findById(message.channel)
      .select("workspace")
      .lean<{ workspace?: unknown } | null>();

    if (!channel?.workspace) {
      return NextResponse.json(
        { error: "Channel not found." },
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
        { error: "Access denied." },
        { status: 403 }
      );
    }

    const editedAt = new Date();
    const editedAtIso = editedAt.toISOString();

    await Message.updateOne(
      { _id: message._id },
      {
        $set: {
          content,
          isEdited: true,
          editedAt,
        },
      }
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
              event: "message_updated",
              data: {
                messageId: String(message._id),
                channelId,
                content,
                isEdited: true,
                editedAt: editedAtIso,
              },
            }),
            signal: AbortSignal.timeout(3000),
          });
        } catch (err) {
          console.error("MESSAGE EDIT SOCKET EMIT ERROR:", err);
        }
      });
    }

    return NextResponse.json({
      success: true,
      messageId: String(message._id),
      content,
      isEdited: true,
      editedAt: editedAtIso,
    });
  } catch (error) {
    console.error("EDIT MESSAGE ERROR:", error);
    return handleApiError(error);
  }
}
