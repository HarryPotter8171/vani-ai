import { getGeminiClient } from "../geminiClient.js";
import {
  getOpenRouterHelperModel,
  hasOpenRouterKey,
  isBillingOrPermissionError,
} from "../openRouterHelper.js";
import { STT_MODEL, STT_SYSTEM_PROMPT } from "./config.js";

const OPENROUTER_STT_URL = "https://openrouter.ai/api/v1/audio/transcriptions";
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const ELEVENLABS_STT_URL = "https://api.elevenlabs.io/v1/speech-to-text";

export function audioExtForMime(mimeType = "audio/webm") {
  const m = String(mimeType || "").toLowerCase();
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("wav")) return "wav";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("flac")) return "flac";
  return "webm";
}

function mapElevenLabsLanguageCode(hint) {
  const v = String(hint || "").toLowerCase().trim();
  if (v === "hi" || v === "hindi" || v === "hi-in") return "hin";
  if (v === "en" || v === "english" || v === "en-in" || v === "en-us") return "eng";
  // Leave undefined for auto / Hinglish so Scribe auto-detects code-switching.
  return undefined;
}

/**
 * Primary STT when ELEVENLABS_API_KEY is configured: ElevenLabs Scribe.
 * Tries `scribe_v2` first, then falls back to `scribe_v1`.
 */
export async function transcribeViaElevenLabs({
  apiKey,
  buffer,
  mimeType,
  languageHint,
}) {
  const ext = audioExtForMime(mimeType);
  const langCode = mapElevenLabsLanguageCode(languageHint);
  const models = ["scribe_v2", "scribe_v1"];
  let lastErr = null;

  for (const modelId of models) {
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: mimeType }), `audio.${ext}`);
    form.append("model_id", modelId);
    if (langCode) form.append("language_code", langCode);

    const res = await fetch(ELEVENLABS_STT_URL, {
      method: "POST",
      headers: { "xi-api-key": apiKey },
      body: form,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      const err = new Error(
        `ElevenLabs Scribe failed (${res.status})${detail ? `: ${detail.slice(0, 160)}` : ""}`
      );
      err.status = res.status;
      lastErr = err;
      // Only try next model on model-not-found / bad-request; stop on auth errors.
      if (res.status === 401 || res.status === 403) break;
      continue;
    }

    const data = await res.json();
    const transcript = String(data?.text || "").trim();
    const rawLang = data?.language_code || languageHint;
    return {
      transcript,
      language:
        rawLang && rawLang !== "auto"
          ? normalizeLanguage(
              rawLang === "hin" ? "hi" : rawLang === "eng" ? "en" : rawLang
            )
          : detectLanguageHint(transcript),
      confidence: clampConfidence(data?.language_probability ?? (transcript ? 0.92 : 0)),
      model: modelId,
      mimeType,
      bytes: buffer.length,
    };
  }

  throw lastErr || new Error("ElevenLabs Scribe transcription failed");
}

/**
 * Secondary STT when OPENROUTER_API_KEY is configured:
 *   1. OpenRouter `/api/v1/audio/transcriptions` with `elevenlabs/scribe-v3`
 *   2. Fallback to multimodal `input_audio` chat completion via `google/gemini-3.1-flash-lite`
 */
