import mongoose from "mongoose";

import {
  NextRequest,
  NextResponse,
} from "next/server";

import { getCachedSignedFileUrl } from "@/lib/s3";

import {
  connectDB,
} from "@/lib/db";

import Message
  from "@/models/Message";

import Membership
  from "@/models/Membership";

import {
  requireAuth,
} from "@/lib/auth-guard";

import { handleApiError } from "@/lib/api-error";

export async function GET(

  req: NextRequest,

  {
    params,
  }: {
    params: Promise<{
      workspaceId: string;
    }>;
  }

) {

  try {

    await connectDB();

    // 🔐 Auth
    const session =
      await requireAuth();

    const { workspaceId } = await params;

    if (!mongoose.Types.ObjectId.isValid(workspaceId)) {
      return NextResponse.json({ error: "Invalid workspace ID" }, { status: 400 });
    }

    // 🔐 Membership check
    const membership =
      await Membership.findOne({

        user:
          session.user.id,

        workspace:
          workspaceId,

      });

    // ❌ Not member
    if (!membership) {

      return NextResponse.json(

        {
          error:
            "Access denied",
        },

        {
          status: 403,
        }

      );

    }

    // 🔥 Aggregation: Process entirely in the database for massive performance gains
    const rawFiles = await Message.aggregate([
      {
        $match: {
          isDeleted: { $ne: true },
          attachments: { $exists: true, $ne: [] },
        },
      },
      {
        $lookup: {
          from: "channels",
          localField: "channel",
          foreignField: "_id",
          as: "channelDoc",
        },
      },
      {
        $unwind: "$channelDoc",
      },
      {
        // 🔥 Critical optimization: DB filters down to ONLY this workspace immediately
        $match: {
          "channelDoc.workspace": new mongoose.Types.ObjectId(workspaceId),
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "sender",
          foreignField: "_id",
          as: "senderDoc",
        },
      },
      {
        $unwind: {
          path: "$senderDoc",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        // Flattens the array so each file is its own document!
        $unwind: "$attachments",
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $project: {
          _id: 0,
          id: { $concat: [{ $toString: "$_id" }, "-", "$attachments.key"] },
          key: "$attachments.key",
          thumbnailKey: "$attachments.thumbnailKey",
          type: "$attachments.type",
          name: { $ifNull: ["$attachments.name", "Unnamed File"] },
          size: { $ifNull: ["$attachments.size", 0] },
          uploadedAt: "$createdAt",
          messageId: "$_id",
          uploadedBy: {
            id: "$senderDoc._id",
            username: "$senderDoc.username",
            avatar: "$senderDoc.avatar",
          },
          channel: {
            id: "$channelDoc._id",
            name: "$channelDoc.name",
          },
        },
      },
    ]);

    // 🔥 Sign original & thumbnail URLs in parallel
    const files = await Promise.all(
      rawFiles.map(async (file) => {
        const [url, thumbnailUrl] = await Promise.all([
          getCachedSignedFileUrl(file.key),
          file.thumbnailKey
            ? getCachedSignedFileUrl(file.thumbnailKey)
            : Promise.resolve(undefined),
        ]);

        return {
          ...file,
          url,
          ...(thumbnailUrl ? { thumbnailUrl } : {}),
        };
      })
    );

    return NextResponse.json({

      success: true,

      files,

    });

  } catch (error) {

    console.error(
      "WORKSPACE FILES ERROR:",
      error
    );

    return handleApiError(
      error
    );

  }

}