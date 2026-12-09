
import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { s3 } from "@/lib/s3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();

  try {
    const bucket = process.env.AWS_BUCKET_NAME;

    if (!bucket) {
      throw new Error("S3 bucket configuration missing");
    }

    await s3.send(
      new HeadBucketCommand({
        Bucket: bucket,
      })
    );

    return Response.json({
      service: "aws-s3",
      status: "operational",
      responseTime: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("S3 health check failed:", error);

    return Response.json(
      {
        service: "aws-s3",
        status: "down",
      },
      { status: 503 }
    );
  }
}