export async function transcribeViaOpenRouter({
  apiKey,
  buffer,
  mimeType,
  languageHint,
}) {
  const ext = audioExtForMime(mimeType);
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "HTTP-Referer":
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      "https://vani-ai-ten.vercel.app",
    "X-Title": "VANI AI",
  };

  // Attempt 1: dedicated OpenRouter STT endpoint with ElevenLabs Scribe v3.
  try {
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: mimeType }), `audio.${ext}`);
    form.append("model", "elevenlabs/scribe-v3");
    if (languageHint === "hi" || languageHint === "en") {
      form.append("language", languageHint);
    }
    const res = await fetch(OPENROUTER_STT_URL, {
      method: "POST",
      headers,
      body: form,
    });
    if (res.ok) {
      const data = await res.json();
      const transcript = String(data?.text || "").trim();
      return {
        transcript,
        language:
          languageHint && languageHint !== "auto"
            ? normalizeLanguage(languageHint)
            : detectLanguageHint(transcript),
        confidence: transcript ? 0.92 : 0,
        model: "elevenlabs/scribe-v3",
        mimeType,
        bytes: buffer.length,
      };
    }
  } catch (err) {
    console.warn("[stt] OpenRouter transcription endpoint fallback:", err?.message || err);
  }

  // Attempt 2: multimodal audio input via Gemini 3.1 Flash Lite on OpenRouter.
  const helperModel = getOpenRouterHelperModel();
  const hint =
    languageHint && languageHint !== "auto"
      ? `\nPreferred language hint: ${languageHint}.`
      : "\nAuto-detect Hindi, English, or Hinglish.";
  const format = ext === "m4a" ? "mp4" : ext === "mp3" ? "mp3" : ext === "wav" ? "wav" : "webm";

  const chatRes = await fetch(OPENROUTER_CHAT_URL, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: helperModel,
      temperature: 0.1,
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `${STT_SYSTEM_PROMPT}${hint}` },
            {
              type: "input_audio",
              input_audio: {
                data: buffer.toString("base64"),
                format,
              },
            },
          ],
        },
      ],
    }),
  });

  if (!chatRes.ok) {
    const detail = await chatRes.text().catch(() => "");
    const err = new Error(
      `OpenRouter STT failed (${chatRes.status})${detail ? `: ${detail.slice(0, 160)}` : ""}`
    );
    err.status = chatRes.status;
    throw err;
  }

  const data = await chatRes.json();
  const raw = data?.choices?.[0]?.message?.content || "";
  const parsed = parseTranscriptResponse(Array.isArray(raw) ? raw.map((p) => p?.text || "").join("") : raw);
  return {
    ...parsed,
    model: helperModel,
    mimeType,
    bytes: buffer.length,
  };
}

