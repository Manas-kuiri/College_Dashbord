import express, { type ErrorRequestHandler } from "express";
import { database } from "@/backend/db";
import { dispatchRequest } from "./api";

/** Same-origin API: browser clients never receive the Atlas URI or driver. */
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });
  app.get("/api/health", async (_req, res) => {
    try {
      if (!(await database().first("system", { key: "college-write-gate" })))
        throw new Error("Not configured");
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  const regular = express.raw({ type: () => true, limit: "256kb" });
  const upload = express.raw({ type: () => true, limit: "6mb" });
  app.use("/api", (req, res, next) =>
    ["/student-files", "/staff-files"].includes(req.path) &&
    req.method === "POST"
      ? upload(req, res, next)
      : regular(req, res, next),
  );
  app.use("/api", async (req, res) => {
    try {
      const origin = new URL(process.env.APP_ORIGIN || "http://localhost:5173")
        .origin;
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers))
        if (
          value &&
          ![
            "host",
            "content-length",
            "transfer-encoding",
            "x-college-client-ip",
          ].includes(name)
        )
          headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      headers.set(
        "x-college-client-ip",
        req.ip || req.socket.remoteAddress || "unknown",
      );
      const mutating = !["GET", "HEAD"].includes(req.method);
      const request = new Request(new URL(req.originalUrl, origin), {
        method: req.method,
        headers,
        ...(mutating ? { body: new Uint8Array(req.body || []) } : {}),
      });
      const response = await dispatchRequest(request);
      res.status(response.status);
      response.headers.forEach((value, name) => res.setHeader(name, value));
      res.setHeader("Cache-Control", "no-store");
      res.send(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.status(500).json({ error: "We could not complete that request." });
    }
  });
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    res.status(error.type === "entity.too.large" ? 413 : 400).json({
      error:
        error.type === "entity.too.large"
          ? "The request is too large."
          : "Invalid request body.",
    });
  };
  app.use(errors);
  return app;
}
