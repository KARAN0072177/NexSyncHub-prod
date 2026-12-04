import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import { getChannelMessagesPage } from "@/lib/channel-messages";

export async function GET(req: Request) {
  try {
    const session = await requireAuth();

    const { searchParams } = new URL(req.url);
    const channelId = searchParams.get("channelId");
    const workspaceIdHint = searchParams.get("workspaceId");
    const cursor = searchParams.get("cursor");
    const cursorId = searchParams.get("cursorId");
    const requestedLimit = Number(searchParams.get("limit"));

    if (!channelId) {
      return NextResponse.json({ error: "channelId required" }, { status: 400 });
    }

    const result = await getChannelMessagesPage({
      channelId,
      workspaceIdHint,
      userId: session.user.id,
      cursor,
      cursorId,
      limit: Number.isFinite(requestedLimit) ? requestedLimit : 50,
    });

    if (result.status !== 200) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({
      messages: result.messages,
      nextCursor: result.nextCursor,
      nextCursorId: result.nextCursorId,
    });
  } catch (error) {
    console.error("GET MESSAGES ERROR:", error);
    return handleApiError(error);
  }
}
