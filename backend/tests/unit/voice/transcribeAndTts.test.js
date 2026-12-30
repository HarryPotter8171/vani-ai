import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const geminiMock = {
  models: {
    generateContent: vi.fn(),
  },
};

vi.mock("../../../services/geminiClient.js", () => ({
  getGeminiClient: () => geminiMock,
}));

const { transcribeAudio } = await import(
  "../../../services/speechToText/transcribe.js"
);
const { sanitizeForSpeech, synthesizeSpeech } = await import(
  "../../../services/textToSpeech/synthesize.js"
);

describe("STT (ElevenLabs Scribe + OpenRouter) and Voice TTS", () => {
  const ENV_KEYS = [
    "ELEVENLABS_API_KEY",
    "OPENROUTER_API_KEY",
    "GROQ_API_KEY",
    "OPENAI_API_KEY",
  ];
  let snapshot;
  let fetchSpy;

  beforeEach(() => {
    snapshot = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
    for (const k of ENV_KEYS) delete process.env[k];
    geminiMock.models.generateContent.mockReset();
    fetchSpy = vi.spyOn(globalThis, "fetch");
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (snapshot[k] === undefined) delete process.env[k];
      else process.env[k] = snapshot[k];
    }
    fetchSpy.mockRestore();
  });

  it("prefers ElevenLabs Scribe for STT and handles Hindi/Hinglish hints cleanly", async () => {
    process.env.ELEVENLABS_API_KEY = "el-test-key";
    process.env.OPENROUTER_API_KEY = "sk-or-test-key";

    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        text: "Namaste, aaj weather kaisa hai?",
        language_code: "hin",
        language_probability: 0.94,
      }),
      text: async () => "",
    });

    const result = await transcribeAudio({
      buffer: Buffer.from("audio-bytes"),
      mimeType: "audio/mp4",
      languageHint: "hi",
    });

    expect(result.transcript).toBe("Namaste, aaj weather kaisa hai?");
    expect(result.language).toBe("hi");
    expect(result.model).toBe("scribe_v2");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe(
      "https://api.elevenlabs.io/v1/speech-to-text"
    );
    expect(geminiMock.models.generateContent).not.toHaveBeenCalled();
  });

  it("falls back from ElevenLabs Scribe to OpenRouter scribe-v3 and Gemini audio", async () => {
    process.env.ELEVENLABS_API_KEY = "el-test-key";
    process.env.OPENROUTER_API_KEY = "sk-or-test-key";

    // ElevenLabs returns 401 -> stops retrying ElevenLabs, tries OpenRouter STT
    fetchSpy
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => "unauthorized",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ text: "OpenRouter transcript ready" }),
        text: async () => "",
      });

    const orResult = await transcribeAudio({
      buffer: Buffer.from("audio-bytes"),
      mimeType: "audio/mp4",
      languageHint: "auto",
    });
    expect(orResult.transcript).toBe("OpenRouter transcript ready");
    expect(orResult.model).toBe("elevenlabs/scribe-v3");

    // Now test OpenRouter multimodal audio fallback when /audio/transcriptions fails.
    delete process.env.ELEVENLABS_API_KEY;
    fetchSpy.mockReset();
    fetchSpy
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: async () => "not found",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: '{"transcript":"Hello from Gemini audio","language":"en","confidence":0.9}',
              },
            },
          ],
        }),
        text: async () => "",
      });

    const mmResult = await transcribeAudio({
      buffer: Buffer.from("audio-bytes"),
      mimeType: "audio/mp4",
    });
    expect(mmResult.transcript).toBe("Hello from Gemini audio");
    expect(mmResult.language).toBe("en");
    expect(mmResult.model).toBe("google/gemini-3.1-flash-lite");
  });

  it("synthesizes /api/voice/tts via ElevenLabs MP3 when ELEVENLABS_API_KEY is set", async () => {
    process.env.ELEVENLABS_API_KEY = "el-test-key";
    const fakeMp3 = Buffer.from("fake-mp3-data");
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      arrayBuffer: async () => fakeMp3.buffer.slice(fakeMp3.byteOffset, fakeMp3.byteOffset + fakeMp3.byteLength),
      text: async () => "",
    });

    const res = await synthesizeSpeech({
      text: "# Title\n**Hello** there!",
      voice: "pFZP5JQG7iQjIQuC4Bku",
      speed: 1.15,
    });

    expect(res.format).toBe("mp3");
    expect(res.mimeType).toBe("audio/mpeg");
    expect(res.voice).toBe("pFZP5JQG7iQjIQuC4Bku");
    expect(res.speed).toBe(1.15);
    expect(Buffer.from(res.audioBase64, "base64").equals(fakeMp3)).toBe(true);
    expect(geminiMock.models.generateContent).not.toHaveBeenCalled();

    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain("/v1/text-to-speech/pFZP5JQG7iQjIQuC4Bku");
    expect(JSON.parse(init.body).text).toBe("Title Hello there!");
  });

  it("strips raw markdown symbols so replies sound natural when spoken", () => {
    const cleaned = sanitizeForSpeech(
      "# Heading\n**Bold** and `code` with [a link](https://example.com)\n```js\nconst x = 1;\n```"
    );
    expect(cleaned).not.toContain("**");
    expect(cleaned).not.toContain("#");
    expect(cleaned).not.toContain("```");
    expect(cleaned).toContain("Heading");
    expect(cleaned).toContain("Bold");
    expect(cleaned).toContain("a link");
  });
});
