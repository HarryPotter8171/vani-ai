import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const geminiMock = {
  models: {
    generateContent: vi.fn(),
    generateContentStream: vi.fn(),
  },
};

vi.mock("../../../services/geminiClient.js", () => ({
  CHAT_MODEL: "gemini-2.5-flash",
  IMAGE_MODEL: "gemini-2.5-flash-image",
  getGeminiClient: () => geminiMock,
}));

const { generateChatTitle } = await import("../../../services/titleService.js");
const { extractMemoriesFromTranscript } = await import(
  "../../../services/memory/memorySummarizer.js"
);
const { decideCandidateMemories } = await import(
  "../../../services/memory/memoryDecisionEngine.js"
);
const { planResearch } = await import(
  "../../../services/research/researchPlanner.js"
);
const { detectContradictions } = await import(
  "../../../services/research/sourceRanker.js"
);
const { generateReport } = await import(
  "../../../services/research/reportGenerator.js"
);
const {
  extractOpenRouterImagePayload,
  getOpenRouterHelperModel,
  getOpenRouterImageModel,
} = await import("../../../services/openRouterHelper.js");
const { generateImage } = await import(
  "../../../services/geminiImageService.js"
);
const { transcribeAudio } = await import(
  "../../../services/speechToText/transcribe.js"
);

function jsonResponse(content) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content } }],
    }),
    text: async () => "",
  };
}

function sseResponse(deltas) {
  const encoder = new TextEncoder();
  const payload =
    deltas.map((d) => `data: ${JSON.stringify({ choices: [{ delta: { content: d } }] })}\n\n`).join("") +
    "data: [DONE]\n\n";
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
  return { ok: true, status: 200, body: stream, text: async () => "" };
}

