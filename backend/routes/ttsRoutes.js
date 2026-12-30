import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import {
  listTtsVoices,
  textToSpeech,
  ELEVENLABS_RATE_LIMIT_MAX,
  ELEVENLABS_RATE_LIMIT_WINDOW_MS,
} from "../controllers/ttsController.js";

const router = express.Router();

const ttsRateLimit = createRateLimiter({
  windowMs: ELEVENLABS_RATE_LIMIT_WINDOW_MS,
  max: ELEVENLABS_RATE_LIMIT_MAX,
  message: "Too many speech requests. Please wait a moment.",
  keyFn: (req) => req.user?.id || req.ip || "unknown",
  prefix: "rl:tts",
});

router.use(requireAuth);

/** GET /api/tts/voices — curated ElevenLabs voices for Read Aloud. */
router.get("/voices", listTtsVoices);

/** POST /api/tts — stream ElevenLabs MP3 for message read-aloud. */
router.post("/", ttsRateLimit, textToSpeech);

export default router;
