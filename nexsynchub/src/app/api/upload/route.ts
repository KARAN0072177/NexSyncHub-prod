// src/app/api/upload/route.ts

import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { uploadModerationEvidence } from "@/lib/upload-moderation-evidence";
import { moderateImage } from "@/lib/moderation";
import { createSecurityLog } from "@/lib/security";
import { requireAuth } from "@/lib/auth-guard";
import { handleApiError } from "@/lib/api-error";

const s3 = new S3Client({
  region: process.env.AWS_REGION,
});

const MAX_THUMBNAIL_BYTES = 512 * 1024;
const ALLOWED_THUMBNAIL_TYPES = new Set(["image/jpeg", "image/png"]);

type ModerationLabel = {
  Name?: string;
  Confidence?: number;
  ParentName?: string;
};

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_") || "file";
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth();

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const rawThumbnail = formData.get("thumbnail");

    if (!file) {
      return NextResponse.json({ error: "No file" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const isMediaAttachment =
      file.type.startsWith("image/") || file.type.startsWith("video/");

    const thumbnailFile =
      isMediaAttachment &&
      rawThumbnail instanceof File &&
      rawThumbnail.size > 0 &&
      rawThumbnail.size <= MAX_THUMBNAIL_BYTES &&
      ALLOWED_THUMBNAIL_TYPES.has(rawThumbnail.type)
        ? rawThumbnail
        : null;

    const thumbBuffer = thumbnailFile
      ? Buffer.from(await thumbnailFile.arrayBuffer())
      : null;

    const moderateBufferAndRejectIfUnsafe = async (
      targetBuffer: Buffer,
      filename: string,
      size: number,
      contentType: string
    ) => {
      const moderation = await moderateImage(targetBuffer);
      if (moderation.safe) return null;

      const evidence = await uploadModerationEvidence({
        buffer: targetBuffer,
        fileName: filename,
        contentType,
      });

      await createSecurityLog({
        userId: session?.user?.id,
        action: "unsafe_chat_attachment",
        metadata: {
          filename,
          size,
          contentType,
          moderationLabels: moderation.labels
            .filter((label: ModerationLabel) => (label.Confidence ?? 0) >= 70)
            .map((label: ModerationLabel) => ({
              name: label.Name,
              confidence: label.Confidence ?? 0,
              parentName: label.ParentName,
            })),
          evidenceUrl: evidence.url,
          evidenceKey: evidence.key,
          evidenceExpiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
        },
      });

      return NextResponse.json(
        { error: "Chat attachments must follow community guidelines." },
        { status: 400 }
      );
    };

    const [unsafeOriginalResponse, unsafeThumbResponse] = await Promise.all([
      file.type.startsWith("image/")
        ? moderateBufferAndRejectIfUnsafe(
            buffer,
            file.name,
            file.size,
            file.type
          )
        : Promise.resolve(null),
      // Moderate thumbnail independently too so spoofed thumbnails cannot bypass moderation
      thumbBuffer && thumbnailFile
        ? moderateBufferAndRejectIfUnsafe(
            thumbBuffer,
            file.name,
            thumbnailFile.size,
            thumbnailFile.type
          )
        : Promise.resolve(null),
    ]);

    if (unsafeOriginalResponse) return unsafeOriginalResponse;
    if (unsafeThumbResponse) return unsafeThumbResponse;

    const timestamp = Date.now();
    const safeName = sanitizeFileName(file.name);
    const key = `${timestamp}-${safeName}`;
    const thumbExt = thumbnailFile?.type === "image/png" ? "png" : "jpg";
    const thumbnailKey = thumbBuffer
      ? `thumbs/${timestamp}-${safeName}.${thumbExt}`
      : undefined;

    await Promise.all([
      s3.send(
        new PutObjectCommand({
          Bucket: process.env.AWS_BUCKET_NAME!,
          Key: key,
          Body: buffer,
          ContentType: file.type,
        })
      ),
      thumbBuffer && thumbnailKey
        ? s3.send(
            new PutObjectCommand({
              Bucket: process.env.AWS_BUCKET_NAME!,
              Key: thumbnailKey,
              Body: thumbBuffer,
              ContentType: thumbnailFile!.type,
              CacheControl: "public, max-age=31536000, immutable",
            })
          )
        : Promise.resolve(),
    ]);

    const [url, thumbnailUrl] = await Promise.all([
      getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket: process.env.AWS_BUCKET_NAME!,
          Key: key,
        }),
        { expiresIn: 3600 }
      ),
      thumbnailKey
        ? getSignedUrl(
            s3,
            new GetObjectCommand({
              Bucket: process.env.AWS_BUCKET_NAME!,
              Key: thumbnailKey,
            }),
            { expiresIn: 3600 }
          )
        : Promise.resolve(undefined),
    ]);

    let fileType: "image" | "video" | "file" = "file";
    if (file.type.startsWith("image")) {
      fileType = "image";
    } else if (file.type.startsWith("video")) {
      fileType = "video";
    }

    return NextResponse.json({
      url,
      key,
      ...(thumbnailKey ? { thumbnailKey } : {}),
      ...(thumbnailUrl ? { thumbnailUrl } : {}),
      type: fileType,
      name: file.name,
      size: file.size,
    });
  } catch (error) {
    console.error("UPLOAD ERROR:", error);
    return handleApiError(error);
  }
}
