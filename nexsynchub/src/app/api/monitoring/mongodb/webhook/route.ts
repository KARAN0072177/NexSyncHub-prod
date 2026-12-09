
import { createHmac, timingSafeEqual } from "node:crypto";
import { redis } from "@/lib/redis";

export const runtime = "nodejs";

const ACTIVE_ALERTS_KEY = "monitoring:mongodb:active-alerts";
const LAST_EVENT_KEY = "monitoring:mongodb:last-event";

type AtlasAlert = {
  id: string;
  eventTypeName: string;
  status: string;
  created?: string;
  updated?: string;
  humanReadable?: string;
};

export async function POST(request: Request) {
  try {
    const secret = process.env.ATLAS_WEBHOOK_SECRET;

    if (!secret) {
      console.error("Missing ATLAS_WEBHOOK_SECRET");
      return Response.json(
        { error: "Webhook is not configured" },
        { status: 500 }
      );
    }

    // Read the original body before parsing it.
    const rawBody = await request.text();

    const receivedSignature =
      request.headers.get("x-mms-signature");

    if (!receivedSignature) {
      return Response.json(
        { error: "Missing webhook signature" },
        { status: 401 }
      );
    }

    // Verify Atlas HMAC-SHA1 signature.
    const expectedSignature = createHmac("sha1", secret)
      .update(rawBody)
      .digest("base64");

    const receivedBuffer = Buffer.from(receivedSignature);
    const expectedBuffer = Buffer.from(expectedSignature);

    const isValid =
      receivedBuffer.length === expectedBuffer.length &&
      timingSafeEqual(receivedBuffer, expectedBuffer);

    if (!isValid) {
      return Response.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    const event = request.headers.get("x-mms-event");

    if (!event) {
      return Response.json(
        { error: "Missing Atlas event header" },
        { status: 400 }
      );
    }

    const alert = JSON.parse(rawBody) as AtlasAlert;

    if (!alert.id || !alert.eventTypeName || !alert.status) {
      return Response.json(
        { error: "Invalid Atlas alert payload" },
        { status: 400 }
      );
    }

    switch (event) {
      case "alert.open":
      case "alert.update":
        await redis.sadd(ACTIVE_ALERTS_KEY, alert.id);
        break;

      case "alert.close":
      case "alert.cancel":
        await redis.srem(ACTIVE_ALERTS_KEY, alert.id);
        break;

      case "alert.acknowledge":
      case "alert.inform":
        // These events do not change active alert state.
        break;

      default:
        return Response.json(
          { error: "Unsupported Atlas event" },
          { status: 400 }
        );
    }

    await redis.set(LAST_EVENT_KEY, {
      event,
      alertId: alert.id,
      eventTypeName: alert.eventTypeName,
      receivedAt: new Date().toISOString(),
    });

    return Response.json({
      success: true,
      event,
      alertId: alert.id,
    });
  } catch (error) {
    console.error("MongoDB Atlas webhook error:", error);

    return Response.json(
      { error: "Failed to process Atlas webhook" },
      { status: 500 }
    );
  }
}
