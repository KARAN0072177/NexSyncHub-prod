
import { redis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIVE_ALERTS_KEY = "monitoring:mongodb:active-alerts";

export async function GET() {
  try {
    const activeAlerts = await redis.scard(ACTIVE_ALERTS_KEY);

    if (activeAlerts > 0) {
      return Response.json(
        {
          service: "mongodb",
          status: "degraded",
          activeAlerts,
          checkedAt: new Date().toISOString(),
        },
        { status: 503 }
      );
    }

    return Response.json({
      service: "mongodb",
      status: "operational",
      activeAlerts: 0,
      checkedAt: new Date().toISOString(),
    });
  } catch {
    // If Redis is unavailable, we cannot verify the stored state.
    return Response.json(
      {
        service: "mongodb",
        status: "unknown",
      },
      { status: 503 }
    );
  }
}