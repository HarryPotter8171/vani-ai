import User from "../models/User.js";
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";
import { signAccessToken, verifyAccessToken } from "../utils/jwt.js";
import { extractAccessToken } from "../middleware/auth.js";
import { revokeAccessToken } from "../utils/tokenRevocation.js";
import { mcpRegistry } from "../mcp/MCPRegistry.ts";
import { syncAdminRoleFromEnv } from "../middleware/requirePlatformAdmin.js";
import { subscriptionService } from "../billing/SubscriptionService.ts";
import {
  ensureMongoReady,
  isMongoUnavailableError,
  sendDatabaseUnavailable,
} from "../config/mongoReady.js";

const GOOGLE_JWKS_URL = new URL("https://www.googleapis.com/oauth2/v3/certs");
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const googleRemoteJwks = createRemoteJWKSet(GOOGLE_JWKS_URL);

function getAllowedGoogleMobileAudiences() {
  const raw = [
    process.env.GOOGLE_MOBILE_CLIENT_IDS || "",
    process.env.GOOGLE_ANDROID_CLIENT_ID || "",
    process.env.GOOGLE_CLIENT_ID || "",
  ]
    .join(",")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(raw)];
}

function getMobileTokenTtl() {
  const raw = (process.env.MOBILE_AUTH_TOKEN_TTL || "").trim();
  return raw || "7d";
}

async function upsertSyncedUser({ email, name, provider = "google", avatar }) {
  const normalizedEmail = String(email || "").toLowerCase().trim();
  const normalizedName =
    String(name || "").trim() || normalizedEmail.split("@")[0] || normalizedEmail;
  const normalizedProvider =
    provider === "email" || provider === "google" ? provider : "google";

  let user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    try {
      user = await User.create({
        name: normalizedName,
        email: normalizedEmail,
        provider: normalizedProvider,
        ...(typeof avatar === "string" && avatar.trim() ? { avatar: avatar.trim() } : {}),
      });
    } catch (createErr) {
      // Concurrent syncs can both miss then race on the unique email index.
      if (createErr?.code === 11000) {
        user = await User.findOne({ email: normalizedEmail });
      }
      if (!user) throw createErr;
    }
  } else {
    let dirty = false;
    if (normalizedName && user.name !== normalizedName) {
      // Keep Mongo user.name aligned with the authenticated session profile.
      user.name = normalizedName;
      dirty = true;
    }
    if (typeof avatar === "string" && avatar.trim() && user.avatar !== avatar.trim()) {
      user.avatar = avatar.trim();
      dirty = true;
    }
    if (dirty) await user.save();
  }

  // Bootstrap platform admins from VANI_ADMIN_EMAILS (promote only).
  user = (await syncAdminRoleFromEnv(user)) || user;

  // Playwright E2E needs Pro+ for MCP / browser feature gates (VANI_E2E_MODE only).
  if (process.env.VANI_E2E_MODE === "true") {
    try {
      await subscriptionService.changePlan(String(user._id), "pro");
    } catch (planErr) {
      console.warn("[auth/sync] E2E Pro plan bootstrap failed", planErr?.message || planErr);
    }
  }

  return user;
}

/** Cookie names that may carry auth material on the API host (not NextAuth). */
const AUTH_COOKIE_NAMES = ["token", "access_token", "auth_token", "session"];

function clearAuthCookies(res) {
  for (const name of AUTH_COOKIE_NAMES) {
    res.clearCookie(name, { path: "/" });
    res.clearCookie(name, { path: "/", httpOnly: true, sameSite: "lax" });
  }
}

/**
 * POST /api/auth/sync
 * Provision the Mongo user from a verified access JWT (issued by the Next.js app).
 * Creates the user only when the JWT is valid — never from client email fields.
 * Never continues when Mongo is not ready (HTTP 503 within ~1s).
 */
