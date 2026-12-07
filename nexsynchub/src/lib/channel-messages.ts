import mongoose from "mongoose";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { connectDB } from "@/lib/db";
import Message from "@/models/Message";
import Channel from "@/models/Channel";
import Membership from "@/models/Membership";
import "@/models/User";

export type MessageAttachmentDTO = {
  key?: string;
  thumbnailKey?: string;
  url?: string;
  thumbnailUrl?: string;
  type?: string;
  name?: string;
  size?: number;
};

export type SerializedMessageDTO = {
  _id: string;
  content?: string;
  attachments: MessageAttachmentDTO[];
  reactions: Array<{
    emoji: string;
    users: string[];
  }>;
  channel: string;
  sender:
    | string
    | {
        _id: string;
        username?: string;
        email?: string;
        avatar?: string;
      }
    | null;
  type?: string;
  task?: string | null;
  isEdited?: boolean;
  editedAt?: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedByUsername?: string | null;
  createdAt: string;
  updatedAt?: string;
};

type LeanChannelDoc = {
  _id: unknown;
  workspace: unknown;
};

type LeanMessageDoc = {
  _id: unknown;
  content?: string;
  attachments?: MessageAttachmentDTO[];
  reactions?: Array<{
    emoji: string;
    users?: unknown[];
  }>;
  channel: unknown;
  sender?:
    | {
        _id?: unknown;
        username?: string;
        email?: string;
        avatar?: string;
      }
    | unknown
    | null;
  type?: string;
  task?: unknown | null;
  isEdited?: boolean;
  editedAt?: Date | string | null;
  isDeleted?: boolean;
  deletedAt?: Date | string | null;
  deletedByUsername?: string | null;
  createdAt: Date | string;
  updatedAt?: Date | string;
};

const s3 = new S3Client({
  region: process.env.AWS_REGION,
});

function serializeMessage(
  msg: LeanMessageDoc,
  attachments: MessageAttachmentDTO[]
): SerializedMessageDTO {
  let serializedSender: SerializedMessageDTO["sender"] = null;
  if (msg.sender && typeof msg.sender === "object" && "_id" in msg.sender) {
    const s = msg.sender as {
      _id?: unknown;
      username?: string;
      email?: string;
      avatar?: string;
    };
    serializedSender = {
      _id: String(s._id),
      username: s.username,
      email: s.email,
      avatar: s.avatar,
    };
  } else if (msg.sender) {
    serializedSender = String(msg.sender);
  }

  const isDeleted = Boolean(msg.isDeleted);

  return {
    _id: String(msg._id),
    content: isDeleted ? "" : msg.content,
    attachments: isDeleted ? [] : attachments,
    reactions: isDeleted
      ? []
      : (msg.reactions || []).map((r) => ({
          emoji: r.emoji,
          users: (r.users || []).map((u) =>
            u && typeof u === "object" && "_id" in u
              ? String((u as { _id: unknown })._id)
              : String(u)
          ),
        })),
    channel: String(msg.channel),
    sender: serializedSender,
    type: msg.type,
    task: msg.task ? String(msg.task) : null,
    isEdited: isDeleted ? false : Boolean(msg.isEdited),
    editedAt:
      !isDeleted && msg.editedAt ? new Date(msg.editedAt).toISOString() : null,
    isDeleted,
    deletedAt:
      isDeleted && msg.deletedAt ? new Date(msg.deletedAt).toISOString() : null,
    deletedByUsername: isDeleted ? (msg.deletedByUsername || "Someone") : null,
    createdAt: new Date(msg.createdAt).toISOString(),
    updatedAt: msg.updatedAt ? new Date(msg.updatedAt).toISOString() : undefined,
  };
}

export async function getChannelMessagesPage({
  channelId,
  workspaceIdHint,
  userId,
  skipMembershipCheck = false,
  cursor,
  cursorId,
  limit = 50,
}: {
  channelId: string;
  workspaceIdHint?: string | null;
  userId?: string;
  skipMembershipCheck?: boolean;
  cursor?: string | null;
  cursorId?: string | null;
  limit?: number;
}): Promise<
  | {
      status: 200;
      messages: SerializedMessageDTO[];
      nextCursor: string | null;
      nextCursorId: string | null;
    }
  | {
      status: 400 | 403 | 404;
      error: string;
    }
