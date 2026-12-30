import { describe, it, expect } from "vitest";
import {
  AUTH_RATE_LIMIT,
  CHAT_RATE_LIMIT,
  CHAT_READ_RATE_LIMIT,
} from "../../../config/rateLimits.js";
import { UPLOAD_RATE_LIMIT_MAX } from "../../../config/upload.js";
import { isAllowedUpload } from "../../../middleware/upload.js";

describe("Rate limit tuning & Android upload compatibility", () => {
  it("sets generous limits so normal chat, reads, auth, and uploads never false-429", () => {
    expect(AUTH_RATE_LIMIT.max).toBeGreaterThanOrEqual(60);
    expect(CHAT_RATE_LIMIT.max).toBeGreaterThanOrEqual(120);
    expect(CHAT_READ_RATE_LIMIT.max).toBeGreaterThanOrEqual(240);
    expect(UPLOAD_RATE_LIMIT_MAX).toBeGreaterThanOrEqual(60);
  });

  it("accepts Android image/jpg and octet-stream PDF/DOCX uploads cleanly", () => {
    expect(
      isAllowedUpload({ originalname: "IMG_001.jpg", mimetype: "image/jpg" })
    ).toMatchObject({ ok: true, mime: "image/jpeg" });
    expect(
      isAllowedUpload({
        originalname: "document.pdf",
        mimetype: "application/octet-stream",
      })
    ).toMatchObject({ ok: true, mime: "application/pdf" });
    expect(
      isAllowedUpload({
        originalname: "notes.docx",
        mimetype: "application/octet-stream",
      })
    ).toMatchObject({
      ok: true,
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  });
});
