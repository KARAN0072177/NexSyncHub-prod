import mongoose from "mongoose";
import { after, NextResponse } from "next/server";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { connectDB } from "@/lib/db";
import { createNotification } from "@/lib/notification";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import { sendMessageSchema } from "@/lib/validators/message";
import { getCachedUserProfile } from "@/lib/user-profile-cache";

import Message from "@/models/Message";
import Channel from "@/models/Channel";
import Membership from "@/models/Membership";
import "@/models/Workspace";
import "@/models/User";

type MessageAttachment = {
  key?: string;
  thumbnailKey?: string;
  url?: string;
  thumbnailUrl?: string;
  type?: string;
  name?: string;
  size?: number;
  [key: string]: unknown;
};

type PlainMessage = {
  _id: unknown;
  attachments?: MessageAttachment[];
  [key: string]: unknown;
};

type LeanChannelDoc = {
  _id: unknown;
  workspace: unknown;
  isSystem?: boolean;
  name?: string;
};

type WorkspaceMemberDoc = {
  role?: string;
  user?: {
    _id?: unknown;
    username?: string;
  } | null;
};

type MentionReason = "direct" | "admin" | "all";

type ResolvedMentionRecipient = {
  user: {
    _id: unknown;
    username: string;
  };
  reason: MentionReason;
};

type SocketEmitPayload = {
  channelId: string;
  event?: string;
  data?: unknown;
  message?: unknown;
};

const s3 = new S3Client({
  region: process.env.AWS_REGION,
});

const extractMentionedUsernames = (content: string) => {
  const matches = content.match(/@([a-zA-Z0-9_]+)/g) || [];

  return [...new Set(matches.map((mention) => mention.slice(1).toLowerCase()))];
};

const createMessagePreview = (content: string) => {
  const compact = content.replace(/\s+/g, " ").trim();

  if (compact.length <= 90) return compact;

  return `${compact.slice(0, 87)}...`;
};

function getSocketHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (process.env.SOCKET_EMIT_SECRET) {
    headers["x-emit-secret"] = process.env.SOCKET_EMIT_SECRET;
  }

  return headers;
}

async function emitSocketEvent(body: SocketEmitPayload) {
  if (!process.env.SOCKET_SERVER_URL) return;

  const res = await fetch(`${process.env.SOCKET_SERVER_URL}/emit`, {
    method: "POST",
    headers: getSocketHeaders(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4000),
  });

  if (!res.ok) {
    throw new Error(`Socket emit HTTP ${res.status}`);
  }
}