> {
  if (!mongoose.Types.ObjectId.isValid(channelId)) {
    return { status: 400, error: "Invalid channel ID" };
  }

  let cursorDate: Date | null = null;
  if (cursor) {
    cursorDate = new Date(cursor);
    if (Number.isNaN(cursorDate.getTime())) {
      return { status: 400, error: "Invalid cursor" };
    }
  }

  await connectDB();

  if (!skipMembershipCheck) {
    if (!userId) {
      return { status: 403, error: "Access denied" };
    }

    const hasValidWorkspaceHint = Boolean(
      workspaceIdHint && mongoose.Types.ObjectId.isValid(workspaceIdHint)
    );

    const [channel, hintedMembership] = await Promise.all([
      Channel.findById(channelId).select("workspace").lean<LeanChannelDoc | null>(),
      hasValidWorkspaceHint
        ? Membership.findOne({
            user: userId,
            workspace: workspaceIdHint,
          })
            .select("_id")
            .lean<{ _id: unknown } | null>()
        : Promise.resolve(null),
    ]);

    if (!channel) {
      return { status: 404, error: "Channel not found" };
    }

    const membership =
      hasValidWorkspaceHint && String(channel.workspace) === String(workspaceIdHint)
        ? hintedMembership
        : await Membership.findOne({
            user: userId,
            workspace: channel.workspace,
          })
            .select("_id")
            .lean<{ _id: unknown } | null>();

    if (!membership) {
      return { status: 403, error: "Access denied" };
    }
  }

  const PAGE_SIZE = Number.isFinite(limit)
    ? Math.min(Math.max(limit, 20), 60)
    : 50;

  const query: Record<string, unknown> = { channel: channelId };

  if (cursorDate) {
    if (cursorId && mongoose.Types.ObjectId.isValid(cursorId)) {
      const cursorObjectId = new mongoose.Types.ObjectId(cursorId);
      query.$or = [
        { createdAt: { $lt: cursorDate } },
        { createdAt: cursorDate, _id: { $lt: cursorObjectId } },
      ];
    } else {
      query.createdAt = { $lt: cursorDate };
    }
  }

  const rawMessages = await Message.find(query)
    .sort({ createdAt: -1, _id: -1 })
    .limit(PAGE_SIZE + 1)
    .populate("sender", "username email avatar")
    .lean<LeanMessageDoc[]>();

  const hasMore = rawMessages.length > PAGE_SIZE;
  const pageSlice = hasMore ? rawMessages.slice(0, PAGE_SIZE) : rawMessages;
  const oldestInPage =
    pageSlice.length > 0 ? pageSlice[pageSlice.length - 1] : null;

  const messagesWithUrls = await Promise.all(
    pageSlice.map(async (msg) => {
      if (msg.isDeleted) {
        return serializeMessage(msg, []);
      }
      const rawAttachments = msg.attachments;
      if (!rawAttachments || rawAttachments.length === 0) {
        return serializeMessage(msg, []);
      }

      const attachments = await Promise.all(
        rawAttachments.map(async (att) => {
          try {
            if (att.url && !att.key) {
              return att;
            }

            if (!att.key) return null;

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
          } catch (err) {
            console.error("ATTACHMENT ERROR:", err);
            return null;
          }
        })
      );

      return serializeMessage(
        msg,
        attachments.filter((item): item is MessageAttachmentDTO => item !== null)
      );
    })
  );

  messagesWithUrls.reverse();

  return {
    status: 200,
    messages: messagesWithUrls,
    nextCursor:
      hasMore && oldestInPage
        ? new Date(oldestInPage.createdAt).toISOString()
        : null,
    nextCursorId:
      hasMore && oldestInPage ? String(oldestInPage._id) : null,
  };
}
