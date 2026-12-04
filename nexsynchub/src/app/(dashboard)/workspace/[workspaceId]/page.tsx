import mongoose from "mongoose";
import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { getCachedWorkspaceMembership } from "@/lib/permissions";
import {
  getWorkspaceChannels,
  getWorkspaceMembers,
} from "@/lib/workspace-data";
import { getChannelMessagesPage } from "@/lib/channel-messages";
import WorkspaceClient from "./WorkspaceClient";

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{
    workspaceId: string;
  }>;
  searchParams: Promise<{
    channel?: string;
  }>;
}) {
  const [session, { workspaceId }, resolvedSearchParams] = await Promise.all([
    getAuthSession(),
    params,
    searchParams,
  ]);

  if (!session?.user?.id) {
    redirect("/login");
  }

  if (!mongoose.Types.ObjectId.isValid(workspaceId)) {
    redirect("/dashboard");
  }

  await connectDB();

  const membership = await getCachedWorkspaceMembership(
    workspaceId,
    session.user.id
  );

  if (!membership) {
    redirect("/dashboard");
  }

  const channels = await getWorkspaceChannels(workspaceId);
  const requestedChannelId = resolvedSearchParams.channel;
  const initialChannel =
    (requestedChannelId
      ? channels.find((c) => c._id === requestedChannelId)
      : undefined) ||
    channels[0] ||
    null;

  const [initialMessagesResult, initialMembers] = await Promise.all([
    initialChannel
      ? getChannelMessagesPage({
          channelId: initialChannel._id,
          workspaceIdHint: workspaceId,
          userId: session.user.id,
          skipMembershipCheck: true,
          limit: 50,
        })
      : Promise.resolve({
          status: 200 as const,
          messages: [],
          nextCursor: null,
          nextCursorId: null,
        }),
    getWorkspaceMembers(workspaceId),
  ]);

  return (
    <WorkspaceClient
      workspaceId={workspaceId}
      initialChannelId={initialChannel?._id ?? null}
      initialMessages={
        initialMessagesResult.status === 200 ? initialMessagesResult.messages : []
      }
      initialNextCursor={
        initialMessagesResult.status === 200
          ? initialMessagesResult.nextCursor
          : null
      }
      initialNextCursorId={
        initialMessagesResult.status === 200
          ? initialMessagesResult.nextCursorId
          : null
      }
      initialMembers={initialMembers}
    />
  );
}
