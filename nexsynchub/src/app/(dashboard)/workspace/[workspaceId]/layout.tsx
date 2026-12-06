import mongoose from "mongoose";
import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { getCachedWorkspaceMembership } from "@/lib/permissions";
import {
  getWorkspaceChannels,
  getWorkspaceUnreadCounts,
} from "@/lib/workspace-data";
import { WorkspaceDataProvider } from "./WorkspaceDataProvider";
import WorkspaceSidebar from "./WorkspaceSidebar";

/* ─── design tokens ──────────────────────────────────────────────────────── */
const T = {
  text: "#F8FAFC",
};

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{
    workspaceId: string;
  }>;
}) {
  const session = await getAuthSession();
  const { workspaceId } = await params;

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

  const [channels, unreadCounts] = await Promise.all([
    getWorkspaceChannels(workspaceId),
    getWorkspaceUnreadCounts(workspaceId, session.user.id),
  ]);

  const workspace = membership.workspace;

  return (
    <div
      className="h-screen overflow-hidden"
      style={{
        background: "#030712",
        color: T.text,
        fontFamily: "var(--font-dm-sans), sans-serif",
      }}
    >
      <WorkspaceDataProvider
        workspaceId={workspaceId}
        currentUserId={session.user.id}
        initialChannels={channels}
        initialUnreadCounts={unreadCounts}
      >
        <div className="flex h-full">
          {/* Sidebar */}
          <WorkspaceSidebar
            workspaceId={workspaceId}
            role={membership.role}
            initialWorkspace={
              workspace
                ? {
                    name: workspace.name,
                    avatar: workspace.avatar ?? null,
                  }
                : null
            }
          />

          {/* Main Area */}
          <div className="flex-1 flex flex-col min-w-0 h-full min-h-0">
            {/* Dynamic Content */}
            <div className="flex-1 min-h-0 h-full overflow-hidden">{children}</div>
          </div>
        </div>
      </WorkspaceDataProvider>
    </div>
  );
}
