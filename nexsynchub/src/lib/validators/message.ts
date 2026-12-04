import { z } from "zod";

export const sendMessageSchema = z.object({
  content: z.string().optional(),
  channelId: z.string(),
  workspaceId: z.string().optional(),
  clientTempId: z.string().max(100).optional(),

  attachments: z.array(
    z.object({
      key: z.string(),
      thumbnailKey: z.string().optional(),
      type: z.enum(["image", "video", "file"]),
      name: z.string().optional(),
      size: z.number().optional(),
    })
  ).optional(),
}).refine(
  (data) => Boolean(data.content?.trim()) || (data.attachments && data.attachments.length > 0),
  {
    message: "Message cannot be empty",
  }
);