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
    "google/gemini-3.1-flash-lite"
  );
}

export function getOpenRouterImageModel(env = process.env) {
  return (
    String(env.OPENROUTER_IMAGE_MODEL || "").trim() ||
    "google/gemini-3.1-flash-image"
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

/**
 * Extract the first generated image (data URI or remote URL) + companion text
 * from an OpenRouter chat/completions response with `modalities: ["image", "text"]`.
 */
export function extractOpenRouterImagePayload(data) {
  const message = data?.choices?.[0]?.message || {};
  const candidates = [];

  if (Array.isArray(message.images)) {
    for (const img of message.images) {
      if (typeof img === "string") candidates.push(img);
      else if (img?.image_url?.url) candidates.push(img.image_url.url);
      else if (img?.url) candidates.push(img.url);
    }
  }

  let modelText = "";
  if (typeof message.content === "string") {
    modelText = message.content.trim();
  } else if (Array.isArray(message.content)) {
    const texts = [];
    for (const part of message.content) {
      if (typeof part === "string") texts.push(part);
      else if (part?.type === "text" && part.text) texts.push(part.text);
      else if (part?.type === "image_url" && part.image_url?.url) {
        candidates.push(part.image_url.url);
      }
    }
    modelText = texts.join("\n").trim();
  }

  const imageUrl = candidates.find(
    (u) => typeof u === "string" && u.trim().length > 0
  );
  if (!imageUrl) {
    return {
      ok: false,
      modelText: modelText || undefined,
      error:
        (modelText && modelText.slice(0, 280)) ||
        "Image generation returned no image.",
    };
  }

  const dataUriMatch = imageUrl.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    return {
      ok: true,
      mimeType: dataUriMatch[1].toLowerCase(),
      imageBase64: dataUriMatch[2].replace(/\s+/g, ""),
      modelText: modelText || undefined,
    };
  }

  if (/^https?:\/\//i.test(imageUrl)) {
    return {
      ok: true,
      remoteUrl: imageUrl,
      modelText: modelText || undefined,
    };
  }

  return {
    ok: false,
    modelText: modelText || undefined,
    error: "Image generation returned an unsupported image format.",
  };
}

/**
 * Generate or edit an image via OpenRouter (`google/gemini-3.1-flash-image`).
 * Supports text-to-image and image-to-image editing via optional `imageDataUri`.
 */
export async function generateOpenRouterImage({
  prompt,
  imageDataUri,
  aspectRatio,
  model,
  signal,
} = {}) {
  if (!hasOpenRouterKey()) {
    throw new Error("OPENROUTER_API_KEY is not configured");
  }

  const resolvedModel = model || getOpenRouterImageModel();
  const aspectHint = aspectRatio
    ? ` Use a ${aspectRatio} aspect ratio composition.`
    : "";
  const content = imageDataUri
    ? [
        { type: "image_url", image_url: { url: imageDataUri } },
        { type: "text", text: String(prompt || "") },
      ]
    : `Generate an image for this request.${aspectHint}\n\n${String(prompt || "")}`;

  const res = await fetch(OPENROUTER_API_URL, {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify({
      model: resolvedModel,
      messages: [{ role: "user", content }],
      modalities: ["image", "text"],
    }),
    signal,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const err = new Error(
      `OpenRouter image error (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ""}`
    );
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const extracted = extractOpenRouterImagePayload(data);
  if (!extracted.ok) {
    return { ...extracted, model: resolvedModel };
  }

  if (extracted.remoteUrl && !extracted.imageBase64) {
    const imgRes = await fetch(extracted.remoteUrl, { signal });
    if (!imgRes.ok) {
      return {
        ok: false,
        error: "Unable to download generated image.",
        model: resolvedModel,
      };
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    return {
      ok: true,
      mimeType: imgRes.headers.get("content-type")?.split(";")[0]?.trim() || "image/png",
      imageBase64: buf.toString("base64"),
      modelText: extracted.modelText,
      model: resolvedModel,
    };
  }

  return {
    ok: true,
    mimeType: extracted.mimeType || "image/png",
    imageBase64: extracted.imageBase64,
    modelText: extracted.modelText,
    model: resolvedModel,
  };
}
