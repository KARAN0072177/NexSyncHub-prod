import { getAuthSession } from "@/lib/auth";

import { redirect } from "next/navigation";

import WorkspaceClient from "./WorkspaceClient";

import { connectDB } from "@/lib/db";

import { getCachedWorkspaceMembership } from "@/lib/permissions";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{
    workspaceId: string;
  }>;
}) {

  const session =
    await getAuthSession();

  const { workspaceId } =
    await params;

  // ❌ Not logged in
  if (!session?.user?.id) {
    redirect("/login");
  }

  await connectDB();

  // 🔐 Membership check (deduplicated with WorkspaceLayout via React cache)
  const membership =
    await getCachedWorkspaceMembership(
      workspaceId,
      session.user.id
    );

  // ❌ Not member
  if (!membership) {
    redirect("/dashboard");
  }

  return (

    <WorkspaceClient
      workspaceId={workspaceId}
    />

  );

}