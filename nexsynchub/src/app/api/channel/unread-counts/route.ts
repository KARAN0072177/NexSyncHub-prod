import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { connectDB } from "@/lib/db";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import { getWorkspaceUnreadCounts } from "@/lib/workspace-data";
import Membership from "@/models/Membership";

export async function GET(req: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get("workspaceId");

    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      return NextResponse.json(
        { error: "Valid Workspace ID required" },
        { status: 400 }
      );
    }

    await connectDB();

    const membership = await Membership.findOne({
      workspace: workspaceId,
      user: session.user.id,
    })
      .select("_id")
      .lean();

    if (!membership) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const unreadCounts = await getWorkspaceUnreadCounts(
      workspaceId,
      session.user.id
    );

    return NextResponse.json({ unreadCounts });
  } catch (error) {
    console.error("UNREAD COUNT ERROR:", error);
    return handleApiError(error);
  }
}
