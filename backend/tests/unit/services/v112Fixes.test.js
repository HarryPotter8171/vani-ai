import { describe, it, expect, vi, beforeEach } from "vitest";
import StoredFile from "../../../models/StoredFile.js";
import Chat from "../../../models/Chat.js";
import { getMe } from "../../../controllers/authController.js";
import { getUserMedia } from "../../../controllers/chatController.js";
import { resolveOwnedFileOrMongo } from "../../../services/fileService.js";

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("v1.1.2 bug fixes", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("getMe returns user avatar and provider", async () => {
    const req = {
      user: {
        id: "u1",
        email: "himanshu@example.com",
        name: "Himanshu Gupta",
        avatar: "https://lh3.googleusercontent.com/a/avatar.png",
        provider: "google",
        role: "user",
      },
    };
    const res = makeRes();
    await getMe(req, res);
    expect(res.body.user.avatar).toBe("https://lh3.googleusercontent.com/a/avatar.png");
    expect(res.body.user.provider).toBe("google");
  });

  it("resolveOwnedFileOrMongo falls back to Mongo StoredFile and enforces ownership", async () => {
    const fileId = "11111111-1111-4111-8111-111111111111";
    const fakeBytes = Buffer.from("fake-png-bytes");

    vi.spyOn(StoredFile, "findOne").mockReturnValue({
      lean: async () => ({
        fileId,
        ownerId: "owner-1",
        filename: "pic.png",
        mimeType: "image/png",
        kind: "image",
        size: fakeBytes.length,
        data: fakeBytes,
        isGenerated: true,
      }),
    });

    const found = await resolveOwnedFileOrMongo(fileId, "owner-1");
    expect(found.source).toBe("mongo");
    expect(found.isGenerated).toBe(true);
    expect(found.buffer.equals(fakeBytes)).toBe(true);

    await expect(resolveOwnedFileOrMongo(fileId, "other-user")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("getUserMedia filters dead ephemeral-disk entries and preserves isGenerated flags", async () => {
    const aliveUploadedId = "22222222-2222-4222-8222-222222222222";
    const aliveGeneratedId = "33333333-3333-4333-8333-333333333333";
    const deadOldId = "44444444-4444-4444-8444-444444444444";

    vi.spyOn(Chat, "find").mockReturnValue({
      select() {
        return this;
      },
      sort() {
        return this;
      },
      limit() {
        return this;
      },
      lean: async () => [
        {
          _id: "chat-1",
          title: "Images",
          updatedAt: new Date("2026-12-30T00:00:00Z"),
          messages: [
            {
              role: "user",
              attachments: [
                {
                  fileId: aliveUploadedId,
                  name: "screenshot.png",
                  mimeType: "image/png",
                  kind: "image",
                },
                {
                  fileId: deadOldId,
                  name: "deleted-on-deploy.png",
                  mimeType: "image/png",
                  kind: "image",
                },
              ],
            },
            {
              role: "assistant",
              attachments: [
                {
                  fileId: aliveGeneratedId,
                  name: "sunset.png",
                  mimeType: "image/png",
                  kind: "image",
                },
              ],
            },
          ],
        },
      ],
    });

    vi.spyOn(StoredFile, "find").mockReturnValue({
      select() {
        return this;
      },
      lean: async () => [
        { fileId: aliveUploadedId, isGenerated: false },
        { fileId: aliveGeneratedId, isGenerated: true },
      ],
    });

    const req = { user: { _id: "owner-1" } };
    const res = makeRes();
    await getUserMedia(req, res);

    expect(res.body.total).toBe(2);
    const byId = Object.fromEntries(res.body.items.map((item) => [item.fileId, item]));
    expect(byId[deadOldId]).toBeUndefined();
    expect(byId[aliveUploadedId].isGenerated).toBe(false);
    expect(byId[aliveGeneratedId].isGenerated).toBe(true);
  });
});
