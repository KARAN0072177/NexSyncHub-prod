import User from "@/models/User";
import { connectDB } from "@/lib/db";
import { redis } from "@/lib/redis";

export type CachedSenderProfile = {
  _id: string;
  username: string;
  email: string;
  avatar: string;
};

type RawUserProfileDoc = {
  _id: unknown;
  username?: string | null;
  email?: string | null;
  avatar?: string | null;
};

const PROFILE_CACHE_TTL_SECONDS = 60;
const REDIS_OP_TIMEOUT_MS = 600;
const hasRedis = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

function getProfileRedisKey(userId: string) {
  return `user:profile:${userId}`;
}

async function withTimeout<T>(promise: Promise<T>, ms = REDIS_OP_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Redis timeout")), ms)
    ),
  ]);
}

export async function clearUserProfileCache(userId: string) {
  if (!hasRedis) return;

  try {
    await withTimeout(redis.del(getProfileRedisKey(userId)), 1000);
  } catch {
    // Best-effort cache invalidation
  }
}

export async function getCachedUserProfile(
  userId: string
): Promise<CachedSenderProfile | null> {
  if (hasRedis) {
    try {
      const raw = await withTimeout(
        redis.get<CachedSenderProfile | string>(getProfileRedisKey(userId))
      );

      if (raw) {
        const parsed =
          typeof raw === "string" ? (JSON.parse(raw) as CachedSenderProfile) : raw;
        if (parsed?._id) {
          return parsed;
        }
      }
    } catch {
      // Fall back to MongoDB when Redis misses or times out
    }
  }

  await connectDB();

  const user = await User.findById(userId)
    .select("username email avatar")
    .lean<RawUserProfileDoc | null>();

  if (!user?._id) {
    return null;
  }

  const profile: CachedSenderProfile = {
    _id: String(user._id),
    username: user.username || "",
    email: user.email || "",
    avatar: user.avatar || "",
  };

  if (hasRedis) {
    void redis
      .set(getProfileRedisKey(userId), JSON.stringify(profile), {
        ex: PROFILE_CACHE_TTL_SECONDS,
      })
      .catch(() => {});
  }

  return profile;
}
