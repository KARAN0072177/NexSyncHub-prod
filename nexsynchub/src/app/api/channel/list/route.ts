import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Membership from "@/models/Membership";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import { getWorkspaceChannels } from "@/lib/workspace-data";

export async function GET(req: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get("workspaceId");

    if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
      return NextResponse.json({ error: "Invalid Workspace ID" }, { status: 400 });
    }

    await connectDB();

    const membership = await Membership.findOne({
      user: session.user.id,
      workspace: workspaceId,
    })
      .select("_id")
      .lean();

    if (!membership) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const channels = await getWorkspaceChannels(workspaceId);

    return NextResponse.json({ channels });
  } catch (error) {
    console.error("GET CHANNELS ERROR:", error);
    return handleApiError(error);
  }
}
