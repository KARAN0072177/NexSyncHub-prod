import {
  DetectModerationLabelsCommand,
} from "@aws-sdk/client-rekognition";

import { rekognition }
  from "./rekognition";

// 🔥 Blocked moderation labels
const BLOCKED_LABELS = [

  "Explicit Nudity",

  "Graphic Nudity",

  "Sexual Activity",

  "Graphic Violence",

];

// 🔥 Confidence threshold
const MIN_CONFIDENCE = 80;

export type ModerationFailureReason =
  | "unsafe"
  | "too_large"
  | "invalid_format"
  | "service_error";

export type ModerationResult = {
  safe: boolean;
  labels: Array<{
    Name?: string;
    Confidence?: number;
    ParentName?: string;
  }>;
  reason?: ModerationFailureReason;
};

export async function moderateImage(
  imageBuffer: Buffer
): Promise<ModerationResult> {

  try {

    // 🔥 Detect labels
    const response =
      await rekognition.send(

        new DetectModerationLabelsCommand({

          Image: {

            Bytes:
              imageBuffer,

          },

          MinConfidence:
            MIN_CONFIDENCE,

        })

      );

    const labels =
      response.ModerationLabels || [];

    // 🔥 Unsafe detection
    const unsafe =
      labels.some(
        (label) =>

          BLOCKED_LABELS.includes(
            label.Name || ""
          )
      );

    return {

      safe: !unsafe,

      labels,

      ...(unsafe ? { reason: "unsafe" as const } : {}),

    };

  } catch (error) {

    console.error(
      "MODERATION ERROR:",
      error
    );

    const awsError = error as { name?: string; Code?: string; __type?: string };
    const code = awsError?.Code || awsError?.name || awsError?.__type || "";

    let reason: ModerationFailureReason = "service_error";
    if (code === "ImageTooLargeException") {
      reason = "too_large";
    } else if (code === "InvalidImageFormatException") {
      reason = "invalid_format";
    }

    return {

      safe: false,

      labels: [],

      reason,

    };

  }

}