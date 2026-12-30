import mongoose from "mongoose";

/**
 * Durable binary backing store for uploaded and generated images so they
 * survive ephemeral container restarts (e.g. Render deploys / spin-downs).
 * Capped at 10 MB per file to remain safely beneath MongoDB's 16 MB BSON limit.
 */
const StoredFileSchema = new mongoose.Schema(
  {
    fileId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    filename: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      default: "application/octet-stream",
    },
    kind: {
      type: String,
      default: "image",
    },
    size: {
      type: Number,
      required: true,
    },
    data: {
      type: Buffer,
      required: true,
    },
    isGenerated: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.models.StoredFile ||
  mongoose.model("StoredFile", StoredFileSchema);
