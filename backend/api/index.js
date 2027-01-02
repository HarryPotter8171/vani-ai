// Must execute before any static imports load pdfjs-dist (via pdf-parse).
import "../config/serverlessPolyfills.js";
import { configureMongoose, connectMongo, isMongoReady } from "../config/mongoReady.js";
configureMongoose();

import { materializeGcpCredentialsFromEnv } from "../config/gcpCredentials.js";
import { validateEnvironment } from "../config/validateEnv.js";
import { createApp } from "../app.js";
import { connectRedis, isRedisConfigured } from "../config/redis.js";
import { initBilling } from "../billing/init.js";
import { logger } from "../utils/logger.js";
import { initErrorTracking } from "../utils/errorTracking.js";
import Chat from "../models/Chat.js";

// Cold-start initialization (executed once per warm Vercel Function instance).
try {
  materializeGcpCredentialsFromEnv();
} catch (err) {
  logger.error({ err: err?.message }, "[vercel] GCP credentials setup failed");
}

try {
  validateEnvironment();
} catch (err) {
  // Do not exit the isolate at module load so /health can still diagnose misconfig.
  logger.error({ err: err?.message }, "[vercel] Environment validation failed");
}

initErrorTracking();

if (isRedisConfigured()) {
  connectRedis();
}

const app = createApp();

/** Cached singleton connection promise shared across warm invocations. */
let initPromise = null;

async function ensureInitialized() {
  if (isMongoReady()) return;
  if (!initPromise) {
    initPromise = (async () => {
      await connectMongo(undefined, { logger });
      // Do not block the first cold-start response on Atlas index verification.
      void Chat.createIndexes().catch((err) =>
        logger.warn({ err: err?.message }, "[vercel] Chat index creation deferred")
      );
      await initBilling().catch((err) =>
        logger.warn({ err: err?.message }, "[vercel] Billing init deferred")
      );
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

export default async function handler(req, res) {
  try {
    await ensureInitialized();
  } catch (err) {
    const reqPath = String(req.url || "").split("?")[0];
    // Allow /health, /ready, and /version to report live DB status cleanly.
    if (reqPath !== "/health" && reqPath !== "/ready" && reqPath !== "/version") {
      logger.error({ err: err?.message }, "[vercel] MongoDB init failed for request");
      if (!res.headersSent) {
        res.statusCode = 503;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(
          JSON.stringify({
            success: false,
            code: "DATABASE_UNAVAILABLE",
            error: "Database temporarily unavailable",
          })
        );
      }
      return;
    }
  }
  return app(req, res);
}
