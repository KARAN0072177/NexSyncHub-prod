import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Workspace from "@/models/Workspace";
import Membership from "@/models/Membership";
import { createWorkspaceSchema } from "@/lib/validators/workspace";
import { createAuditLog } from "@/lib/audit";
import { moderateWorkspaceName } from "@/lib/workspace-moderation";
import { createSecurityLog } from "@/lib/security";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import { canCreateWorkspace } from "@/lib/platform-feature";
import { getWorkspaceActivityChannel } from "@/lib/workspace-activity";

export async function POST(req: Request) {
  try {
    await connectDB();

    const session =
      await requireAuth();

    const canCreate =
      await canCreateWorkspace();

    if (!canCreate) {
      return NextResponse.json(
        {
          error:
            "Workspace creation is temporarily disabled",
        },
        {
          status: 403,
        }
      );
    }

    // 🧠 Parse body
    const body = await req.json();

    const parsed = createWorkspaceSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { name, isPrivate } = parsed.data;

    // 🔥 Moderate workspace name
    const moderation =

      await moderateWorkspaceName(
        name
      );

    if (!moderation.safe) {

      // 🔥 Request info
      const ip =
        req.headers.get(
          "x-forwarded-for"
        ) || "Unknown IP";

      const userAgent =
        req.headers.get(
          "user-agent"
        ) || "Unknown Device";

      // 🔥 Create moderation log
      const securityLog =
        await createSecurityLog({

          userId:
            session.user.id,

          action:
            "unsafe_workspace_name",

          metadata: {

            workspaceName:
              name,

            moderationReason:
              "Unsafe workspace name blocked",

            aiTriggered:
              true,

            ip,
            userAgent,

          },

        });

      // 🔥 Emit realtime moderation event
      const socketServerUrl =
        process.env.SOCKET_SERVER_URL ||
        process.env.NEXT_PUBLIC_SOCKET_URL;

      if (socketServerUrl) {
        try {
          await fetch(
            `${socketServerUrl}/emit`,
            {

              method: "POST",

              headers: {

                "Content-Type":
                  "application/json",

              },

              body:
                JSON.stringify({

                  channelId:
                    "admin_global",

                  event:
                    "admin_security_log_created",

                  data:
                    securityLog,

                }),

            }
          );
        } catch (socketError) {
          console.error(
            "WORKSPACE CREATE REALTIME ERROR:",
            socketError
          );
        }
      }

      return NextResponse.json(

        {

          error:

            "This workspace name violates community guidelines.",

        },

        {

          status: 400,

        }
      );

    }

    // 🏢 Create workspace
    const workspace = await Workspace.create({
      name,
      owner: session.user.id,
      isPrivate: isPrivate ?? true, // Default to private if not provided
    });

    await createAuditLog({

      workspaceId:
        String(workspace._id),

      actorId:
        session.user.id,

      action:
        "workspace_created",

      targetType:
        "workspace",

      targetId:
        String(workspace._id),

      metadata: {

        workspaceName:
          workspace.name,

      },

    });

    // 👑 Create OWNER membership
    await Membership.create({
      user: session.user.id,
      workspace: workspace._id,
      role: "OWNER",
    });

    await getWorkspaceActivityChannel(String(workspace._id));

    return NextResponse.json(
      {
        message: "Workspace created successfully",
        workspace,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("CREATE WORKSPACE ERROR:", error);

    return handleApiError(
      error
    );
  }
}
