import { CHAT_MODEL } from "../services/geminiClient.js";
import { planMeetsMinimum } from "../billing/featureMatrix.ts";
import type {
  ContentMessage,
  ModelCapability,
  ModelInfo,
  ProviderId,
  ProviderStreamEvent,
  StreamUsage,
  ToolDeclaration,
} from "../providers/types.ts";
import { contentsHaveVision } from "../providers/shared/content.ts";
import {
  INTENT_CAPABILITIES,
  scoreModelForCapabilities,
} from "./CapabilityMatrix.ts";
import { estimateCostUsd } from "./CostEstimator.ts";
import { providerRegistry, ProviderRegistry } from "./ProviderRegistry.ts";
import { recordModelMetrics } from "./metricsStore.ts";

/** Pro+ default when user has not picked an explicit non-default model. */
const PRIORITY_MODEL_KEY =
  process.env.VANI_PRIORITY_MODEL || "gemini/gemini-2.5-pro";

const OPENROUTER_DEFAULT_KEY = "openrouter/google/gemini-3.1-flash-lite";
const OPENROUTER_FAST_MINI_KEY = "openrouter/openai/gpt-5.6-luna";
const OPENROUTER_DEEPSEEK_KEY = "openrouter/deepseek/deepseek-v4.1-flash-1214";
const OPENROUTER_REASONING_KEY = "openrouter/google/gemini-4-hydrogen";
const OPENROUTER_CODING_KEY = "openrouter/anthropic/claude-sonnet-5.6";
const OPENROUTER_CREATIVE_KEY = "openrouter/openai/gpt-5.6-terra";
const OPENROUTER_SEARCH_KEY = "openrouter/perplexity/sonar";
const OPENROUTER_LLAMA_KEY = "openrouter/meta-llama/llama-4-maverick";

const OPENROUTER_LEGACY_MODEL_MAP: Record<string, string> = {
  gemini: OPENROUTER_DEFAULT_KEY,
  "gemini/gemini-2.5-flash": OPENROUTER_DEFAULT_KEY,
  "gemini/gemini-3.1-flash-lite": OPENROUTER_DEFAULT_KEY,
  "gemini/gemini-2.5-pro": OPENROUTER_REASONING_KEY,
  "gemini/gemini-2.0-flash": OPENROUTER_DEFAULT_KEY,
  "gemini-2.5-flash": OPENROUTER_DEFAULT_KEY,
  "gemini-2.5-pro": OPENROUTER_REASONING_KEY,
  "gemini-2.0-flash": OPENROUTER_DEFAULT_KEY,
  "google/gemini-2.5-flash": OPENROUTER_DEFAULT_KEY,
  "openrouter/google/gemini-2.5-flash": OPENROUTER_DEFAULT_KEY,
  "google/gemini-2.5-pro": OPENROUTER_REASONING_KEY,
  "openrouter/google/gemini-2.5-pro": OPENROUTER_REASONING_KEY,
  "anthropic/claude-sonnet-4": OPENROUTER_CODING_KEY,
  "anthropic/claude-sonnet-4-0": OPENROUTER_CODING_KEY,
  "anthropic/claude-sonnet-4-5": OPENROUTER_CODING_KEY,
  "openrouter/anthropic/claude-sonnet-4": OPENROUTER_CODING_KEY,
  "openrouter/anthropic/claude-sonnet-4-5": OPENROUTER_CODING_KEY,
  "openai/gpt-4o": OPENROUTER_CREATIVE_KEY,
  "openrouter/openai/gpt-4o": OPENROUTER_CREATIVE_KEY,
  "openai/gpt-4o-mini": OPENROUTER_FAST_MINI_KEY,
  "openrouter/openai/gpt-4o-mini": OPENROUTER_FAST_MINI_KEY,
  "openai/gpt-4.1": OPENROUTER_CREATIVE_KEY,
  "openrouter/openai/gpt-4.1": OPENROUTER_CREATIVE_KEY,
  "meta-llama/llama-3.3-70b-instruct": OPENROUTER_LLAMA_KEY,
  "openrouter/meta-llama/llama-3.3-70b-instruct": OPENROUTER_LLAMA_KEY,
};

function isOpenRouterActive(): boolean {
  return Boolean(String(process.env.OPENROUTER_API_KEY || "").trim());
}

