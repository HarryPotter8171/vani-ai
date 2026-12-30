import { createOpenAICompatibleProvider } from "../shared/openaiCompatible.ts";

export function createOpenRouterProvider() {
  return createOpenAICompatibleProvider({
    id: "openrouter",
    displayName: "OpenRouter",
    apiKeyEnv: "OPENROUTER_API_KEY",
    defaultBaseURL: "https://openrouter.ai/api/v1",
    defaultHeaders: () => ({
      "HTTP-Referer":
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.APP_URL ||
        "https://vani-ai-ten.vercel.app",
      "X-Title": "VANI AI",
    }),
    models: [
      {
        id: "google/gemini-3.1-flash-lite",
        displayName: "Gemini 3.1 Flash Lite",
        capabilities: ["chat", "streaming", "vision", "tools", "fast"],
        contextWindow: 1_048_576,
      },
      {
        id: "google/gemini-4-hydrogen",
        displayName: "Gemini 4 Hydrogen",
        capabilities: ["chat", "streaming", "vision", "tools", "reasoning"],
        contextWindow: 1_048_576,
      },
      {
        id: "anthropic/claude-sonnet-5.6",
        displayName: "Claude Sonnet 5.6",
        capabilities: ["chat", "streaming", "vision", "tools", "coding", "reasoning"],
        contextWindow: 1_000_000,
      },
      {
        id: "openai/gpt-5.6-terra",
        displayName: "GPT-5.6 Terra",
        capabilities: ["chat", "streaming", "vision", "tools", "creative", "reasoning"],
        contextWindow: 1_050_000,
      },
      {
        id: "openai/gpt-5.6-luna",
        displayName: "GPT-5.6 Luna",
        capabilities: ["chat", "streaming", "vision", "tools", "fast", "creative"],
        contextWindow: 1_050_000,
      },
      {
        id: "deepseek/deepseek-v4.1-flash-1214",
        displayName: "DeepSeek V4.1 Flash",
        capabilities: ["chat", "streaming", "vision", "tools", "fast", "coding"],
        contextWindow: 1_048_576,
      },
      {
        id: "perplexity/sonar",
        displayName: "Perplexity Sonar",
        capabilities: ["chat", "streaming", "vision", "fast"],
        contextWindow: 127_072,
      },
      {
        id: "meta-llama/llama-4-maverick",
        displayName: "Llama 4 Maverick",
        capabilities: ["chat", "streaming", "vision", "tools", "fast"],
        contextWindow: 524_288,
      },
    ],
  });
}
