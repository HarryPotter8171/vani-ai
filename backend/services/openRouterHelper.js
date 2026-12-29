/**
 * Lightweight OpenRouter text & SSE completion helper for background services
 * (chat titles, memory extraction/decision, Deep Research, RAG image OCR).
 * Keeps direct Gemini fallback when OPENROUTER_API_KEY is unset.
 */

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

export function hasOpenRouterKey(env = process.env) {
  return Boolean(String(env.OPENROUTER_API_KEY || "").trim());
}

export function getOpenRouterHelperModel(env = process.env) {
  return (
    String(env.OPENROUTER_HELPER_MODEL || "").trim() ||
    "google/gemini-2.5-flash"
  );
}

function buildHeaders() {
  const apiKey = String(process.env.OPENROUTER_API_KEY || "").trim();
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer":
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      "https://vani-ai-ten.vercel.app",
    "X-Title": "VANI AI",
  };
}

/** True when an upstream error looks like a Vertex/provider billing or 403 block. */
export function isBillingOrPermissionError(err) {
  const msg = String(err?.message || err || "");
  const status = Number(err?.status || err?.code || 0);
  return (
    status === 403 ||
    /requires billing|billing to be enabled|PERMISSION_DENIED|403/i.test(msg)
  );
}

/**
 * Single non-streaming completion via OpenRouter.
 * Supports plain text, JSON mode, and optional multimodal image data URIs.
 */
export async function generateOpenRouterText({
  prompt,
  system,
  imageDataUri,
  model,
  temperature = 0.2,
  maxTokens = 1024,
  json = false,
  signal,
} = {}) {
  if (!hasOpenRouterKey()) {
    throw new Error("OPENROUTER_API_KEY is not configured");
  }

  const messages = [];
  if (system && String(system).trim()) {
    messages.push({ role: "system", content: String(system).trim() });
  }
  if (imageDataUri) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: String(prompt || "") },
        { type: "image_url", image_url: { url: imageDataUri } },
      ],
    });
  } else {
    messages.push({ role: "user", content: String(prompt || "") });
  }

  const body = {
    model: model || getOpenRouterHelperModel(),
    messages,
    temperature,
    max_tokens: maxTokens,
    ...(json ? { response_format: { type: "json_object" } } : {}),
  };

  const res = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const err = new Error(
      `OpenRouter helper error (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`
    );
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("")
      .trim();
  }
  return String(content || "").trim();
}

/**
 * Progressive SSE text streaming via OpenRouter (used by Deep Research reports).
 */
export async function streamOpenRouterText({
  prompt,
  system,
  model,
  temperature = 0.25,
  maxTokens = 4096,
  signal,
  onDelta,
} = {}) {
  if (!hasOpenRouterKey()) {
    throw new Error("OPENROUTER_API_KEY is not configured");
  }

  const messages = [];
  if (system && String(system).trim()) {
    messages.push({ role: "system", content: String(system).trim() });
  }
  messages.push({ role: "user", content: String(prompt || "") });

  const res = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      ...buildHeaders(),
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      model: model || getOpenRouterHelperModel(),
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    const err = new Error(
      `OpenRouter stream error (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`
    );
    err.status = res.status;
    throw err;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            onDelta?.(delta);
          }
        } catch {
          /* ignore malformed SSE chunk */
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }

  return fullText;
}
