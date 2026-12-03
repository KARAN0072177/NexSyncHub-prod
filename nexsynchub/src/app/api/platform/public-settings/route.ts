import { NextResponse } from "next/server";

import { connectDB } from "@/lib/db";
import { redis } from "@/lib/redis";
import { getPlatformSettings } from "@/lib/platform-settings";

type AnnouncementPayload = {
  enabled: boolean;
  text: string;
  type: "info" | "warning" | "danger" | "success";
  startAt?: string | Date | null;
  endAt?: string | Date | null;
};

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60",
};

export async function GET() {
  try {
    const cached = await redis.get<string | AnnouncementPayload>("global_announcement");
    if (cached) {
      const announcement =
        typeof cached === "string"
          ? (JSON.parse(cached) as AnnouncementPayload)
          : cached;

      return NextResponse.json({ announcement }, { headers: CACHE_HEADERS });
    }
  } catch {
    // Fall back to MongoDB settings below if Redis is unavailable.
  }

  await connectDB();

  const settings = await getPlatformSettings();

  return NextResponse.json(
    {
      announcement: {
        enabled: settings.announcementEnabled,
        text: settings.announcementText,
        type: settings.announcementType,
        startAt: settings.announcementStartAt,
        endAt: settings.announcementEndAt,
      },
    },
    { headers: CACHE_HEADERS }
  );
}