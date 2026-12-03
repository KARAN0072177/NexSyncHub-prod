import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Notification from "@/models/Notification";

import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";

export async function GET() {
  try {
    await connectDB();

    const session =
      await requireAuth();

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({
        user: session.user.id,
      })
        .select("_id type content link isRead createdAt")
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      Notification.countDocuments({
        user: session.user.id,
        isRead: false,
      }),
    ]);

    return NextResponse.json({
      notifications,
      unreadCount,
    });
  } catch (err) {
    console.error("NOTIFICATION ERROR:", err);

    return handleApiError(
      err
    );
  }
}