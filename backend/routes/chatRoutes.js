import express from "express";
import {
  createChat,
  createOrUpdateChat,
  deleteAllChats,
  deleteChat,
  generateChatTitleForChat,
  getAllChats,
  getChatById,
  getChatShareStatus,
  getSharedChat,
  getUserMedia,
  pinChat,
  renameChat,
  shareChat,
  unpinChat,
  unshareChat,
  updateChatTitle,
} from "../controllers/chatController.js";
import { requireAuth } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { usageGuard } from "../middleware/usageGuard.js";
import {
  CHAT_PUBLIC_RATE_LIMIT,
  CHAT_RATE_LIMIT,
  CHAT_READ_RATE_LIMIT,
} from "../config/rateLimits.js";

const router = express.Router();

const chatPublicRateLimit = createRateLimiter({
  ...CHAT_PUBLIC_RATE_LIMIT,
  message: "Too many requests. Please try again shortly.",
  prefix: "rl:chat:public",
});

const chatReadRateLimit = createRateLimiter({
  ...CHAT_READ_RATE_LIMIT,
  message: "Too many requests. Please slow down and try again shortly.",
  keyFn: (req) => req.user?.id || req.ip || "unknown",
  prefix: "rl:chat:read",
});

const chatRateLimit = createRateLimiter({
  ...CHAT_RATE_LIMIT,
  message: "Too many chat requests. Please slow down and try again shortly.",
  keyFn: (req) => req.user?.id || req.ip || "unknown",
  prefix: "rl:chat:write",
});

// Public, unauthenticated read-only view — must stay before /:id.
router.get("/shared/:shareId", chatPublicRateLimit, getSharedChat);

// Everything else requires a verified session JWT.
router.use(requireAuth);

router.get("/list", chatReadRateLimit, getAllChats);
router.get("/media", chatReadRateLimit, getUserMedia);
router.post("/new", chatRateLimit, createChat);
router.delete("/", chatRateLimit, deleteAllChats);

router.get("/:id", chatReadRateLimit, getChatById);
router.patch("/:id/title", chatRateLimit, updateChatTitle);
router.post("/:id/generate-title", chatRateLimit, generateChatTitleForChat);
router.post("/:id/pin", chatRateLimit, pinChat);
router.post("/:id/unpin", chatRateLimit, unpinChat);
router.get("/:id/share", chatReadRateLimit, getChatShareStatus);
router.post("/:id/share", chatRateLimit, shareChat);
router.post("/:id/unshare", chatRateLimit, unshareChat);
router.delete("/:id/share", chatRateLimit, unshareChat);
router.delete("/:id", chatRateLimit, deleteChat);

router.put("/:id", chatRateLimit, renameChat); // legacy alias

router.post("/", chatRateLimit, usageGuard("chat"), createOrUpdateChat);

export default router;
