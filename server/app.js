// Builds the Express app. Exported (without listen) so tests can use it.
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { isAiConfigured } from "./ai.js";
import { chat, info, getCatalogue } from "./copilot.js";

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

function str(value, name, max) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw badRequest(`${name} must be a text between 1 and ${max} characters`);
  }
  return value.trim();
}

function parseHistory(history) {
  if (history === undefined) return [];
  if (!Array.isArray(history) || history.length > 6) throw badRequest("history must be an array of at most 6 messages");
  return history.map((turn, i) => {
    if (!turn || !["user", "assistant"].includes(turn.role)) throw badRequest(`history[${i}].role is invalid`);
    return { role: turn.role, content: str(turn.content, `history[${i}].content`, 2000) };
  });
}

export function createApp() {
  const app = express();
  app.set("trust proxy", 1); // behind Render's proxy: rate limit sees the real IP
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "20kb" }));

  const chatLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20, // protects the AI budget
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many questions, please wait a minute." } }),
  });

  app.get("/api/health", (req, res) => res.json({ ok: true, ai: isAiConfigured() ? "available" : "fallback" }));
  app.get("/api/museum", async (req, res) => res.json(await getCatalogue()));
  app.get("/api/copilot/info", (req, res) => res.json(info()));
  app.post("/api/copilot/chat", chatLimiter, async (req, res) => {
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const message = str(body.message, "message", 500);
    const level = body.level ?? "beginner";
    if (!["kid", "beginner", "expert"].includes(level)) throw badRequest("level must be kid, beginner or expert");
    res.json(await chat({ message, level, history: parseHistory(body.history) }));
  });

  app.use(express.static(publicDir, { extensions: ["html"] }));
  app.use("/api", (req, res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "Unknown route" } }));

  // Errors always look like { error: { code, message } } and never leak details.
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed" || err.type === "entity.too.large") err.status = 400;
    const status = err.status && err.status < 500 ? err.status : 500;
    if (status === 500) console.error("[server]", err.message);
    res.status(status).json({
      error: { code: status === 400 ? "BAD_REQUEST" : "SERVER_ERROR", message: status === 400 ? err.message : "Something went wrong" },
    });
  });
  return app;
}
