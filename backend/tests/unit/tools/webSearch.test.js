import { describe, it, expect, vi, afterEach } from "vitest";
import { webSearchTool } from "../../../tools/implementations/webSearch.js";

describe("webSearchTool OpenRouter Sonar fallback", () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
    vi.restoreAllMocks();
  });

  it("uses OpenRouter perplexity/sonar when Tavily key is missing", async () => {
    delete process.env.TAVILY_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Latest headline summary." } }],
          citations: ["https://example.com/news"],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const out = await webSearchTool.execute({ query: "Iran US latest news" });
    expect(out.ok).toBe(true);
    expect(out.provider).toBe("openrouter_sonar");
    expect(out.findings).toContain("Latest headline summary.");
    expect(out.sources).toEqual([
      { title: "https://example.com/news", url: "https://example.com/news" },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "openrouter.ai/api/v1/chat/completions"
    );
  });

  it("falls through to OpenRouter Sonar when Tavily returns 401", async () => {
    process.env.TAVILY_API_KEY = "bad-key";
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "Recovered via Sonar." } }],
            citations: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const out = await webSearchTool.execute({ query: "world news" });
    expect(out.ok).toBe(true);
    expect(out.provider).toBe("openrouter_sonar");
    expect(out.findings).toBe("Recovered via Sonar.");
  });
});
