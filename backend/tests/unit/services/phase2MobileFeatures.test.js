import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  buildCustomInstructionsBlock,
  buildSystemInstruction,
} from "../../../services/geminiService.js";
import {
  ELEVENLABS_VOICES,
  ELEVENLABS_VOICE_ID,
  clampElevenLabsSpeed,
  resolveElevenLabsVoiceId,
} from "../../../services/elevenLabsTts.js";

describe("Phase 2 backend extensions", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("builds custom instructions block only when enabled with non-empty fields", () => {
    expect(buildCustomInstructionsBlock(null)).toBe("");
    expect(
      buildCustomInstructionsBlock({
        enabled: false,
        aboutUser: "Engineer in Delhi",
        responseStyle: "Keep it concise",
      })
    ).toBe("");
    expect(
      buildCustomInstructionsBlock({
        enabled: true,
        aboutUser: "   ",
        responseStyle: "",
      })
    ).toBe("");

    const block = buildCustomInstructionsBlock({
      enabled: true,
      aboutUser: "Full-stack developer in Bengaluru",
      responseStyle: "Prefer concise Hinglish replies with code examples",
    });
    expect(block).toContain("USER CUSTOM INSTRUCTIONS");
    expect(block).toContain("Full-stack developer in Bengaluru");
    expect(block).toContain("Prefer concise Hinglish replies");
  });

  it("injects custom instructions into system prompt when enabled and omits them when disabled", () => {
    const withInstructions = buildSystemInstruction("Himanshu", {
      customInstructions: {
        enabled: true,
        aboutUser: "Builds Expo apps",
        responseStyle: "Be crisp and direct",
      },
    });
    expect(withInstructions).toContain("Builds Expo apps");
    expect(withInstructions).toContain("Be crisp and direct");

    const withoutInstructions = buildSystemInstruction("Himanshu", {
      customInstructions: {
        enabled: false,
        aboutUser: "Should NOT appear",
        responseStyle: "Hidden style",
      },
    });
    expect(withoutInstructions).not.toContain("Should NOT appear");
    expect(withoutInstructions).not.toContain("Hidden style");
  });

  it("validates ElevenLabs voice allowlist and clamps speech speed safely", () => {
    expect(ELEVENLABS_VOICES.length).toBeGreaterThanOrEqual(4);
    expect(resolveElevenLabsVoiceId("pFZP5JQG7iQjIQuC4Bku")).toBe(
      "pFZP5JQG7iQjIQuC4Bku"
    );
    expect(resolveElevenLabsVoiceId("arbitrary-bad-id")).toBe(ELEVENLABS_VOICE_ID);
    expect(resolveElevenLabsVoiceId("")).toBe(ELEVENLABS_VOICE_ID);

    expect(clampElevenLabsSpeed(0.5)).toBe(0.7);
    expect(clampElevenLabsSpeed(1.5)).toBe(1.2);
    expect(clampElevenLabsSpeed(1.15)).toBe(1.15);
    expect(clampElevenLabsSpeed("invalid")).toBeNull();
  });
});
