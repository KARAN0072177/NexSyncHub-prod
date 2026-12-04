import { connectDB } from "@/lib/db";
import Membership from "@/models/Membership";
import Notification from "@/models/Notification";
import Task from "@/models/Task";
import AuditLog from "@/models/AuditLog";
import "@/models/Workspace";
import "@/models/User";

export type DashboardWorkspaceItem = {
  _id: string;
  name: string;
  avatar: string;
  owner: string;
  isPrivate: boolean;
  role: string;
  createdAt: string;
};

export type DashboardActivityItem = {
  _id: string;
  action: string;
  createdAt: string;
  actor?: {
    _id?: string;
    username?: string;
    avatar?: string;
  } | null;
};

export type DashboardPayload = {
  stats: {
    workspaceCount: number;
    unreadNotifications: number;
    pendingTasks: number;
  };
  recentActivity?: DashboardActivityItem[];
};

type PopulatedMembershipRow = {
  role: string;
  workspace?: {
    _id: unknown;
    name?: string;
    avatar?: string;
    owner?: unknown;
    isPrivate?: boolean;
    createdAt?: Date | string;
  } | null;
};

type RawAuditLogRow = {
  _id: unknown;
  action?: string;
  createdAt?: Date | string;
  actor?: {
    _id?: unknown;
    username?: string;
    avatar?: string;
  } | null;
};

export async function getUserDashboardData(
  userId: string,
  options?: { includeRecentActivity?: boolean }
): Promise<{
  workspaces: DashboardWorkspaceItem[];
  dashboard: DashboardPayload;
}> {
  const includeRecentActivity = options?.includeRecentActivity ?? true;
  await connectDB();

  const memberships = await Membership.find({ user: userId })
    .select("workspace role")
    .populate({
      path: "workspace",
      select: "name avatar owner isPrivate createdAt",
    })
    .lean<PopulatedMembershipRow[]>();

  const workspaces: DashboardWorkspaceItem[] = [];
  const workspaceObjectIds: unknown[] = [];

  for (const m of memberships) {
    const ws = m.workspace;
    if (!ws?._id) continue;

    workspaceObjectIds.push(ws._id);
    workspaces.push({
      _id: String(ws._id),
      name: ws.name || "Workspace",
      avatar: ws.avatar || "",
      owner: ws.owner ? String(ws.owner) : "",
      isPrivate: Boolean(ws.isPrivate),
      role: m.role,
      createdAt: ws.createdAt ? new Date(ws.createdAt).toISOString() : "",
    });
  }

  const [unreadNotifications, pendingTasks, rawRecentActivity] = await Promise.all([
    Notification.countDocuments({
      user: userId,
      isRead: false,
    }),
    Task.countDocuments({
      assignee: userId,
      status: { $ne: "done" },
    }),
    includeRecentActivity && workspaceObjectIds.length > 0
      ? AuditLog.find({
          workspace: { $in: workspaceObjectIds },
        })
          .select("action createdAt actor")
          .populate("actor", "username avatar")
          .sort({ createdAt: -1 })
          .limit(15)
          .lean<RawAuditLogRow[]>()
      : Promise.resolve([] as RawAuditLogRow[]),
  ]);

  const dashboard: DashboardPayload = {
    stats: {
      workspaceCount: workspaces.length,
      unreadNotifications,
      pendingTasks,
    },
  };

  if (includeRecentActivity) {
    dashboard.recentActivity = rawRecentActivity.map((item) => ({
      _id: String(item._id),
      action: item.action || "",
      createdAt: item.createdAt ? new Date(item.createdAt).toISOString() : "",
      actor: item.actor
        ? {
            _id: item.actor._id ? String(item.actor._id) : undefined,
            username: item.actor.username,
            avatar: item.actor.avatar,
          }
        : null,
    }));
  }

  return {
    workspaces,
    dashboard,
  };
}