export async function syncUser(req, res) {
  try {
    try {
      await ensureMongoReady();
    } catch {
      return sendDatabaseUnavailable(res);
    }

    const token = extractAccessToken(req);
    if (!token) {
      return res.status(401).json({ error: "Authentication required" });
    }

    let claims;
    try {
      claims = await verifyAccessToken(token);
    } catch {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    if (claims.purpose === "file") {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    const user = await upsertSyncedUser({
      email: claims.email,
      // Name comes only from verified JWT claims (NextAuth → backend-token mint).
      name: (claims.name || "").trim() || claims.email.split("@")[0] || claims.email,
      provider: claims.provider,
    });

    return res.json({
      user: {
        id: String(user._id),
        email: user.email,
        name: user.name,
        avatar: user.avatar || "",
        provider: user.provider,
        role: user.role === "admin" ? "admin" : "user",
      },
    });
  } catch (err) {
    if (isMongoUnavailableError(err)) {
      return sendDatabaseUnavailable(res);
    }
    if (err.code === "AUTH_SECRET_MISSING") {
      console.error("[auth/sync]", err.message);
      return res.status(500).json({ error: "Unable to sign in right now. Please try again." });
    }
    console.error("[auth/sync]", err);
    return res.status(500).json({ error: "Unable to sync user" });
  }
}

/**
 * POST /api/auth/google-mobile
 * Verify a Google ID token from native Android/iOS Sign-In against Google's
 * JWKS, upsert the Mongo user, and mint a backend HS256 access JWT.
 */
export async function googleMobileLogin(req, res) {
  try {
    const idToken =
      typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
    if (!idToken) {
      return res.status(400).json({ error: "Google ID token is required" });
    }

    const audiences = getAllowedGoogleMobileAudiences();
    if (audiences.length === 0) {
      return res.status(503).json({
        error: "Google mobile sign-in is not configured on the server.",
      });
    }

    let payload;
    try {
      const verified = await jwtVerify(idToken, googleRemoteJwks, {
        issuer: GOOGLE_ISSUERS,
        audience: audiences,
        algorithms: ["RS256"],
      });
      payload = verified.payload;
    } catch {
      return res.status(401).json({ error: "Invalid or expired Google ID token" });
    }

    const email =
      typeof payload.email === "string" ? payload.email.toLowerCase().trim() : "";
    if (!email || payload.email_verified !== true) {
      return res.status(401).json({
        error: "Google account email must be present and verified",
      });
    }

    try {
      await ensureMongoReady();
    } catch {
      return sendDatabaseUnavailable(res);
    }

    const user = await upsertSyncedUser({
      email,
      name: typeof payload.name === "string" ? payload.name : "",
      avatar: typeof payload.picture === "string" ? payload.picture : "",
      provider: "google",
    });

    const token = await signAccessToken(
      {
        sub: String(user._id),
        email: user.email,
        name: user.name,
        provider: "google",
      },
      getMobileTokenTtl()
    );

    return res.json({
      token,
      user: {
        id: String(user._id),
        email: user.email,
        name: user.name,
        avatar: user.avatar || "",
        provider: user.provider,
        role: user.role === "admin" ? "admin" : "user",
      },
    });
  } catch (err) {
    if (isMongoUnavailableError(err)) {
      return sendDatabaseUnavailable(res);
    }
    if (err.code === "AUTH_SECRET_MISSING") {
      console.error("[auth/google-mobile]", err.message);
      return res.status(500).json({ error: "Unable to sign in right now. Please try again." });
    }
    console.error("[auth/google-mobile]", err);
    return res.status(500).json({ error: "Unable to sign in with Google" });
  }
}

/**
 * POST /api/auth/mobile-dev-login
 * Local-only dev sign-in for Android emulator/device testing before Google
 * Cloud Android SHA-1 credentials are configured. Strictly disabled in prod.
 */
export async function mobileDevLogin(req, res) {
  if (process.env.NODE_ENV === "production") {
    return res.status(404).json({ error: "Not found" });
  }

  try {
    const rawEmail =
      typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
    const email = rawEmail || "dev@vani.local";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
      return res.status(400).json({ error: "Valid email address is required" });
    }

    const rawName =
      typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const name = rawName ? rawName.slice(0, 120) : "VANI Developer";

    try {
      await ensureMongoReady();
    } catch {
      return sendDatabaseUnavailable(res);
    }

    const user = await upsertSyncedUser({
      email,
      name,
      provider: "email",
    });

    const token = await signAccessToken(
      {
        sub: String(user._id),
        email: user.email,
        name: user.name,
        provider: "email",
      },
      getMobileTokenTtl()
    );

    return res.json({
      token,
      user: {
        id: String(user._id),
        email: user.email,
        name: user.name,
        avatar: user.avatar || "",
        provider: user.provider,
        role: user.role === "admin" ? "admin" : "user",
      },
    });
  } catch (err) {
    if (isMongoUnavailableError(err)) {
      return sendDatabaseUnavailable(res);
    }
    if (err.code === "AUTH_SECRET_MISSING") {
      console.error("[auth/mobile-dev-login]", err.message);
      return res.status(500).json({ error: "Unable to sign in right now. Please try again." });
    }
    console.error("[auth/mobile-dev-login]", err);
    return res.status(500).json({ error: "Unable to complete dev sign-in" });
  }
}

/**
 * GET /api/auth/me
 * Return the Mongo account for the verified access JWT.
 * Not the UI identity source of truth — that is the NextAuth session.
 */
export async function getMe(req, res) {
  return res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
      avatar: req.user.avatar || "",
      provider: req.user.provider,
      role: req.user.role === "admin" ? "admin" : "user",
    },
  });
}

/**
 * POST /api/auth/revoke
 * Invalidate a JWT without ending the broader logout cleanup (no MCP wipe).
 * Used when rotating access tokens so replaced tokens cannot linger.
 */
export async function revokeToken(req, res) {
  try {
    const token = extractAccessToken(req);
    if (token) await revokeAccessToken(token);
    return res.json({ success: true });
  } catch (err) {
    console.error("[auth/revoke]", err);
    return res.json({ success: true });
  }
}

/**
 * POST /api/auth/logout
 * Invalidate the current access JWT, drop auth cookies, and clear per-user
 * in-memory MCP state. Always returns success so clients can finish cleanup
 * even when the token is already gone.
 */
export async function logout(req, res) {
  try {
    const token = extractAccessToken(req);
    let userId = null;

    if (token) {
      try {
        const payload = decodeJwt(String(token));
        const email = String(payload.email || "")
          .toLowerCase()
          .trim();
        if (email && payload.purpose !== "file") {
          try {
            await ensureMongoReady();
            const user = await User.findOne({ email }).select("_id");
            if (user) userId = String(user._id);
          } catch {
            /* DB down — still revoke token + clear cookies */
          }
        }
      } catch {
        /* token may already be invalid — still revoke + clear cookies */
      }
      await revokeAccessToken(token);
    }

    if (userId) {
      try {
        mcpRegistry.clearUser(userId);
      } catch (err) {
        console.warn("[auth/logout] MCP clear failed:", err?.message || err);
      }
    }

    clearAuthCookies(res);
    return res.json({ success: true });
  } catch (err) {
    console.error("[auth/logout]", err);
    clearAuthCookies(res);
    return res.json({ success: true });
  }
}
