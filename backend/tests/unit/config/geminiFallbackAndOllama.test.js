import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import {
  hasUsableVertexCredentials,
  resolveGeminiAuthMode,
} from "../../../config/gcpCredentials.js";
import { createOllamaProvider } from "../../../providers/ollama/index.ts";

describe("Gemini Vertex → API-key fallback", () => {
  const savedOllama = process.env.OLLAMA_BASE_URL;

  afterEach(() => {
    if (savedOllama === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = savedOllama;
  });

  it("falls back to api-key mode when GOOGLE_GENAI_USE_VERTEXAI=true, creds file is missing, and GOOGLE_API_KEY is set", () => {
    const env = {
      GOOGLE_GENAI_USE_VERTEXAI: "true",
      GOOGLE_CLOUD_PROJECT: "vani-ai-504209",
      GOOGLE_CLOUD_LOCATION: "global",
      GOOGLE_APPLICATION_CREDENTIALS: "/does/not/exist/service-account.json",
      GOOGLE_API_KEY: "dummy-api-key",
    };
    expect(hasUsableVertexCredentials(env)).toBe(false);
    expect(resolveGeminiAuthMode(env)).toBe("api-key");
  });

  it("keeps vertex mode when a real credentials file exists on disk", () => {
    const tmpFile = path.join(os.tmpdir(), `vani-cred-test-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, "{}", "utf8");
    try {
      const env = {
        GOOGLE_GENAI_USE_VERTEXAI: "true",
        GOOGLE_CLOUD_PROJECT: "vani-ai-504209",
        GOOGLE_CLOUD_LOCATION: "global",
        GOOGLE_APPLICATION_CREDENTIALS: tmpFile,
        GOOGLE_API_KEY: "dummy-api-key",
      };
      expect(hasUsableVertexCredentials(env)).toBe(true);
      expect(resolveGeminiAuthMode(env)).toBe("vertex");
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });

  it("keeps vertex mode when inline GOOGLE_CREDENTIALS_JSON is set", () => {
    const env = {
      GOOGLE_GENAI_USE_VERTEXAI: "true",
      GOOGLE_CLOUD_PROJECT: "vani-ai-504209",
      GOOGLE_CLOUD_LOCATION: "global",
      GOOGLE_CREDENTIALS_JSON: '{"client_email":"a@b","private_key":"k"}',
      GOOGLE_API_KEY: "dummy-api-key",
    };
    expect(hasUsableVertexCredentials(env)).toBe(true);
    expect(resolveGeminiAuthMode(env)).toBe("vertex");
  });

  it("only treats inline GOOGLE_APPLICATION_CREDENTIALS JSON as usable when valid", () => {
    expect(
      hasUsableVertexCredentials({ GOOGLE_APPLICATION_CREDENTIALS: "{bad-json" })
    ).toBe(false);
    expect(
      hasUsableVertexCredentials({
        GOOGLE_APPLICATION_CREDENTIALS: '{"client_email":"a@b","private_key":"k"}',
      })
    ).toBe(true);
  });

  it("disables Ollama unless OLLAMA_BASE_URL is explicitly set", () => {
    delete process.env.OLLAMA_BASE_URL;
    const provider = createOllamaProvider();
    expect(provider.isConfigured()).toBe(false);

    process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434/v1";
    expect(provider.isConfigured()).toBe(true);
  });
});