async function transcribeViaWhisper({ endpoint, apiKey, model, buffer, mimeType, languageHint }) {
  const ext = audioExtForMime(mimeType);
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mimeType }), `audio.${ext}`);
  form.append("model", model);
  if (languageHint === "hi" || languageHint === "en") {
    form.append("language", languageHint);
  }
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) {
    const err = new Error(`Whisper transcription failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const transcript = String(data?.text || "").trim();
  return {
    transcript,
    language:
      languageHint && languageHint !== "auto"
        ? normalizeLanguage(languageHint)
        : detectLanguageHint(transcript),
    confidence: transcript ? 0.9 : 0,
    model,
    mimeType,
    bytes: buffer.length,
  };
}

/**
 * Normalize model text into a structured STT result.
 * @param {string} raw
 * @returns {{ transcript: string, language: string, confidence: number }}
 */
function parseTranscriptResponse(raw) {
  const text = String(raw || "").trim();
  if (!text) {
    return { transcript: "", language: "unknown", confidence: 0 };
  }

  // Prefer JSON when the model cooperates.
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const transcript = String(parsed.transcript ?? parsed.text ?? "").trim();
      const language = normalizeLanguage(parsed.language);
      const confidence = clampConfidence(parsed.confidence);
      if (transcript) return { transcript, language, confidence };
    } catch {
      // fall through to plain-text handling
    }
  }

  // Strip accidental markdown fences / labels.
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/^(?:transcript|transcription)\s*:\s*/i, "")
    .trim();

  return {
    transcript: cleaned,
    language: detectLanguageHint(cleaned),
    confidence: cleaned ? 0.7 : 0,
  };
}

function normalizeLanguage(value) {
  const v = String(value || "")
    .toLowerCase()
    .trim();
  if (v === "hi" || v === "hindi" || v === "hi-in") return "hi";
  if (v === "en" || v === "english" || v === "en-in" || v === "en-us") return "en";
  if (
    v === "hi-en" ||
    v === "en-hi" ||
    v === "hinglish" ||
    v === "mixed" ||
    v === "code-mixed"
  ) {
    return "hi-en";
  }
  return "unknown";
}

function clampConfidence(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.75;
  return Math.min(1, Math.max(0, n));
}

/** Lightweight heuristic when the model omits a language tag. */
function detectLanguageHint(text) {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const hasLatin = /[A-Za-z]/.test(text);
  if (hasDevanagari && hasLatin) return "hi-en";
  if (hasDevanagari) return "hi";
  if (hasLatin) return "en";
  return "unknown";
}

/**
 * Transcribe an audio buffer using the best configured provider:
 *   1. ElevenLabs Scribe (`ELEVENLABS_API_KEY`) — best for Hindi / Hinglish / English
 *   2. OpenRouter STT (`OPENROUTER_API_KEY` → `elevenlabs/scribe-v3` or Gemini 3.1 Flash Lite audio)
 *   3. Groq Whisper (`GROQ_API_KEY`)
 *   4. OpenAI Whisper (`OPENAI_API_KEY`)
 *   5. Direct Gemini / Vertex fallback
 *
 * @param {{ buffer: Buffer, mimeType: string, languageHint?: string }} input
 */
export async function transcribeAudio({ buffer, mimeType, languageHint }) {
  if (!buffer?.length) {
    const err = new Error("Audio payload is empty.");
    err.status = 400;
    err.code = "EMPTY_AUDIO";
    throw err;
  }

  const mime = (mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";
  let lastError = null;

  const elevenKey = String(process.env.ELEVENLABS_API_KEY || "").trim();
  if (elevenKey) {
    try {
      return await transcribeViaElevenLabs({
        apiKey: elevenKey,
        buffer,
        mimeType: mime,
        languageHint,
      });
    } catch (err) {
      lastError = err;
      console.warn("[stt] ElevenLabs Scribe failed, trying next provider:", err?.message || err);
    }
  }

  const openRouterKey = hasOpenRouterKey()
    ? String(process.env.OPENROUTER_API_KEY || "").trim()
    : "";
  if (openRouterKey) {
    try {
      return await transcribeViaOpenRouter({
        apiKey: openRouterKey,
        buffer,
        mimeType: mime,
        languageHint,
      });
    } catch (err) {
      lastError = err;
      console.warn("[stt] OpenRouter STT failed, trying next provider:", err?.message || err);
    }
  }

  const groqKey = String(process.env.GROQ_API_KEY || "").trim();
  if (groqKey) {
    try {
      return await transcribeViaWhisper({
        endpoint: "https://api.groq.com/openai/v1/audio/transcriptions",
        apiKey: groqKey,
        model: "whisper-large-v3-turbo",
        buffer,
        mimeType: mime,
        languageHint,
      });
    } catch (err) {
      lastError = err;
      console.warn("[stt] Groq Whisper failed, trying next provider:", err?.message || err);
    }
  }

  const openaiKey = String(process.env.OPENAI_API_KEY || "").trim();
  if (openaiKey) {
    try {
      return await transcribeViaWhisper({
        endpoint: "https://api.openai.com/openai/v1/audio/transcriptions",
        apiKey: openaiKey,
        model: "whisper-1",
        buffer,
        mimeType: mime,
        languageHint,
      });
    } catch (err) {
      lastError = err;
      console.warn("[stt] OpenAI Whisper failed, trying Gemini fallback:", err?.message || err);
    }
  }

  const base64 = buffer.toString("base64");
  const hint =
    languageHint && languageHint !== "auto"
      ? `\nPreferred language hint: ${languageHint}.`
      : "\nAuto-detect Hindi, English, or Hinglish.";

  let response;
  try {
    const ai = getGeminiClient();
    response = await ai.models.generateContent({
      model: STT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: mime, data: base64 } },
            {
              text: `${STT_SYSTEM_PROMPT}${hint}`,
            },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        maxOutputTokens: 2048,
      },
    });
  } catch (err) {
    if (isBillingOrPermissionError(err) || lastError) {
      const friendly = new Error(
        "Voice transcription is temporarily unavailable. Please try typing your message."
      );
      friendly.status = 503;
      friendly.code = "STT_UNAVAILABLE";
      throw friendly;
    }
    throw err;
  }

  const raw =
    response?.text ||
    response?.candidates?.[0]?.content?.parts
      ?.map((p) => p?.text || "")
      .join("") ||
    "";

  const result = parseTranscriptResponse(raw);
  return {
    ...result,
    model: STT_MODEL,
    mimeType: mime,
    bytes: buffer.length,
  };
}
