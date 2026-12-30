import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createOpenRouterProvider } from "../../../providers/openrouter/index.ts";
import { ModelRouter } from "../../../router/ModelRouter.ts";
import { estimateCostUsd } from "../../../router/CostEstimator.ts";
import {
  ProviderRegistry,
  resetProvidersForTests,
} from "../../../router/ProviderRegistry.ts";
import { listModels } from "../../../controllers/modelController.js";

const ENV_KEYS = [
  "OPENROUTER_API_KEY",
  "NEXT_PUBLIC_APP_URL",
  "APP_URL",
  "GOOGLE_CLOUD_PROJECT",
  "GOOGLE_CLOUD_LOCATION",
  "GOOGLE_GENAI_USE_VERTEXAI",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GROQ_API_KEY",
  "OLLAMA_BASE_URL",
  "VANI_AUTO_ROUTE",
  "VANI_PRIORITY_MODEL",
  "VANI_E2E_MODE",
];

function createMockRes() {
  return {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.payload = data;
      return this;
    },
  };
}

describe("OpenRouter unified live catalog & routing", () => {
  let snapshot;

  beforeEach(() => {
    snapshot = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
    for (const k of ENV_KEYS) delete process.env[k];
    process.env.OPENROUTER_API_KEY = "sk-or-test-key";
    // Simulate Render still having unbilled Vertex env vars present.
    process.env.GOOGLE_GENAI_USE_VERTEXAI = "true";
    process.env.GOOGLE_CLOUD_PROJECT = "vani-ai-504209";
    process.env.GOOGLE_CLOUD_LOCATION = "global";
    resetProvidersForTests();
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (snapshot[k] === undefined) delete process.env[k];
      else process.env[k] = snapshot[k];
    }
    resetProvidersForTests();
  });

  it("exposes the 8-model live flagship catalog under OpenRouter", () => {
    const provider = createOpenRouterProvider();
    expect(provider.isConfigured()).toBe(true);
    const ids = provider.listModels().map((m) => m.id);
    expect(ids).toEqual([
      "google/gemini-3.1-flash-lite",
      "google/gemini-4-hydrogen",
      "anthropic/claude-sonnet-5.6",
      "openai/gpt-5.6-terra",
      "openai/gpt-5.6-luna",
      "deepseek/deepseek-v4.1-flash-1214",
      "perplexity/sonar",
      "meta-llama/llama-4-maverick",
    ]);
    expect(provider.listModels().every((m) => m.enabled)).toBe(true);
  });

  it("remaps default, legacy, and retired cached model IDs to live models", () => {
    const router = new ModelRouter(new ProviderRegistry());

    expect(router.resolve({}).model.key).toBe("openrouter/google/gemini-3.1-flash-lite");
    expect(router.resolve({ model: "gemini" }).model.key).toBe(
      "openrouter/google/gemini-3.1-flash-lite"
    );
    expect(router.resolve({ model: "gemini/gemini-2.5-flash" }).model.key).toBe(
      "openrouter/google/gemini-3.1-flash-lite"
    );
    expect(router.resolve({ model: "openrouter/google/gemini-2.5-flash" }).model.key).toBe(
      "openrouter/google/gemini-3.1-flash-lite"
    );
    expect(router.resolve({ model: "openrouter/google/gemini-2.5-pro" }).model.key).toBe(
      "openrouter/google/gemini-4-hydrogen"
    );
    expect(router.resolve({ model: "gemini/gemini-2.5-pro" }).model.key).toBe(
      "openrouter/google/gemini-4-hydrogen"
    );
    expect(router.resolve({ model: "openrouter/anthropic/claude-sonnet-4" }).model.key).toBe(
      "openrouter/anthropic/claude-sonnet-5.6"
    );
    expect(router.resolve({ model: "anthropic/claude-sonnet-4-5" }).model.key).toBe(
      "openrouter/anthropic/claude-sonnet-5.6"
    );
    expect(router.resolve({ model: "openrouter/openai/gpt-4o" }).model.key).toBe(
      "openrouter/openai/gpt-5.6-terra"
    );
    expect(router.resolve({ model: "openrouter/openai/gpt-4o-mini" }).model.key).toBe(
      "openrouter/openai/gpt-5.6-luna"
    );
    expect(
      router.resolve({ model: "openrouter/meta-llama/llama-3.3-70b-instruct" }).model.key
    ).toBe("openrouter/meta-llama/llama-4-maverick");
  });

  it("routes Auto intents cleanly across Gemini, Claude, GPT, and Perplexity Sonar", () => {
    const router = new ModelRouter(new ProviderRegistry());

    expect(
      router.resolve({
        model: "auto",
        userMessage: "Please debug this TypeScript refactor in my code",
      }).model.key
    ).toBe("openrouter/anthropic/claude-sonnet-5.6");

    expect(
      router.resolve({
        model: "auto",
        userMessage: "Please analyze this trade-off step by step",
      }).model.key
    ).toBe("openrouter/google/gemini-4-hydrogen");

    expect(
      router.resolve({
        model: "auto",
        userMessage: "Write a creative short story about stars",
      }).model.key
    ).toBe("openrouter/openai/gpt-5.6-terra");

    expect(
      router.resolve({
        model: "auto",
        userMessage: "Hello! How are you?",
      }).model.key
    ).toBe("openrouter/google/gemini-3.1-flash-lite");

    expect(
      router.resolve({
        model: "auto",
        userMessage: "What happened in AI news today?",
        preferWebSearch: true,
      }).model.key
    ).toBe("openrouter/perplexity/sonar");
  });

  it("uses live failover chain excluding direct Gemini and Perplexity Sonar", () => {
    const router = new ModelRouter(new ProviderRegistry());
    const decision = router.resolve({ model: "auto", userMessage: "Hello" });
    expect(decision.fallbacks.map((m) => m.key)).toEqual([
      "openrouter/openai/gpt-5.6-luna",
      "openrouter/deepseek/deepseek-v4.1-flash-1214",
      "openrouter/anthropic/claude-sonnet-5.6",
    ]);
    expect(decision.fallbacks.every((m) => m.provider === "openrouter")).toBe(true);
    expect(
      decision.fallbacks.every((m) => m.key !== "openrouter/perplexity/sonar")
    ).toBe(true);
  });

  it("routes Pro+ priority plans to openrouter/google/gemini-4-hydrogen", () => {
    const router = new ModelRouter(new ProviderRegistry());
    const decision = router.resolve({ planId: "pro" });
    expect(decision.model.key).toBe("openrouter/google/gemini-4-hydrogen");
    expect(decision.reason).toBe("priority_plan");
  });

  it("uses accurate live per-1M pricing in CostEstimator", () => {
    expect(
      estimateCostUsd({
        modelKey: "openrouter/google/gemini-3.1-flash-lite",
        provider: "openrouter",
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      })
    ).toBe(1.75);
    expect(
      estimateCostUsd({
        modelKey: "openrouter/anthropic/claude-sonnet-5.6",
        provider: "openrouter",
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      })
    ).toBe(12);
    expect(
      estimateCostUsd({
        modelKey: "openrouter/google/gemini-3.1-flash-image",
        provider: "openrouter",
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      })
    ).toBe(3.5);
  });

  it("hides duplicate direct Gemini entries and sets live default in GET /api/models", async () => {
    const res = createMockRes();
    await listModels({ query: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(res.payload.defaults.model).toBe("openrouter/google/gemini-3.1-flash-lite");
    expect(res.payload.models.some((m) => m.provider === "openrouter")).toBe(true);
    expect(res.payload.models.some((m) => m.provider === "gemini")).toBe(false);

    const allRes = createMockRes();
    await listModels({ query: { all: "1" } }, allRes);
    expect(allRes.payload.models.some((m) => m.provider === "gemini")).toBe(true);
  });
});
