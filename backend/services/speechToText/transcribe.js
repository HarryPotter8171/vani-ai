import { getGeminiClient } from "../geminiClient.js";
import { isBillingOrPermissionError } from "../openRouterHelper.js";
import { STT_MODEL, STT_SYSTEM_PROMPT } from "./config.js";

async function transcribeViaWhisper({ endpoint, apiKey, model, buffer, mimeType, languageHint }) {
  const ext = mimeType.includes("mp4") || mimeType.includes("m4a")
    ? "m4a"
    : mimeType.includes("wav")
      ? "wav"
      : mimeType.includes("ogg")
        ? "ogg"
        : mimeType.includes("mpeg") || mimeType.includes("mp3")
          ? "mp3"
          : "webm";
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
    language: languageHint && languageHint !== "auto" ? normalizeLanguage(languageHint) : detectLanguageHint(transcript),
    confidence: transcript ? 0.9 : 0,
    model,
    mimeType,
    bytes: buffer.length,
  };
}

/**
 * Normalize Gemini text into a structured STT result.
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
 * Transcribe an audio buffer with Gemini multimodal understanding.
 * @param {{ buffer: Buffer, mimeType: string, languageHint?: string }} input
 */
export async function transcribeAudio({ buffer, mimeType, languageHint }) {
  if (!buffer?.length) {
    const err = new Error("Audio payload is empty.");
    err.status = 400;
    err.code = "EMPTY_AUDIO";
    throw err;
  }

  const base64 = buffer.toString("base64");
  const mime = (mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";

  const groqKey = String(process.env.GROQ_API_KEY || "").trim();
  if (groqKey) {
    return transcribeViaWhisper({
      endpoint: "https://api.groq.com/openai/v1/audio/transcriptions",
      apiKey: groqKey,
      model: "whisper-large-v3-turbo",
      buffer,
      mimeType: mime,
      languageHint,
    });
  }

  const openaiKey = String(process.env.OPENAI_API_KEY || "").trim();
  if (openaiKey) {
    return transcribeViaWhisper({
      endpoint: "https://api.openai.com/v1/audio/transcriptions",
      apiKey: openaiKey,
      model: "whisper-1",
      buffer,
      mimeType: mime,
      languageHint,
    });
  }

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
    if (isBillingOrPermissionError(err)) {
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