/** Detect trivial greetings / acknowledgements so Auto & Pro priority never over-route to Pro reasoning models. */
function isSimpleGreeting(text: string): boolean {
  const normalized = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized || normalized.length > 40) return false;
  return /^(hi+|hey+|heyy+|hello+|helo+|hlo+|yo+|hola|namaste|sup|wassup|what'?s up|good morning|good afternoon|good evening|good night|gm|gn|how are you|how r u|kaise ho|kya haal|thanks|thank you|thx|ok|okay|hmm+|bye|goodbye)(\s+(vani|ai|bro|buddy|friend|there))?$/.test(
    normalized
  );
}

function openRouterUpstreamFamily(model: ModelInfo): string {
  const slash = model.id.indexOf("/");
  return slash > 0 ? model.id.slice(0, slash) : model.id;
}

export interface RouteDecision {
  model: ModelInfo;
  reason: string;
  /** Ordered fallbacks if the primary fails. */
  fallbacks: ModelInfo[];
}

export interface RouteRequest {
  /** Explicit model key (`provider/model`), `auto`, or legacy `gemini`. */
  model?: string | null;
  /** Project default model (used when request model unset). */
  projectModel?: string | null;
  /** Chat sticky model. */
  chatModel?: string | null;
  userMessage?: string;
  contents?: ContentMessage[];
  requireVision?: boolean;
  requireTools?: boolean;
  preferOffline?: boolean;
  preferWebSearch?: boolean;
  /** Subscription plan — enables priority model routing for Pro+. */
  planId?: string | null;
  /** Explicit override; defaults to planId >= pro. */
  priorityRouting?: boolean;
}

const FALLBACK_ORDER: ProviderId[] = [
  "gemini",
  "openai",
  "anthropic",
  "openrouter",
  "groq",
  "ollama",
];

export class ModelRouter {
  registry: ProviderRegistry;

  constructor(registry: ProviderRegistry = providerRegistry) {
    this.registry = registry;
  }

  /**
   * Resolve which model to use.
   * Priority: request model → chat model → project model → auto/env default.
   */
  resolve(req: RouteRequest = {}): RouteDecision {
    const openRouterActive = isOpenRouterActive();
    const rawExplicit =
      req.model ||
      (req.chatModel && req.chatModel !== "gemini" ? req.chatModel : null) ||
      (req.projectModel && req.projectModel !== "gemini"
        ? req.projectModel
        : null);

    const explicit =
      openRouterActive && rawExplicit
        ? this.remapForOpenRouter(rawExplicit)
        : rawExplicit;

    const wantsAuto =
      explicit === "auto" ||
      (!explicit && process.env.VANI_AUTO_ROUTE === "true");

    if (explicit && explicit !== "auto" && !(openRouterActive && explicit === "gemini")) {
      const model = this.registry.resolveModelKey(explicit);
      if (model?.enabled) {
        return {
          model,
          reason: "user_selected",
          fallbacks: this.buildFallbacks(model, req),
        };
      }
      // Requested model not configured — fall through to auto/default.
    }

    if (wantsAuto) {
      const auto = this.autoRoute(req);
      if (auto) return auto;
    }

    const priorityEnabled =
      req.priorityRouting === true ||
      (req.priorityRouting !== false &&
        !!req.planId &&
        planMeetsMinimum(req.planId, "pro"));

    // Pro+ priority routing: prefer a higher-tier model when no explicit pick,
    // except for trivial greetings where fast Flash gives instant replies.
    if (
      priorityEnabled &&
      (!explicit || explicit === "gemini" || explicit === "auto") &&
      !isSimpleGreeting(req.userMessage || "")
    ) {
      const priorityKey = openRouterActive
        ? process.env.VANI_PRIORITY_MODEL || OPENROUTER_REASONING_KEY
        : PRIORITY_MODEL_KEY;
      const priority =
        this.registry.resolveModelKey(priorityKey) ||
        this.registry.resolveModelKey(
          openRouterActive ? OPENROUTER_REASONING_KEY : "gemini/gemini-2.5-pro"
        );
      if (priority?.enabled) {
        return {
          model: priority,
          reason: "priority_plan",
          fallbacks: this.buildFallbacks(priority, req),
        };
      }
    }

    // Unified OpenRouter mode: default to Gemini 2.5 Flash via OpenRouter so
    // unbilled direct Vertex / dead direct keys are never hit.
    if (
      openRouterActive &&
      (!explicit || explicit === "gemini" || explicit === "auto")
    ) {
      const openRouterDefault = this.registry.resolveModelKey(
        OPENROUTER_DEFAULT_KEY
      );
      if (openRouterDefault?.enabled) {
        return {
          model: openRouterDefault,
          reason:
            explicit === "auto"
              ? "auto_default_openrouter"
              : "default_openrouter",
          fallbacks: this.buildFallbacks(openRouterDefault, req),
        };
      }
    }

    // Legacy "gemini" chat/project defaults → keep Gemini as primary.
    if (!explicit || explicit === "gemini" || explicit === "auto") {
      const gemini = this.registry.resolveModelKey("gemini");
      if (gemini?.enabled) {
        return {
          model: gemini,
          reason: explicit === "auto" ? "auto_default_gemini" : "default_gemini",
          fallbacks: this.buildFallbacks(gemini, req),
        };
      }
    }

    // Absolute fallback — env chat model / gemini flash / first configured.
    const fallback =
      (openRouterActive
        ? this.registry.resolveModelKey(OPENROUTER_DEFAULT_KEY)
        : null) ||
      this.registry.resolveModelKey(`gemini/${CHAT_MODEL}`) ||
      this.registry.resolveModelKey("gemini") ||
      this.registry.listModels({ configuredOnly: true })[0];

    if (!fallback) {
      throw new Error(
        "No AI providers are configured. Set OPENROUTER_API_KEY, GOOGLE_CLOUD_*, or another provider API key."
      );
    }

    return {
      model: fallback,
      reason: "default_fallback",
      fallbacks: this.buildFallbacks(fallback, req),
    };
  }

