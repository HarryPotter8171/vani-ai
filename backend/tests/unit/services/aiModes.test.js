import { describe, it, expect } from "vitest";
import { buildSystemInstruction } from "../../../services/geminiService.js";

describe("AI persona modes in buildSystemInstruction", () => {
  it("layers Coding Pro mode while preserving feminine Hinglish voice", () => {
    const prompt = buildSystemInstruction("Harry", {
      mode: "coding",
      userMessage: "ek bug fix batao",
    });
    expect(prompt).toContain("ACTIVE MODE — CODING PRO");
    expect(prompt).toContain("kar sakti hoon");
  });

  it("layers Business, Study Tutor, and Fun & Witty modes", () => {
    expect(buildSystemInstruction("Harry", { mode: "business" })).toContain(
      "ACTIVE MODE — BUSINESS STRATEGIST"
    );
    expect(buildSystemInstruction("Harry", { mode: "tutor" })).toContain(
      "ACTIVE MODE — STUDY TUTOR"
    );
    expect(buildSystemInstruction("Harry", { mode: "fun" })).toContain(
      "ACTIVE MODE — FUN & WITTY"
    );
  });

  it("omits active mode override for default or unknown modes", () => {
    expect(buildSystemInstruction("Harry", { mode: "default" })).not.toContain(
      "ACTIVE MODE —"
    );
    expect(buildSystemInstruction("Harry", { mode: "unknown" })).not.toContain(
      "ACTIVE MODE —"
    );
  });
});
