// src/lib/s3.ts
// S3 client and signed URL generator

import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { redis } from "@/lib/redis";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const hasRedis = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
);

export const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

export async function getSignedFileUrl(
  key: string,
  expiresInSeconds = 60 * 5
) {
  const command = new GetObjectCommand({
    Bucket: process.env.AWS_BUCKET_NAME!,
    Key: key,
  });

  return await getSignedUrl(s3, command, {
    expiresIn: expiresInSeconds,
  });
}

export async function getCachedSignedFileUrl(key: string) {
  const cacheKey = `signed-url:${key}`;

  if (hasRedis) {
    try {
      const cachedUrl = await redis.get<string>(cacheKey);
      if (cachedUrl) {
        return cachedUrl;
      }
    } catch {
      // Fall back to direct S3 URL signing
    }
  }

  const signedUrl = await getSignedFileUrl(key);

  if (hasRedis) {
    void redis
      .set(cacheKey, signedUrl, { ex: 60 * 4 })
      .catch(() => {});
  }

  return signedUrl;
}
