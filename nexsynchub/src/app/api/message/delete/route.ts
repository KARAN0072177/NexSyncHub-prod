import { after, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Message from "@/models/Message";
import Channel from "@/models/Channel";
import Workspace from "@/models/Workspace";
import Membership from "@/models/Membership";
import User from "@/models/User";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import { deleteS3Files } from "@/lib/s3";

type LeanDeleteMessage = {
  _id: unknown;
  channel: unknown;
  sender: unknown;
  type?: string;
  isDeleted?: boolean;
  attachments?: Array<{
    key?: string;
    thumbnailKey?: string;
  }>;
};

export async function DELETE(req: Request) {
  try {
    const [, session] = await Promise.all([connectDB(), requireAuth()]);

    const body = (await req.json()) as {
      messageId?: unknown;
    };

    const messageId =
      typeof body?.messageId === "string" ? body.messageId.trim() : "";

    if (!messageId || !mongoose.Types.ObjectId.isValid(messageId)) {
      return NextResponse.json(
        { error: "Valid message ID required." },
        { status: 400 }
      );
    }

    const message = await Message.findById(messageId)
      .select("channel sender type isDeleted attachments")
      .lean<LeanDeleteMessage | null>();

    if (!message) {
      return NextResponse.json(
        { error: "Message not found." },
        { status: 404 }
      );
    }

    if (message.isDeleted) {
      return NextResponse.json(
        { error: "Message has already been deleted." },
        { status: 400 }
      );
    }

    if (message.type && message.type !== "user") {
      return NextResponse.json(
        { error: "System messages cannot be deleted." },
        { status: 403 }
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

    const isOwnMessage = String(message.sender) === String(session.user.id);

    const [workspace, actorMembership, targetMembership] = await Promise.all([
      Workspace.findById(channel.workspace)
        .select("owner")
        .lean<{ owner?: unknown } | null>(),
      Membership.findOne({
        user: session.user.id,
        workspace: channel.workspace,
      })
        .select("role")
        .lean<{ role?: string } | null>(),
      isOwnMessage
        ? Promise.resolve(null)
        : Membership.findOne({
            user: message.sender,
            workspace: channel.workspace,
          })
            .select("role")
            .lean<{ role?: string } | null>(),
    ]);

    if (!actorMembership) {
      return NextResponse.json(
        { error: "Access denied." },
        { status: 403 }
      );
    }

    if (!isOwnMessage) {
      const actorRole = String(actorMembership.role || "").toUpperCase();
      const isActorOwner =
        actorRole === "OWNER" ||
        (workspace?.owner &&
          String(workspace.owner) === String(session.user.id));

      if (isActorOwner) {
        return NextResponse.json(
          { error: "Owners can only delete their own messages." },
          { status: 403 }
        );
      }

      if (actorRole !== "ADMIN") {
        return NextResponse.json(
          { error: "Members can only delete their own messages." },
          { status: 403 }
        );
      }

      const targetRole = String(targetMembership?.role || "").toUpperCase();
      const isTargetOwner =
        targetRole === "OWNER" ||
        (workspace?.owner &&
          String(workspace.owner) === String(message.sender));

      if (isTargetOwner) {
        return NextResponse.json(
          { error: "Admins cannot delete the workspace owner's messages." },
          { status: 403 }
        );
      }

      if (targetRole === "ADMIN") {
        return NextResponse.json(
          { error: "Admins cannot delete other admins' messages." },
          { status: 403 }
        );
      }
    }

    // Delete all original & thumbnail media files from S3 + Redis signed URL cache
    const s3Keys: string[] = [];
    for (const att of message.attachments || []) {
      if (att.key) s3Keys.push(att.key);
      if (att.thumbnailKey) s3Keys.push(att.thumbnailKey);
    }

    if (s3Keys.length > 0) {
      await deleteS3Files(s3Keys);
    }

    let deleterUsername = session.user.username;
    if (!deleterUsername) {
      const actorUser = await User.findById(session.user.id)
        .select("username")
        .lean<{ username?: string } | null>();
      deleterUsername = actorUser?.username || "User";
    }

    const deletedAt = new Date();
    const deletedAtIso = deletedAt.toISOString();

    await Message.updateOne(
      { _id: message._id },
      {
        $set: {
          content: "",
          attachments: [],
          reactions: [],
          isEdited: false,
          editedAt: null,
          isDeleted: true,
          deletedAt,
          deletedBy: session.user.id,
          deletedByUsername: deleterUsername,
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
              event: "message_deleted",
              data: {
                messageId: String(message._id),
                channelId,
                isDeleted: true,
                deletedAt: deletedAtIso,
                deletedByUsername: deleterUsername,
              },
            }),
            signal: AbortSignal.timeout(3000),
          });
        } catch (err) {
          console.error("MESSAGE DELETE SOCKET EMIT ERROR:", err);
        }
      });
    }

    return NextResponse.json({
      success: true,
      messageId: String(message._id),
      isDeleted: true,
      deletedAt: deletedAtIso,
      deletedByUsername: deleterUsername,
    });
  } catch (error) {
    console.error("DELETE MESSAGE ERROR:", error);
    return handleApiError(error);
  }
}
