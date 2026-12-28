import { createApp } from "../../app.js";

let app;

/** Shared Express app instance for Supertest — built once per test process. */
export function getTestApp() {
  if (!app) {
    app = createApp();
    // Simulate a single reverse-proxy hop in tests (matching production default
    // in app.js) so Express computes req.ip cleanly from X-Forwarded-For.
    app.set("trust proxy", 1);
  }
  return app;
}
