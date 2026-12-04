import User from "@/models/User";
import { connectDB } from "@/lib/db";
import { redis } from "@/lib/redis";

type BanPayload = {
  code: "ACCOUNT_BANNED";
  reason: string;
  expiresAt: Date | string | null;
};

type CachedBanState = {
  expiresAt: number;
  payload: BanPayload | null;
};

type RedisBanCacheEntry =
  | { status: "ok" }
  | { status: "banned"; payload: BanPayload };

type BanLookupUser = {
  isBanned?: boolean;
  banReason?: string | null;
  banExpiresAt?: Date | string | null;
};

const BAN_CACHE_TTL_SECONDS = 30;
const BAN_CACHE_TTL_MS = BAN_CACHE_TTL_SECONDS * 1000;
const REDIS_OP_TIMEOUT_MS = 600;
const hasRedis = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

const banCache = new Map<string, CachedBanState>();

function getBanRedisKey(userId: string) {
  return `ban:status:${userId}`;
}

async function withTimeout<T>(promise: Promise<T>, ms = REDIS_OP_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Redis timeout")), ms)
    ),
  ]);
}

function throwBan(payload: BanPayload): never {
  throw new Error(JSON.stringify(payload));
}

function isBanPayloadExpired(payload: BanPayload | null): boolean {
  if (!payload?.expiresAt) return false;
  return Date.now() > new Date(payload.expiresAt).getTime();
}

export async function clearBanCacheForUser(userId: string) {
  banCache.delete(userId);

  if (hasRedis) {
    try {
      await withTimeout(redis.del(getBanRedisKey(userId)), 1000);
    } catch {
      // Best-effort Redis cache invalidation
    }
  }
}

export async function checkBan(userId: string) {
  const now = Date.now();

  if (hasRedis) {
    try {
      const raw = await withTimeout(
        redis.get<RedisBanCacheEntry | string>(getBanRedisKey(userId))
      );

      if (raw) {
        const entry =
          typeof raw === "string" ? (JSON.parse(raw) as RedisBanCacheEntry) : raw;

        if (entry.status === "ok") {
          return;
        }

        if (entry.status === "banned" && !isBanPayloadExpired(entry.payload)) {
          throwBan(entry.payload);
        }
      }
    } catch (error) {
      // Re-throw real ban errors immediately; fall back to MongoDB on Redis failures
      if (error instanceof Error && error.message.includes("ACCOUNT_BANNED")) {
        throw error;
      }
    }
  } else {
    const cached = banCache.get(userId);
    if (cached && cached.expiresAt > now) {
      if (cached.payload) {
        if (!isBanPayloadExpired(cached.payload)) {
          throwBan(cached.payload);
        }
      } else {
        return;
      }
    }
  }

  await connectDB();

  const user = await User.findById(userId)
    .select("isBanned banReason banExpiresAt")
    .lean<BanLookupUser | null>();

  if (!user) {
    throw new Error("User not found");
  }

  const writeCache = async (entry: RedisBanCacheEntry) => {
    if (hasRedis) {
      try {
        await withTimeout(
          redis.set(getBanRedisKey(userId), JSON.stringify(entry), {
            ex: BAN_CACHE_TTL_SECONDS,
          })
        );
      } catch {
        // Ignore Redis write error; MongoDB remains authoritative
      }
      return;
    }

    banCache.set(userId, {
      expiresAt: Date.now() + BAN_CACHE_TTL_MS,
      payload: entry.status === "banned" ? entry.payload : null,
    });
  };

  if (!user.isBanned) {
    await writeCache({ status: "ok" });
    return;
  }

  if (user.banExpiresAt && new Date() > new Date(user.banExpiresAt)) {
    await User.updateOne(
      { _id: userId },
      {
        $set: {
          isBanned: false,
          banReason: "",
          banExpiresAt: null,
          bannedBy: null,
        },
      }
    );

    await writeCache({ status: "ok" });
    return;
  }

  const payload: BanPayload = {
    code: "ACCOUNT_BANNED",
    reason: user.banReason || "Your account violated platform guidelines.",
    expiresAt: user.banExpiresAt || null,
  };

  await writeCache({ status: "banned", payload });

  throwBan(payload);
}
