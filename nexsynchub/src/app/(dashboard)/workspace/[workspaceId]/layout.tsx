import { getAuthSession } from "@/lib/auth";

import { redirect } from "next/navigation";

import { connectDB } from "@/lib/db";

import { getCachedWorkspaceMembership } from "@/lib/permissions";

import WorkspaceSidebar
  from "./WorkspaceSidebar";

/* ─── design tokens ──────────────────────────────────────────────────────── */
const T = {
  accent: "#3B82F6",
  accentLo: "rgba(59,130,246,0.12)",
  accentMd: "rgba(59,130,246,0.25)",
  surface: "rgba(15,23,42,0.60)",
  border: "rgba(255,255,255,0.06)",
  borderHi: "rgba(255,255,255,0.12)",
  text: "#F8FAFC",
  muted: "#94A3B8",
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

  const session =
    await getAuthSession();

  const { workspaceId } =
    await params;

  // ❌ Not logged in
  if (!session?.user?.id) {
    redirect("/login");
  }

  await connectDB();

  // 🔐 Membership check
  const membership =
    await getCachedWorkspaceMembership(
      workspaceId,
      session.user.id
    );

  // ❌ Not member
  if (!membership) {
    redirect("/dashboard");
  }

  const workspace =
    membership.workspace;

  return (

    <div
      className="h-screen overflow-hidden"
      style={{ background: "#030712", color: T.text, fontFamily: "var(--font-dm-sans), sans-serif" }}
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
        <div className="flex-1 flex flex-col min-w-0">

          {/* Dynamic Content */}
          <div className="flex-1 min-h-0">
            {children}
          </div>

        </div>

      </div>

    </div>

  );

}
