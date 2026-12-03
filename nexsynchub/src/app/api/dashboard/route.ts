import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";
import { getUserDashboardData } from "@/lib/dashboard-data";

export async function GET() {
  try {
    // 🔐 Session
    const session = await requireAuth();

    const { dashboard } = await getUserDashboardData(session.user.id);

    return NextResponse.json({
      success: true,
      stats: dashboard.stats,
      recentActivity: dashboard.recentActivity,
    });
  } catch (error) {
    console.error("DASHBOARD ERROR:", error);

    return handleApiError(error);
  }
}