describe("OpenRouter routing for background helpers", () => {
  let savedKey;
  let savedGroq;
  let savedOpenAi;
  let fetchSpy;

  beforeEach(() => {
    savedKey = process.env.OPENROUTER_API_KEY;
    savedGroq = process.env.GROQ_API_KEY;
    savedOpenAi = process.env.OPENAI_API_KEY;
    process.env.OPENROUTER_API_KEY = "sk-or-unit-test";
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENAI_API_KEY;
    geminiMock.models.generateContent.mockReset();
    geminiMock.models.generateContentStream.mockReset();
    fetchSpy = vi.spyOn(globalThis, "fetch");
  });

  afterEach(() => {
    if (savedKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = savedKey;
    if (savedGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = savedGroq;
    if (savedOpenAi === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedOpenAi;
    fetchSpy.mockRestore();
  });

  it("routes generateChatTitle through OpenRouter without touching Gemini", async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse("React Native Setup Guide"));
    const title = await generateChatTitle("How do I set up Expo Router with TypeScript?");
    expect(title).toBe("React Native Setup Guide");
    expect(geminiMock.models.generateContent).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://openrouter.ai/api/v1/chat/completions",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("routes memory extraction and decision engine through OpenRouter", async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse(
        JSON.stringify({
          memories: [
            {
              category: "preference",
              key: "editor",
              content: "User prefers dark AMOLED mode",
              importance: 0.9,
            },
          ],
          summary: "User shared UI preference.",
        })
      )
    );
    const extracted = await extractMemoriesFromTranscript(
      "User: I really love using pure AMOLED black themes across all my coding apps and phone."
    );
    expect(extracted.memories).toHaveLength(1);
    expect(extracted.memories[0].content).toBe("User prefers dark AMOLED mode");
    expect(geminiMock.models.generateContent).not.toHaveBeenCalled();

    fetchSpy.mockResolvedValueOnce(
      jsonResponse(
        JSON.stringify({
          decisions: [
            {
              index: 0,
              decision: "LONG_TERM",
              confidence: 0.92,
              reason: "Stable UI preference",
            },
          ],
        })
      )
    );
    const decisions = await decideCandidateMemories({
      candidates: extracted.memories,
      contextText: "User prefers AMOLED mode",
    });
    expect(decisions[0].decision).toBe("LONG_TERM");
    expect(geminiMock.models.generateContent).not.toHaveBeenCalled();
  });

  it("routes Deep Research planning, contradiction check, and streaming report through OpenRouter", async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse(
        JSON.stringify({
          title: "Quantum Error Correction",
          objective: "Assess 2026 milestones",
          angles: ["Surface codes", "Hardware"],
          queries: ["quantum error correction 2026", "logical qubit breakthroughs"],
          mustVerify: ["Logical error rate"],
          followUpQuestions: ["What about neutral atoms?"],
        })
      )
    );
    const plan = await planResearch("Latest quantum error correction breakthroughs");
    expect(plan.title).toBe("Quantum Error Correction");
    expect(plan.queries).toHaveLength(2);

    fetchSpy.mockResolvedValueOnce(
      jsonResponse(
        JSON.stringify({
          contradictions: [],
          agreementSummary: "Sources agree error rates dropped.",
        })
      )
    );
    const comparison = await detectContradictions("quantum", [
      { url: "https://a.example", title: "A", content: "Error rate fell." },
      { url: "https://b.example", title: "B", content: "Error rate improved." },
    ]);
    expect(comparison.agreementSummary).toBe("Sources agree error rates dropped.");

    fetchSpy.mockResolvedValueOnce(
      sseResponse(["# Findings\n", "Breakthroughs continue [1]."])
    );
    const deltas = [];
    const report = await generateReport(
      {
        query: "quantum error correction",
        plan,
        sources: [
          {
            url: "https://example.org/qec",
            title: "QEC Study",
            snippet: "Error rate improved sharply.",
            score: 0.9,
          },
        ],
        contradictions: [],
        agreementSummary: "Consistent progress.",
        confidence: 0.85,
      },
      { onDelta: (d) => deltas.push(d) }
    );
    expect(report.markdown).toContain("Breakthroughs continue");
    expect(deltas.join("")).toContain("Findings");
    expect(geminiMock.models.generateContent).not.toHaveBeenCalled();
    expect(geminiMock.models.generateContentStream).not.toHaveBeenCalled();
  });

  it("uses live OpenRouter defaults for helper and image generation", () => {
    expect(getOpenRouterHelperModel({})).toBe("google/gemini-3.1-flash-lite");
    expect(getOpenRouterImageModel({})).toBe("google/gemini-3.1-flash-image");
  });

  it("extracts base64 data URIs from OpenRouter image payloads", () => {
    const fromImages = extractOpenRouterImagePayload({
      choices: [
        {
          message: {
            content: "Here is your mountain lake.",
            images: [
              {
                type: "image_url",
                image_url: { url: "data:image/png;base64,iVBORw0KGgo=" },
              },
            ],
          },
        },
      ],
    });
    expect(fromImages).toEqual({
      ok: true,
      mimeType: "image/png",
      imageBase64: "iVBORw0KGgo=",
      modelText: "Here is your mountain lake.",
    });

    const fromContent = extractOpenRouterImagePayload({
      choices: [
        {
          message: {
            content: [
              { type: "text", text: "Done." },
              {
                type: "image_url",
                image_url: { url: "data:image/jpeg;base64,/9j/4AAQ" },
              },
            ],
          },
        },
      ],
    });
    expect(fromContent.ok).toBe(true);
    expect(fromContent.mimeType).toBe("image/jpeg");
    expect(fromContent.imageBase64).toBe("/9j/4AAQ");

    const empty = extractOpenRouterImagePayload({
      choices: [{ message: { content: "Cannot generate." } }],
    });
    expect(empty.ok).toBe(false);
    expect(empty.error).toContain("Cannot generate.");
  });

  it("routes generateImage through OpenRouter google/gemini-3.1-flash-image when key is set", async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: "Generated lake",
              images: [
                {
                  type: "image_url",
                  image_url: { url: "data:image/png;base64,Z2VuLWltZw==" },
                },
              ],
            },
          },
        ],
      }),
      text: async () => "",
    });
    const imgRes = await generateImage({
      prompt: "A serene mountain lake",
      aspectRatio: "16:9",
    });
    expect(imgRes.ok).toBe(true);
    expect(imgRes.model).toBe("google/gemini-3.1-flash-image");
    expect(imgRes.imageBase64).toBe("Z2VuLWltZw==");
    expect(geminiMock.models.generateContent).not.toHaveBeenCalled();

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("google/gemini-3.1-flash-image");
    expect(body.modalities).toEqual(["image", "text"]);
  });

  it("returns friendly error messages instead of raw Vertex 403 on image gen fallback & STT", async () => {
    const billingErr = new Error(
      "403 PERMISSION_DENIED: This API method requires billing to be enabled."
    );
    delete process.env.OPENROUTER_API_KEY;
    geminiMock.models.generateContent.mockRejectedValueOnce(billingErr);
    const imgRes = await generateImage({ prompt: "A serene mountain lake" });
    expect(imgRes.ok).toBe(false);
    expect(imgRes.error).toBe("Image generation is temporarily unavailable right now.");
    expect(imgRes.error).not.toMatch(/403|billing|PERMISSION_DENIED/i);

    process.env.OPENROUTER_API_KEY = "sk-or-unit-test";
    geminiMock.models.generateContent.mockRejectedValueOnce(billingErr);
    await expect(
      transcribeAudio({ buffer: Buffer.from("fake-audio"), mimeType: "audio/mp4" })
    ).rejects.toMatchObject({
      status: 503,
      code: "STT_UNAVAILABLE",
      message: "Voice transcription is temporarily unavailable. Please try typing your message.",
    });
  });
});
