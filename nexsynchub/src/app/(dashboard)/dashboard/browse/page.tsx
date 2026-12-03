import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import Workspace from "@/models/Workspace";
import Membership from "@/models/Membership";
import BrowseClient, { type BrowseWorkspaceItem } from "./BrowseClient";

type RawWorkspaceRow = {
  _id: unknown;
  name?: string;
  avatar?: string;
  description?: string;
  createdAt?: Date | string;
};

type RawMembershipRow = {
  workspace: unknown;
};

export default async function BrowsePage() {
  const session = await getAuthSession();
  if (!session?.user?.id) {
    redirect("/login");
  }

  await connectDB();

  const [rawWorkspaces, rawMemberships] = await Promise.all([
    Workspace.find({ isPrivate: false })
      .select("name avatar description createdAt")
      .sort({ createdAt: -1 })
      .lean<RawWorkspaceRow[]>(),
    Membership.find({ user: session.user.id })
      .select("workspace")
      .lean<RawMembershipRow[]>(),
  ]);

  const initialWorkspaces: BrowseWorkspaceItem[] = rawWorkspaces.map((ws) => ({
    _id: String(ws._id),
    name: ws.name || "Workspace",
    avatar: ws.avatar || "",
    description: ws.description || "",
    createdAt: ws.createdAt ? new Date(ws.createdAt).toISOString() : "",
  }));

  const initialUserWorkspaceIds = rawMemberships.map((m) => String(m.workspace));

  return (
    <BrowseClient
      initialWorkspaces={initialWorkspaces}
      initialUserWorkspaceIds={initialUserWorkspaceIds}
    />
  );
}