  private remapForOpenRouter(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "auto") {
      return trimmed;
    }
    const mapped = OPENROUTER_LEGACY_MODEL_MAP[trimmed];
    if (mapped) {
      if (trimmed.startsWith("openrouter/")) {
        return mapped;
      }
      if (
        trimmed === "gemini" ||
        trimmed.startsWith("gemini/") ||
        trimmed.startsWith("gemini-") ||
        trimmed.startsWith("google/") ||
        trimmed.startsWith("meta-llama/")
      ) {
        return mapped;
      }
      const slash = trimmed.indexOf("/");
      const directProvider =
        slash > 0 ? (trimmed.slice(0, slash) as ProviderId) : null;
      const directAdapter = directProvider
        ? this.registry.get(directProvider)
        : null;
      if (!directAdapter?.isConfigured()) {
        return mapped;
      }
    }
    if (
      trimmed === "gemini" ||
      trimmed.startsWith("gemini/") ||
      trimmed.startsWith("gemini-")
    ) {
      return OPENROUTER_DEFAULT_KEY;
    }
    return trimmed;
  }

  /** Heuristic routing by prompt intent + required capabilities. */
  autoRoute(req: RouteRequest): RouteDecision | null {
    const openRouterActive = isOpenRouterActive();
    const intent = this.detectIntent(req.userMessage || "");

    if (openRouterActive) {
      if (req.preferWebSearch) {
        const searchModel = this.registry.resolveModelKey(OPENROUTER_SEARCH_KEY);
        if (searchModel?.enabled) {
          return {
            model: searchModel,
            reason: "auto:web_search",
            fallbacks: this.buildFallbacks(searchModel, req),
          };
        }
      }
      if (isSimpleGreeting(req.userMessage || "")) {
        const fastDefault = this.registry.resolveModelKey(OPENROUTER_DEFAULT_KEY);
        if (fastDefault?.enabled) {
          return {
            model: fastDefault,
            reason: "auto:greeting",
            fallbacks: this.buildFallbacks(fastDefault, req),
          };
        }
      }
      if (intent === "offline") {
        const ollama = this.registry
          .listModels({ configuredOnly: true })
          .find((m) => m.provider === "ollama");
        if (ollama) {
          return {
            model: ollama,
            reason: "auto:offline",
            fallbacks: this.buildFallbacks(ollama, req),
          };
        }
      }
      const targetKey =
        intent === "coding"
          ? OPENROUTER_CODING_KEY
          : intent === "reasoning"
            ? OPENROUTER_REASONING_KEY
            : intent === "creative"
              ? OPENROUTER_CREATIVE_KEY
              : OPENROUTER_DEFAULT_KEY;
      const target = this.registry.resolveModelKey(targetKey);
      if (target?.enabled) {
        return {
          model: target,
          reason: `auto:${intent || "general"}`,
          fallbacks: this.buildFallbacks(target, req),
        };
      }
    }

    const needed = this.detectCapabilities(req);
    const candidates = this.registry
      .listModels({ configuredOnly: true })
      .map((m) => ({ model: m, score: scoreModelForCapabilities(m, needed) }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score);

    if (!candidates.length) return null;

    // Intent-specific preferred providers (examples from the brief).
    const preferredProvider = intentPreferredProvider(intent);
    if (preferredProvider) {
      const preferred = candidates.find(
        (c) => c.model.provider === preferredProvider
      );
      if (preferred) {
        return {
          model: preferred.model,
          reason: `auto:${intent || needed.join("+")}`,
          fallbacks: this.buildFallbacks(preferred.model, req),
        };
      }
    }

    const best = candidates[0];
    return {
      model: best.model,
      reason: `auto:${intent || needed.join("+") || "general"}`,
      fallbacks: this.buildFallbacks(best.model, req),
    };
  }

  detectCapabilities(req: RouteRequest): ModelCapability[] {
    const caps: ModelCapability[] = ["chat", "streaming"];
    if (req.requireTools !== false) caps.push("tools");
    if (
      req.requireVision ||
      (req.contents && contentsHaveVision(req.contents))
    ) {
      caps.push("vision");
    }
    if (req.preferOffline) caps.push("offline");

    const intent = this.detectIntent(req.userMessage || "");
    if (intent && INTENT_CAPABILITIES[intent]) {
      caps.push(INTENT_CAPABILITIES[intent]);
    }
    return caps;
  }

  detectIntent(text: string): string {
    const t = text.toLowerCase();
    if (!t.trim()) return "";
    if (
      /\b(code|coding|debug|refactor|typescript|javascript|python|bug|stack trace|compile)\b/.test(
        t
      )
    ) {
      return "coding";
    }
    if (
      /\b(reason|analyze|prove|step by step|think hard|long.?form analysis|deep dive)\b/.test(
        t
      )
    ) {
      return "reasoning";
    }
    if (
      /\b(story|poem|novel|creative|write a|screenplay|blog post|essay)\b/.test(
        t
      )
    ) {
      return "creative";
    }
    if (/\b(quick|fast|tl;dr|summarize briefly)\b/.test(t)) return "fast";
    if (/\b(offline|local|ollama|air.?gapped)\b/.test(t)) return "offline";
    if (/\b(image|screenshot|photo|diagram|chart|pdf page)\b/.test(t)) {
      return "vision";
    }
    return "";
  }

  buildFallbacks(primary: ModelInfo, req: RouteRequest): ModelInfo[] {
    const needed = this.detectCapabilities(req);
    const out: ModelInfo[] = [];

    if (isOpenRouterActive()) {
      const configured = this.registry.listModels({ configuredOnly: true });
      const preferredLiveFallbacks = [
        OPENROUTER_DEFAULT_KEY,
        OPENROUTER_FAST_MINI_KEY,
        OPENROUTER_DEEPSEEK_KEY,
        OPENROUTER_CODING_KEY,
      ];
      for (const key of preferredLiveFallbacks) {
        if (key === primary.key) continue;
        const candidate = configured.find((m) => m.key === key && m.enabled);
        if (candidate && !out.some((x) => x.key === candidate.key)) {
          out.push(candidate);
        }
      }
      const orCandidates = configured
        .filter(
          (m) =>
            m.provider === "openrouter" &&
            m.key !== primary.key &&
            m.key !== OPENROUTER_SEARCH_KEY
        )
        .map((m) => ({ m, score: scoreModelForCapabilities(m, needed) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score);

      for (const { m } of orCandidates) {
        if (out.some((x) => x.key === m.key)) continue;
        out.push(m);
      }
      for (const providerId of FALLBACK_ORDER) {
        if (providerId === "gemini" || providerId === "openrouter") continue;
        if (providerId === primary.provider) continue;
        const candidates = configured
          .filter((m) => m.provider === providerId)
          .map((m) => ({ m, score: scoreModelForCapabilities(m, needed) }))
          .filter((x) => x.score >= 0)
          .sort((a, b) => b.score - a.score);
        if (candidates[0]) out.push(candidates[0].m);
      }
      return out.slice(0, 3);
    }

    for (const providerId of FALLBACK_ORDER) {
      if (providerId === primary.provider) continue;
      const candidates = this.registry
        .listModels({ configuredOnly: true })
        .filter((m) => m.provider === providerId)
        .map((m) => ({ m, score: scoreModelForCapabilities(m, needed) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score);
      if (candidates[0]) out.push(candidates[0].m);
    }
    return out.slice(0, 3);
  }

  /**
   * Stream a single model turn with automatic failover to alternates.
   * Does NOT run the tool loop — callers (multiProviderAgent) do that.
   */
  async *streamWithFallback(opts: {
    decision: RouteDecision;
    contents: ContentMessage[];
    systemInstruction?: string;
    tools?: ToolDeclaration[];
    toolChoice?: "auto" | "none" | { type: "required"; name: string };
    temperature?: number;
    signal?: { aborted?: boolean } | AbortSignal;
  }): AsyncGenerator<
    | ProviderStreamEvent
    | { type: "route"; decision: RouteDecision; attempt: number }
    | { type: "usage_final"; usage: StreamUsage }
  > {
    const chain = [opts.decision.model, ...opts.decision.fallbacks];
    const started = performance.now();
    let lastError = "All providers failed";

    for (let i = 0; i < chain.length; i += 1) {
      const model = chain[i];
      const adapter = this.registry.get(model.provider);
      if (!adapter?.isConfigured()) continue;

      const attemptDecision: RouteDecision = {
        model,
        reason: i === 0 ? opts.decision.reason : `fallback_from_${chain[0].provider}`,
        fallbacks: chain.slice(i + 1),
      };
      yield { type: "route", decision: attemptDecision, attempt: i };

      let inputTokens = 0;
      let outputTokens = 0;
      let sawContent = false;
      let failed = false;

      try {
        for await (const event of adapter.streamChat({
          model: model.id,
          contents: opts.contents,
          systemInstruction: opts.systemInstruction,
          tools: opts.tools,
          toolChoice: opts.toolChoice,
          temperature: opts.temperature,
          signal: opts.signal,
        })) {
          if (event.type === "error") {
            lastError = event.error;
            failed = Boolean(event.retryable) || i < chain.length - 1;
            if (!failed) {
              yield {
                type: "error",
                error: "We couldn't generate a response. Please try again.",
                retryable: false,
              };
            }
            break;
          }
          if (event.type === "usage") {
            inputTokens = event.usage.inputTokens ?? inputTokens;
            outputTokens = event.usage.outputTokens ?? outputTokens;
          }
          if (event.type === "delta" || event.type === "tool_call") {
            sawContent = true;
          }
          yield event;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        failed = true;
      }

      if (failed && !sawContent && i < chain.length - 1) {
        continue; // retry with next provider
      }

      const latencyMs = Math.round(performance.now() - started);
      const usage: StreamUsage = {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        costUsd: estimateCostUsd({
          modelKey: model.key,
          provider: model.provider,
          inputTokens,
          outputTokens,
        }),
        latencyMs,
        provider: model.provider,
        model: model.id,
        modelKey: model.key,
      };
      recordModelMetrics(usage);
      yield { type: "usage_final", usage };
      return;
    }

    yield {
      type: "error",
      error: /rate-limited|credits/i.test(lastError)
        ? lastError
        : "We couldn't generate a response. Please try again.",
      retryable: false,
    };
  }
}

function intentPreferredProvider(intent: string): ProviderId | null {
  switch (intent) {
    case "coding":
      return "anthropic";
    case "reasoning":
      return "gemini";
    case "creative":
      return "openai";
    case "fast":
      return "groq";
    case "offline":
      return "ollama";
    default:
      return null;
  }
}

export const modelRouter = new ModelRouter();
