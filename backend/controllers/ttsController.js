import {
  ELEVENLABS_VOICES,
  ELEVENLABS_VOICE_ID,
  streamElevenLabsMp3,
  ELEVENLABS_RATE_LIMIT_MAX,
  ELEVENLABS_RATE_LIMIT_WINDOW_MS,
} from "../services/elevenLabsTts.js";

/**
 * GET /api/tts/voices
 * Lists curated ElevenLabs voices for Read Aloud.
 */
export function listTtsVoices(_req, res) {
  return res.json({
    voices: ELEVENLABS_VOICES,
    defaultVoiceId: ELEVENLABS_VOICE_ID,
  });
}

/**
 * POST /api/tts
 * Body: { text: string, voiceId?: string, speed?: number }
 * Streams MP3 audio from ElevenLabs (Flash v2.5).
 */
export async function textToSpeech(req, res) {
  try {
    const { text, voiceId, speed } = req.body || {};
    if (!text || typeof text !== "string") {
      return res.status(400).json({
        error: "text is required.",
        code: "MISSING_TEXT",
      });
    }

    const abort = new AbortController();
    req.on("close", () => {
      abort.abort();
    });

    await streamElevenLabsMp3(
      {
        text,
        voiceId,
        speed,
        signal: abort.signal,
      },
      res
    );
  } catch (err) {
    if (err?.name === "AbortError" || err?.code === "ABORT_ERR") {
      if (!res.headersSent) {
        return res.status(499).end();
      }
      return;
    }
    console.error("[tts]:", err?.code || err?.message || err);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const status = err.status || 500;
    // Generic client errors only — never echo provider/API-key details.
    return res.status(status).json({
      error:
        status === 400
          ? err.message || "Speech synthesis failed."
          : "Speech is temporarily unavailable. Please try again later.",
      code: err.code || "TTS_FAILED",
    });
  }
}

export { ELEVENLABS_RATE_LIMIT_MAX, ELEVENLABS_RATE_LIMIT_WINDOW_MS };
