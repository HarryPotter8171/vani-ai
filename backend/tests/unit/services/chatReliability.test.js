import { describe, it, expect, afterEach } from "vitest";
import { sanitizeHistoryMessages } from "../../../controllers/chatController.js";
import { extractOcrText } from "../../../services/image/ocr.js";
import { VANI_CHAT_PERSONALITY } from "../../../services/personality.js";

describe("sanitizeHistoryMessages", () => {
  it("drops empty assistant turns and broken image chips without bytes or extractedText", () => {
    const input = [
      {
        role: "user",
        content: "Here is a photo",
        attachments: [
          { id: "broken-1", fileId: "broken-1", kind: "image", mimeType: "image/jpeg" },
          { id: "valid-1", kind: "image", mimeType: "image/png", dataBase64: "YWJj" },
          {
            id: "doc-1",
            kind: "pdf",
            mimeType: "application/pdf",
            name: "notes.pdf",
          },
        ],
      },
      { role: "assistant", content: "   " },
      { role: "assistant", content: "", attachments: [{ kind: "image", name: "gone.png" }] },
      { role: "user", content: "Kya hua" },
      { role: "assistant", content: "Sab theek hai!" },
    ];

    const out = sanitizeHistoryMessages(input);
    expect(out).toHaveLength(3);
    expect(out[0].attachments.map((a) => a.id)).toEqual(["valid-1", "doc-1"]);
    expect(out[1]).toEqual({ role: "user", content: "Kya hua" });
    expect(out[2]).toEqual({ role: "assistant", content: "Sab theek hai!" });
  });

  it("keeps unavailable image chips that carry extractedText fallback", () => {
    const out = sanitizeHistoryMessages([
      {
        role: "user",
        content: "Earlier photo",
        attachments: [
          {
            id: "old-1",
            kind: "image",
            extractedText: "[Uploaded file is no longer available]",
          },
        ],
      },
    ]);
    expect(out[0].attachments).toHaveLength(1);
  });
});

describe("extractOcrText serverless skip", () => {
  const prevVercel = process.env.VERCEL;

  afterEach(() => {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  });

  it("skips Tesseract safely when VERCEL=1", async () => {
    process.env.VERCEL = "1";
    const result = await extractOcrText(Buffer.from("not-a-real-image"));
    expect(result).toEqual({
      ocrText: "",
      confidence: null,
      language: expect.any(String),
      skipped: true,
    });
  });
});

describe("VANI_CHAT_PERSONALITY language consistency", () => {
  it("enforces consistent feminine Hinglish grammar", () => {
    expect(VANI_CHAT_PERSONALITY).toContain("consistent feminine first-person voice");
    expect(VANI_CHAT_PERSONALITY).toContain("kar sakti hoon");
  });
});
