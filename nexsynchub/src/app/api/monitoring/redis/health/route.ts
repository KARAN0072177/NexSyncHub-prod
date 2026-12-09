
import { redis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();

  try {
    const response = await redis.ping();

    if (response !== "PONG") {
      throw new Error("Unexpected Redis response");
    }

    return Response.json({
      service: "upstash-redis",
      status: "operational",
      responseTime: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
    });
  } catch {
    return Response.json(
      {
        service: "upstash-redis",
        status: "down",
      },
      { status: 503 }
    );
  }
}