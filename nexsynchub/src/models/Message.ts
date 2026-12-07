import mongoose, { Schema, models, model } from "mongoose";

export interface IAttachment {
  key: string;
  thumbnailKey?: string;
  type: "image" | "video" | "file";
  name?: string;
  size?: number;
}

export interface IMessageReaction {
  emoji: string;
  users: mongoose.Types.ObjectId[];
}

export interface IMessage {
  content?: string;
  attachments: IAttachment[];
  reactions: IMessageReaction[];
  channel: mongoose.Types.ObjectId;
  sender: mongoose.Types.ObjectId;
  type: "user" | "system" | "task_activity";
  task?: mongoose.Types.ObjectId | null;
  isEdited?: boolean;
  editedAt?: Date | null;
  isDeleted?: boolean;
  deletedAt?: Date | null;
  deletedBy?: mongoose.Types.ObjectId | null;
  deletedByUsername?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const AttachmentSchema = new Schema<IAttachment>(
  {
    key: {
      type: String,
      required: true,
    },

    thumbnailKey: {
      type: String,
    },

    type: {
      type: String,
      enum: ["image", "video", "file"],
      required: true,
    },

    name: String,

    size: Number,
  },
  {
    _id: false,
  }
);

const ReactionSchema = new Schema(
  {
    emoji: {
      type: String,
      required: true,
    },

    users: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  {
    _id: false,
  }
);

const MessageSchema = new Schema<IMessage>(
  {
    content: {
      type: String,
      trim: true,
    },

    attachments: {
      type: [AttachmentSchema],
      default: [],
    },

    reactions: {
      type: [ReactionSchema],
      default: [],
    },

    channel: {
      type: Schema.Types.ObjectId,
      ref: "Channel",
      required: true,
      index: true,
    },

    sender: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    type: {
      type: String,
      enum: ["user", "system", "task_activity"],
      default: "user",
    },

    task: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      default: null,
    },

    isEdited: {
      type: Boolean,
      default: false,
    },

    editedAt: {
      type: Date,
      default: null,
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },

    deletedAt: {
      type: Date,
      default: null,
    },

    deletedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    deletedByUsername: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

MessageSchema.index({
  channel: 1,
  createdAt: -1,
  _id: -1,
});

// 🔥 Prevent empty messages
// (BUT allow system messages)

MessageSchema.pre(
  "validate",
  function (this: {
    type?: string;
    content?: string;
    attachments: IAttachment[];
    isDeleted?: boolean;
  }) {
    if (this.type === "system" || this.isDeleted) {
      return;
    }

    if (
      !this.content &&
      this.attachments.length === 0
    ) {
      throw new Error(
        "Message cannot be empty"
      );
    }
  }
);

const Message =
  models.Message ||
  model<IMessage>(
    "Message",
    MessageSchema
  );

export default Message;
