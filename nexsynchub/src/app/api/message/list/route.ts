import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { connectDB } from "@/lib/db";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import Message from "@/models/Message";
import Channel from "@/models/Channel";
import Membership from "@/models/Membership";
import "@/models/User";

type MessageAttachment = {
  key?: string;
  url?: string;
  type?: string;
  name?: string;
  size?: number;
  [key: string]: unknown;
};

type LeanChannelDoc = {
  _id: unknown;
  workspace: unknown;
};

type LeanMessageDoc = {
  _id: unknown;
  createdAt: Date | string;
  attachments?: MessageAttachment[];
  [key: string]: unknown;
};

const s3 = new S3Client({
  region: process.env.AWS_REGION,
});

export async function GET(req: Request) {
  try {
    const session = await requireAuth();
    await connectDB();

    const { searchParams } = new URL(req.url);
    const channelId = searchParams.get("channelId");
    const workspaceIdHint = searchParams.get("workspaceId");
    const cursor = searchParams.get("cursor");
    const cursorId = searchParams.get("cursorId");

    if (!channelId) {
      return NextResponse.json({ error: "channelId required" }, { status: 400 });
    }

    if (!mongoose.Types.ObjectId.isValid(channelId)) {
      return NextResponse.json({ error: "Invalid channel ID" }, { status: 400 });
    }

    let cursorDate: Date | null = null;
    if (cursor) {
      cursorDate = new Date(cursor);
      if (Number.isNaN(cursorDate.getTime())) {
        return NextResponse.json({ error: "Invalid cursor" }, { status: 400 });
      }
    }

    const hasValidWorkspaceHint = Boolean(
      workspaceIdHint && mongoose.Types.ObjectId.isValid(workspaceIdHint)
    );

    const [channel, hintedMembership] = await Promise.all([
      Channel.findById(channelId).select("workspace").lean<LeanChannelDoc | null>(),
      hasValidWorkspaceHint
        ? Membership.findOne({
            user: session.user.id,
            workspace: workspaceIdHint,
          })
            .select("_id")
            .lean<{ _id: unknown } | null>()
        : Promise.resolve(null),
    ]);

    if (!channel) {
      return NextResponse.json({ error: "Channel not found" }, { status: 404 });
    }

    const membership =
      hasValidWorkspaceHint && String(channel.workspace) === String(workspaceIdHint)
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

    const requestedLimit = Number(searchParams.get("limit"));
    const PAGE_SIZE = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 20), 60)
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

    // Fetch PAGE_SIZE + 1 sorted newest -> oldest so we know with certainty whether more exist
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
        const rawAttachments = msg.attachments;
        if (!rawAttachments || rawAttachments.length === 0) {
          return msg;
        }

        const attachments = await Promise.all(
          rawAttachments.map(async (att) => {
            try {
              if (att.url && !att.key) {
                return att;
              }

              if (!att.key) return null;

              const command = new GetObjectCommand({
                Bucket: process.env.AWS_BUCKET_NAME!,
                Key: att.key,
              });

              const signedUrl = await getSignedUrl(s3, command, {
                expiresIn: 3600,
              });

              return {
                ...att,
                url: signedUrl,
              };
            } catch (err) {
              console.error("ATTACHMENT ERROR:", err);
              return null;
            }
          })
        );

        return {
          ...msg,
          attachments: attachments.filter(
            (item): item is MessageAttachment => item !== null
          ),
        };
      })
    );

    // Reverse AFTER reading oldestInPage so cursor advances backward by a full page
    messagesWithUrls.reverse();

    return NextResponse.json({
      messages: messagesWithUrls,
      nextCursor: hasMore && oldestInPage ? oldestInPage.createdAt : null,
      nextCursorId:
        hasMore && oldestInPage ? String(oldestInPage._id) : null,
    });
  } catch (error) {
    console.error("GET MESSAGES ERROR:", error);
    return handleApiError(error);
  }
}
