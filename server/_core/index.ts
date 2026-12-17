import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { z } from "zod";

const requests: Array<Record<string, string | number>> = [];
const ipHits = new Map<string, number[]>();
const requestSchema = z.object({
  lookingFor: z.enum(["FWB", "Fuckmate", "Hookup", "One-night", "Casual Dating", "Other"]),
  gender: z.string().trim().min(1).max(40), preferredGender: z.string().trim().min(1).max(40),
  age: z.coerce.number().int().min(18).max(100), location: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(""), whatsapp: z.string().trim().max(30).optional().default(""),
});
function clean(value: string) { return value.replace(/[<>]/g, "").trim(); }

async function startServer() {
  const app = express(); const server = createServer(app);
  app.use(express.json({ limit: "50kb" })); app.use(express.urlencoded({ limit: "50kb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => { res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript()); });
  app.post("/api/requests", (req, res) => {
    const csrf = req.header("x-csrf-token");
    if (!csrf || csrf !== "papiconnect-preview") return res.status(403).json({ error: "Invalid CSRF token" });
    const ip = req.ip || req.socket.remoteAddress || "unknown"; const now = Date.now(); const recent = (ipHits.get(ip) || []).filter(t => now - t < 3600000);
    if (recent.length >= 3) return res.status(429).json({ error: "Too many requests" }); ipHits.set(ip, [...recent, now]);
    const parsed = requestSchema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: "Invalid request" });
    const data = parsed.data; const record = { ...data, location: clean(data.location), description: clean(data.description), gender: clean(data.gender), preferredGender: clean(data.preferredGender), whatsapp: clean(data.whatsapp), createdAt: new Date().toISOString() };
    requests.push(record); if (requests.length > 500) requests.shift();
    // Replace this bounded private store with the managed DB insert/owner notification in production.
    return res.status(201).json({ ok: true });
  });
  registerOAuthRoutes(app);
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
  if (process.env.NODE_ENV === "development") await setupVite(app, server); else serveStatic(app);
  const port = Number(process.env.PORT || "3000"); if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}
startServer().catch(error => { console.error(error); process.exit(1); });
