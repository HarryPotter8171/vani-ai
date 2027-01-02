import {
  hasGeminiApiKey,
  hasVertexConfig,
  resolveGeminiAuthMode,
} from "../../config/gcpCredentials.js";
import { CHAT_MODEL, getGeminiClient } from "../../services/geminiClient.js";

/**
 * Web search priority:
 * 1. TAVILY_API_KEY (if configured and succeeds; auth/HTTP errors fall through)
 * 2. OPENROUTER_API_KEY via perplexity/sonar (works with zero extra search keys)
 * 3. Vertex / Gemini Google Search grounding (only when Gemini credentials exist)
 */
async function searchWithTavily(query) {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return null;

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: key,
      query,
      search_depth: "basic",
      max_results: 5,
      include_answer: true,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) throw new Error(`Tavily search failed (${res.status})`);
  const data = await res.json();
  return {
    provider: "tavily",
    answer: data.answer || "",
    results: (data.results || []).slice(0, 5).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content,
    })),
  };
}

async function searchWithOpenRouterSonar(query) {
  const key = String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!key) return null;

  const baseUrl = String(
    process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"
  ).replace(/\/+$/, "");

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://vani-ai-ten.vercel.app",
      "X-Title": "VANI AI",
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_SEARCH_MODEL || "perplexity/sonar",
      messages: [
        {
          role: "system",
          content:
            "Search the live web and provide a concise, factual, up-to-date briefing with dates and key developments.",
        },
        { role: "user", content: query },
      ],
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    throw new Error(`OpenRouter search failed (${res.status})`);
  }
  const data = await res.json();
  const findings = data?.choices?.[0]?.message?.content || "";
  const rawCitations = Array.isArray(data?.citations)
    ? data.citations
    : Array.isArray(data?.choices?.[0]?.message?.annotations)
      ? data.choices[0].message.annotations
          .map((a) => a?.url_citation?.url || a?.url)
          .filter(Boolean)
      : [];

  const sources = rawCitations
    .slice(0, 8)
    .map((item) =>
      typeof item === "string" ? { title: item, url: item } : item
    )
    .filter((s) => s?.url);

  if (!findings.trim()) {
    throw new Error("OpenRouter search returned empty findings");
  }

  return {
    provider: "openrouter_sonar",
    findings,
    sources,
  };
}

function hasGeminiSearchCreds() {
  if (hasGeminiApiKey()) return true;
  return resolveGeminiAuthMode() === "vertex" && hasVertexConfig();
}

async function searchWithGeminiGrounding(query) {
  if (!hasGeminiSearchCreds()) return null;

  const response = await getGeminiClient().models.generateContent({
    model: CHAT_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Perform a web search for the following query and return a concise, factual briefing with key points and source URLs when available.\n\nQuery: ${query}`,
          },
        ],
      },
    ],
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const grounding =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map((c) => ({
      title: c.web?.title,
      url: c.web?.uri,
    })) || [];

  return {
    provider: "google_search_grounding",
    findings: response.text || "",
    sources: grounding.filter((s) => s.url).slice(0, 8),
  };
}

export const webSearchTool = {
  id: "web_search",
  name: "web_search",
  displayName: "Web Search",
  description:
    "Search the live web for up-to-date information. Use for news, facts, prices, docs, current events, or anything that may have changed after your knowledge cutoff.",
  schema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Search query",
      },
    },
    required: ["query"],
    additionalProperties: false,
  },
  async execute(args = {}) {
    const query = String(args.query || "").trim();
    if (!query) return { ok: false, error: "Query is required" };
    if (query.length > 500) return { ok: false, error: "Query too long" };

    const errors = [];

    try {
      const tavily = await searchWithTavily(query);
      if (tavily) return { ok: true, query, ...tavily };
    } catch (err) {
      errors.push(err?.message || "Tavily search failed");
    }

    try {
      const sonar = await searchWithOpenRouterSonar(query);
      if (sonar) return { ok: true, query, ...sonar };
    } catch (err) {
      errors.push(err?.message || "OpenRouter search failed");
    }

    try {
      const grounded = await searchWithGeminiGrounding(query);
      if (grounded) return { ok: true, query, ...grounded };
    } catch (err) {
      errors.push(err?.message || "Gemini grounding failed");
    }

    return {
      ok: false,
      error: errors.length
        ? errors[errors.length - 1]
        : "Web search is not configured (set OPENROUTER_API_KEY or TAVILY_API_KEY).",
      query,
    };
  },
};