async function emitSocketBatch(items: SocketEmitPayload[]) {
  if (items.length === 0 || !process.env.SOCKET_SERVER_URL) return;

  const res = await fetch(`${process.env.SOCKET_SERVER_URL}/emit-batch`, {
    method: "POST",
    headers: getSocketHeaders(),
    body: JSON.stringify({ items }),
    signal: AbortSignal.timeout(4000),
  });

  if (res.status === 404) {
    await Promise.all(
      items.map((item) =>
        emitSocketEvent(item).catch((error) => {
          console.error("Mention notification socket failed:", error);
        })
      )
    );
    return;
  }

  if (!res.ok) {
    throw new Error(`Socket batch emit HTTP ${res.status}`);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth();
    const [body] = await Promise.all([req.json(), connectDB()]);

    const parsed = sendMessageSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const {
      content = "",
      attachments = [],
      channelId,
      workspaceId,
      clientTempId,
    } = parsed.data;

    if (!mongoose.Types.ObjectId.isValid(channelId)) {
      return NextResponse.json({ error: "Invalid channel ID" }, { status: 400 });
    }

    const hasValidWorkspaceHint = Boolean(
      workspaceId && mongoose.Types.ObjectId.isValid(workspaceId)
    );

    const [channel, hintedMembership, senderProfile] = await Promise.all([
      Channel.findById(channelId)
        .select("workspace isSystem name")
        .lean<LeanChannelDoc | null>(),
      hasValidWorkspaceHint
        ? Membership.findOne({
            user: session.user.id,
            workspace: workspaceId,
          })
            .select("_id")
            .lean<{ _id: unknown } | null>()
        : Promise.resolve(null),
      getCachedUserProfile(session.user.id),
    ]);

    if (!channel) {
      return NextResponse.json({ error: "Channel not found" }, { status: 404 });
    }

    if (channel.isSystem) {
      return NextResponse.json(
        { error: "Messages cannot be sent in system channels" },
        { status: 403 }
      );
    }

    if (!senderProfile) {
      return NextResponse.json({ error: "User not found" }, { status: 401 });
    }

    const actualWorkspaceId = String(channel.workspace);
    const membership =
      hasValidWorkspaceHint && actualWorkspaceId === String(workspaceId)
        ? hintedMembership
        : await Membership.findOne({
            user: session.user.id,
            workspace: channel.workspace,
          })
            .select("_id")
            .lean<{ _id: unknown } | null>();

    if (!membership) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const message = await Message.create({
      content,
      attachments,
      channel: channelId,
      sender: session.user.id,
    });

    const plainMessage = message.toObject() as PlainMessage;

    const signedAttachments =
      (plainMessage.attachments?.length ?? 0) > 0
        ? await Promise.all(
            (plainMessage.attachments || []).map(async (att) => {
              if (!att.key) return att;

              const [signedUrl, signedThumbnailUrl] = await Promise.all([
                getSignedUrl(
                  s3,
                  new GetObjectCommand({
                    Bucket: process.env.AWS_BUCKET_NAME!,
                    Key: att.key,
                  }),
                  { expiresIn: 3600 }
                ),
                att.thumbnailKey
                  ? getSignedUrl(
                      s3,
                      new GetObjectCommand({
                        Bucket: process.env.AWS_BUCKET_NAME!,
                        Key: att.thumbnailKey,
                      }),
                      { expiresIn: 3600 }
                    )
                  : Promise.resolve(undefined),
              ]);

              return {
                ...att,
                url: signedUrl,
                ...(signedThumbnailUrl ? { thumbnailUrl: signedThumbnailUrl } : {}),
              };
            })
          )
        : [];

    const messageWithUrls = {
      ...plainMessage,
      sender: senderProfile,
      ...(clientTempId ? { clientTempId } : {}),
      attachments: signedAttachments,
    };

    const messageContent = content || "";
    const mentionedUsernames = extractMentionedUsernames(messageContent);
    const hasAllMention =
      mentionedUsernames.includes("all") || /(?:^|\s)@all(?:\b|[^\w])/i.test(messageContent);
    const hasAdminMention =
      mentionedUsernames.includes("admin") || /(?:^|\s)@admin(?:\b|[^\w])/i.test(messageContent);
    const specificUsernames = mentionedUsernames.filter(
      (username) => username !== "all" && username !== "admin"
    );
    const hasAnyMention = hasAllMention || hasAdminMention || specificUsernames.length > 0;

    // Start real-time channel broadcast immediately without waiting for mention lookups
    const channelBroadcastPromise = emitSocketEvent({
      channelId,
      message: messageWithUrls,
    }).catch((error) => {
      console.error("Socket emit failed:", error);
    });

    after(async () => {
      await channelBroadcastPromise;

      if (!hasAnyMention) return;

      try {
        const workspaceMembers = await Membership.find({
          workspace: channel.workspace,
          user: { $ne: session.user.id },
        })
          .select("role user")
          .populate("user", "username")
          .lean<WorkspaceMemberDoc[]>();

        const recipientsMap = new Map<string, ResolvedMentionRecipient>();

        for (const member of workspaceMembers) {
          const user = member.user;
          if (!user?._id || !user.username) continue;

          const memberUserId = String(user._id);
          const memberUsername = user.username.toLowerCase();
          const normalizedRole = String(member.role || "").toLowerCase();
          const isAdmin = normalizedRole === "admin" || normalizedRole === "owner";

          if (specificUsernames.includes(memberUsername)) {
            recipientsMap.set(memberUserId, {
              user: {
                _id: user._id,
                username: user.username,
              },
              reason: "direct",
            });
          } else if (hasAdminMention && isAdmin) {
            if (!recipientsMap.has(memberUserId)) {
              recipientsMap.set(memberUserId, {
                user: {
                  _id: user._id,
                  username: user.username,
                },
                reason: "admin",
              });
            }
          } else if (hasAllMention) {
            if (!recipientsMap.has(memberUserId)) {
              recipientsMap.set(memberUserId, {
                user: {
                  _id: user._id,
                  username: user.username,
                },
                reason: "all",
              });
            }
          }
        }

        const senderName =
          senderProfile.username || session.user.username || "Someone";
        const channelName = channel.name || "channel";
        const notificationLink = `/workspace/${actualWorkspaceId}?channel=${channelId}&message=${message._id}`;
        const previewText = createMessagePreview(messageContent);

        const createdNotifications = await Promise.all(
          Array.from(recipientsMap.values()).map(async (recipient) => {
            const recipientId = String(recipient.user._id);

            let notificationTitle = `${senderName} mentioned you in #${channelName}`;
            let notificationContent = `${senderName} mentioned you in #${channelName}: "${previewText}"`;

            if (recipient.reason === "all") {
              notificationTitle = `${senderName} mentioned @all in #${channelName}`;
              notificationContent = `${senderName} mentioned @all in #${channelName}: "${previewText}"`;
            } else if (recipient.reason === "admin") {
              notificationTitle = `${senderName} mentioned @admin in #${channelName}`;
              notificationContent = `${senderName} mentioned @admin in #${channelName}: "${previewText}"`;
            }

            const notification = await createNotification({
              user: recipientId,
              type: "mention",
              content: notificationContent,
              link: notificationLink,
              workspace: channel.workspace,
            });

            if (!notification) return null;

            return {
              channelId: recipientId,
              event: "new_notification",
              data: {
                _id: notification._id,
                type: notification.type,
                title: notificationTitle,
                content: notification.content,
                link: notification.link,
                workspace: channel.workspace,
                sender: senderName,
                channelName,
                isRead: notification.isRead,
                createdAt: notification.createdAt,
              },
            } satisfies SocketEmitPayload;
          })
        );

        const socketPayloads = createdNotifications.filter(
          (item): item is NonNullable<typeof item> => item !== null
        );

        if (socketPayloads.length > 0) {
          await emitSocketBatch(socketPayloads);
        }
      } catch (error) {
        console.error("Mention notification failed:", error);
      }
    });

    return NextResponse.json(
      {
        message: "Message sent",
        data: messageWithUrls,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("SEND MESSAGE ERROR:", error);
    return handleApiError(error);
  }
}
