import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createOpenRouterProvider } from "../../../providers/openrouter/index.ts";
import { ModelRouter } from "../../../router/ModelRouter.ts";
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

describe("OpenRouter unified provider & routing", () => {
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

  it("exposes flagship Gemini, Claude, and GPT models under OpenRouter", () => {
    const provider = createOpenRouterProvider();
    expect(provider.isConfigured()).toBe(true);
    const ids = provider.listModels().map((m) => m.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "google/gemini-2.5-flash",
        "google/gemini-2.5-pro",
        "anthropic/claude-sonnet-4",
        "openai/gpt-4o",
        "openai/gpt-4o-mini",
      ])
    );
    expect(provider.listModels().every((m) => m.enabled)).toBe(true);
  });

  it("routes default, legacy 'gemini', and cached 'gemini/*' keys to OpenRouter", () => {
    const router = new ModelRouter(new ProviderRegistry());

    const defaultDecision = router.resolve({});
    expect(defaultDecision.model.key).toBe("openrouter/google/gemini-2.5-flash");
    expect(defaultDecision.model.provider).toBe("openrouter");

    const legacyDecision = router.resolve({ model: "gemini" });
    expect(legacyDecision.model.key).toBe("openrouter/google/gemini-2.5-flash");

    const cachedFlash = router.resolve({ model: "gemini/gemini-2.5-flash" });
    expect(cachedFlash.model.key).toBe("openrouter/google/gemini-2.5-flash");

    const cachedPro = router.resolve({ model: "gemini/gemini-2.5-pro" });
    expect(cachedPro.model.key).toBe("openrouter/google/gemini-2.5-pro");
  });

  it("routes Auto intents cleanly across Gemini, Claude, and GPT on OpenRouter", () => {
    const router = new ModelRouter(new ProviderRegistry());

    const coding = router.resolve({
      model: "auto",
      userMessage: "Please debug this TypeScript refactor in my code",
    });
    expect(coding.model.key).toBe("openrouter/anthropic/claude-sonnet-4");

    const reasoning = router.resolve({
      model: "auto",
      userMessage: "Please analyze this trade-off step by step",
    });
    expect(reasoning.model.key).toBe("openrouter/google/gemini-2.5-pro");

    const creative = router.resolve({
      model: "auto",
      userMessage: "Write a creative short story about stars",
    });
    expect(creative.model.key).toBe("openrouter/openai/gpt-4o");

    const general = router.resolve({
      model: "auto",
      userMessage: "Hello! How are you?",
    });
    expect(general.model.key).toBe("openrouter/google/gemini-2.5-flash");
  });

  it("keeps fallbacks on OpenRouter and excludes direct Gemini/Vertex", () => {
    const router = new ModelRouter(new ProviderRegistry());
    const decision = router.resolve({ model: "auto", userMessage: "Hello" });
    expect(decision.fallbacks.length).toBeGreaterThan(0);
    expect(decision.fallbacks.every((m) => m.provider !== "gemini")).toBe(true);
    expect(decision.fallbacks.every((m) => m.provider === "openrouter")).toBe(true);
    expect(
      decision.fallbacks.every((m) => m.key !== decision.model.key)
    ).toBe(true);
  });

  it("routes Pro+ priority plans to openrouter/google/gemini-2.5-pro", () => {
    const router = new ModelRouter(new ProviderRegistry());
    const decision = router.resolve({ planId: "pro" });
    expect(decision.model.key).toBe("openrouter/google/gemini-2.5-pro");
    expect(decision.reason).toBe("priority_plan");
  });

  it("remaps legacy openai/* and anthropic/* picks when direct keys are unset", () => {
    const router = new ModelRouter(new ProviderRegistry());
    expect(router.resolve({ model: "openai/gpt-4o-mini" }).model.key).toBe(
      "openrouter/openai/gpt-4o-mini"
    );
    expect(router.resolve({ model: "anthropic/claude-sonnet-4-5" }).model.key).toBe(
      "openrouter/anthropic/claude-sonnet-4"
    );
  });

  it("hides duplicate direct Gemini entries in GET /api/models when OpenRouter is active", async () => {
    const res = createMockRes();
    await listModels({ query: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(res.payload.defaults.model).toBe("openrouter/google/gemini-2.5-flash");
    expect(res.payload.models.some((m) => m.provider === "openrouter")).toBe(true);
    expect(res.payload.models.some((m) => m.provider === "gemini")).toBe(false);

    const allRes = createMockRes();
    await listModels({ query: { all: "1" } }, allRes);
    expect(allRes.payload.models.some((m) => m.provider === "gemini")).toBe(true);
  });
});
