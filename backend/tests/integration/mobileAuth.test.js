import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";

const TEST_CLIENT_ID = "1234567890-android.apps.googleusercontent.com";
const TEST_WEB_CLIENT_ID = "1234567890-web.apps.googleusercontent.com";
const TEST_KID = "test-google-key-1";

let localJwks = null;
let privateKey;

// jose v5 on Node uses https.get for createRemoteJWKSet. Swap only the remote
// keyset resolver with a local JWKS so jwtVerify still verifies real RS256
// signatures, issuer, audience, and expiration end-to-end.
vi.mock("jose", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createRemoteJWKSet: () => async (protectedHeader, token) => {
      if (!localJwks) throw new Error("Test JWKS not initialized");
      return localJwks(protectedHeader, token);
    },
  };
});

const { getTestApp } = await import("../helpers/testApp.js");
const { default: User } = await import("../../models/User.js");

let app;
let savedEnv;

beforeAll(async () => {
  app = getTestApp();
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  const publicJwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: TEST_KID,
    alg: "RS256",
    use: "sig",
  };
  localJwks = createLocalJWKSet({ keys: [publicJwk] });
});

beforeEach(() => {
  savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_ANDROID_CLIENT_ID: process.env.GOOGLE_ANDROID_CLIENT_ID,
    GOOGLE_MOBILE_CLIENT_IDS: process.env.GOOGLE_MOBILE_CLIENT_IDS,
  };
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_ANDROID_CLIENT_ID;
  delete process.env.GOOGLE_MOBILE_CLIENT_IDS;
});

afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function signGoogleIdToken(claims = {}, { expirationTime = "1h" } = {}) {
  const payload = {
    email: "mobile.user@vani.test",
    email_verified: true,
    name: "Mobile User",
    picture: "https://lh3.googleusercontent.com/avatar.png",
    ...claims,
  };
  const jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: "RS256", kid: TEST_KID, typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(expirationTime);
  if (claims.iss !== null) {
    jwt.setIssuer(claims.iss ?? "https://accounts.google.com");
  }
  if (claims.aud !== null) {
    jwt.setAudience(claims.aud ?? TEST_CLIENT_ID);
  }
  return jwt.sign(privateKey);
}

describe("POST /api/auth/google-mobile", () => {
  it("returns 400 when idToken is missing", async () => {
    process.env.GOOGLE_ANDROID_CLIENT_ID = TEST_CLIENT_ID;
    const res = await request(app).post("/api/auth/google-mobile").send({});
    expect(res.status).toBe(400);
  });

  it("returns 503 when no Google OAuth client IDs are configured", async () => {
    const idToken = await signGoogleIdToken();
    const res = await request(app).post("/api/auth/google-mobile").send({ idToken });
    expect(res.status).toBe(503);
  });

  it("verifies a valid Google ID token, upserts the user, and returns a working JWT", async () => {
    process.env.GOOGLE_ANDROID_CLIENT_ID = TEST_CLIENT_ID;

    const idToken = await signGoogleIdToken();
    const res = await request(app).post("/api/auth/google-mobile").send({ idToken });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toMatchObject({
      email: "mobile.user@vani.test",
      name: "Mobile User",
      avatar: "https://lh3.googleusercontent.com/avatar.png",
      provider: "google",
    });

    const stored = await User.findOne({ email: "mobile.user@vani.test" });
    expect(stored).toBeTruthy();

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("mobile.user@vani.test");
  });

  it("accepts comma-separated GOOGLE_MOBILE_CLIENT_IDS and accounts.google.com issuer", async () => {
    process.env.GOOGLE_MOBILE_CLIENT_IDS = `${TEST_WEB_CLIENT_ID}, ${TEST_CLIENT_ID}`;

    const idToken = await signGoogleIdToken({
      email: "web-aud@vani.test",
      iss: "accounts.google.com",
      aud: TEST_WEB_CLIENT_ID,
    });
    const res = await request(app).post("/api/auth/google-mobile").send({ idToken });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("web-aud@vani.test");
  });

  it("rejects wrong audience, wrong issuer, expired token, and unverified email", async () => {
    process.env.GOOGLE_ANDROID_CLIENT_ID = TEST_CLIENT_ID;

    const badAud = await signGoogleIdToken({ aud: "other-client.apps.googleusercontent.com" });
    expect((await request(app).post("/api/auth/google-mobile").send({ idToken: badAud })).status).toBe(401);

    const badIss = await signGoogleIdToken({ iss: "https://evil.example.com" });
    expect((await request(app).post("/api/auth/google-mobile").send({ idToken: badIss })).status).toBe(401);

    const expired = await signGoogleIdToken({}, { expirationTime: "-10s" });
    expect((await request(app).post("/api/auth/google-mobile").send({ idToken: expired })).status).toBe(401);

    const unverified = await signGoogleIdToken({ email_verified: false });
    expect((await request(app).post("/api/auth/google-mobile").send({ idToken: unverified })).status).toBe(401);
  });
});

describe("POST /api/auth/mobile-dev-login", () => {
  it("mints a working dev JWT and upserts the user outside production", async () => {
    process.env.NODE_ENV = "test";
    const res = await request(app)
      .post("/api/auth/mobile-dev-login")
      .send({ email: "emulator@vani.local", name: "Emulator User" });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toMatchObject({
      email: "emulator@vani.local",
      name: "Emulator User",
      provider: "email",
    });

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("emulator@vani.local");
  });

  it("rejects malformed email addresses with 400", async () => {
    process.env.NODE_ENV = "test";
    const res = await request(app)
      .post("/api/auth/mobile-dev-login")
      .send({ email: "not-an-email" });
    expect(res.status).toBe(400);
  });

  it("returns 404 in production", async () => {
    process.env.NODE_ENV = "production";
    const res = await request(app)
      .post("/api/auth/mobile-dev-login")
      .send({ email: "dev@vani.local" });
    expect(res.status).toBe(404);
  });
});
