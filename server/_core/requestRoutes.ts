import multer from "multer";
import { z } from "zod";
import type { Express, NextFunction, Request, Response } from "express";
import * as db from "../db";
import { MAX_REQUEST_PHOTOS, MAX_REQUEST_PHOTO_BYTES, MIN_REQUEST_PHOTOS } from "../../shared/const";
import {
  clearAdminSessionCookie,
  createAdminSession,
  isAdminConfigured,
  requireAdmin,
  setAdminSessionCookie,
  verifyAdminCredentials,
} from "./adminAuth";
import { isSupportedPhoto, isSupportedPhotoType, isValidRequestPhotos, toPublicRequest } from "./requestPrivacy";
import { createSuccessfulRequestLimiter } from "./requestRateLimit";
import { isValidDesiredAgeRange } from "../../shared/ageRange";

const requestSchema = z.object({
  lookingFor: z.enum(["FWB", "Fuckmate", "Hookup", "One-night", "Serious Relationship", "Other"]),
  gender: z.string().trim().min(1).max(40),
  preferredGender: z.string().trim().min(1).max(40),
  age: z.coerce.number().int().min(18).max(100),
  desiredAgeMin: z.coerce.number().int().min(18).max(100),
  desiredAgeMax: z.coerce.number().int().min(18).max(100),
  location: z.string().trim().min(2).max(80),
  offers: z.string().trim().min(1).max(500),
  description: z.string().trim().max(300).optional().default(""),
  whatsapp: z.string().trim().regex(/^[+0-9().\-\s]{7,30}$/),
  privacyConsent: z.literal("yes"),
});
const validatedRequestSchema = requestSchema.superRefine((data, context) => {
  if (!isValidDesiredAgeRange(data.desiredAgeMin, data.desiredAgeMax)) {
    context.addIssue({
      code: "custom",
      path: ["desiredAgeMax"],
      message: "Maximum age must be greater than or equal to minimum age.",
    });
  }
});

const adminLoginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(256),
});

const adminStatusSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();
const REQUEST_WINDOW_MS = 60 * 60 * 1000;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const requestLimiter = createSuccessfulRequestLimiter(3, REQUEST_WINDOW_MS);
const MAX_REQUEST_FIELDS = Object.keys(requestSchema.shape).length;

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_REQUEST_PHOTO_BYTES,
    fieldSize: 1024,
    fields: MAX_REQUEST_FIELDS,
    files: MAX_REQUEST_PHOTOS,
    parts: MAX_REQUEST_FIELDS + MAX_REQUEST_PHOTOS,
  },
  fileFilter: (_req, file, callback) => {
    if (isSupportedPhotoType(file.mimetype)) {
      callback(null, true);
      return;
    }
    callback(new Error("Unsupported image type"));
  },
});

function clean(value: string): string {
  return value.replace(/[<>]/g, "").trim();
}

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function enforceRequestRateLimit(req: Request, res: Response, next: NextFunction): void {
  if (requestLimiter.isLimited(getClientKey(req), Date.now())) {
    res.status(429).json({ error: "Three requests from this network were received in the last hour. Please try again later." });
    return;
  }
  next();
}

function isAdminLoginRateLimited(key: string, now: number): boolean {
  const attempts = adminLoginAttempts.get(key);
  if (!attempts || attempts.resetAt <= now) {
    adminLoginAttempts.set(key, { count: 1, resetAt: now + ADMIN_LOGIN_WINDOW_MS });
    return false;
  }
  if (attempts.count >= 5) return true;
  attempts.count++;
  return false;
}

function safeErrorCode(error: unknown): string {
  if (!error || typeof error !== "object" || !("code" in error)) return "UNKNOWN";
  const code = error.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? code : "UNKNOWN";
}

function databaseUnavailable(res: Response, error: unknown): void {
  console.error(`[Requests] Database operation failed (${safeErrorCode(error)})`);
  res.status(503).json({ error: "Request storage is unavailable. Please try again later." });
}

function handlePhotoUpload(req: Request, res: Response, next: NextFunction): void {
  photoUpload.array("photos", MAX_REQUEST_PHOTOS)(req, res, error => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "Each photo must be 4 MB or smaller." });
      return;
    }
    if (error instanceof multer.MulterError && error.code === "LIMIT_UNEXPECTED_FILE") {
      res.status(400).json({ error: `Upload no more than ${MAX_REQUEST_PHOTOS} photos.` });
      return;
    }
    res.status(400).json({ error: `Upload ${MIN_REQUEST_PHOTOS} to ${MAX_REQUEST_PHOTOS} JPEG, PNG, or WebP photos.` });
  });
}

function getRequestId(value: string): number | undefined {
  if (!/^[1-9]\d{0,9}$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : undefined;
}

function getPhotoIndex(value: string): number | undefined {
  if (!/^(0|[1-9]\d*)$/.test(value)) return undefined;
  const index = Number(value);
  return Number.isSafeInteger(index) && index < MAX_REQUEST_PHOTOS ? index : undefined;
}

export function registerRequestRoutes(app: Express): void {
  app.use("/api/admin", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/requests", async (_req, res) => {
    try {
      const approved = await db.listApprovedRequests();
      res.set("Cache-Control", "no-store").json(approved.map(toPublicRequest));
    } catch (error) {
      databaseUnavailable(res, error);
    }
  });

  app.post("/api/requests", enforceRequestRateLimit, handlePhotoUpload, async (req, res) => {
    const parsed = validatedRequestSchema.safeParse(req.body);
    const photos = Array.isArray(req.files) ? req.files : [];
    if (!parsed.success) {
      const ageRangeError = parsed.error.issues.find(issue => issue.path[0] === "desiredAgeMax");
      res.status(400).json({
        error: ageRangeError?.message ?? `Complete all required fields and upload ${MIN_REQUEST_PHOTOS} to ${MAX_REQUEST_PHOTOS} valid photos.`,
      });
      return;
    }
    if (!isValidRequestPhotos(photos)) {
      res.status(400).json({
        error: `Complete all required fields and upload ${MIN_REQUEST_PHOTOS} to ${MAX_REQUEST_PHOTOS} valid photos.`,
      });
      return;
    }

    const data = parsed.data;
    try {
      await db.createRequest(
        {
          lookingFor: data.lookingFor,
          gender: clean(data.gender),
          preferredGender: clean(data.preferredGender),
          age: data.age,
          desiredAgeMin: data.desiredAgeMin,
          desiredAgeMax: data.desiredAgeMax,
          location: clean(data.location),
          offers: clean(data.offers),
          description: clean(data.description),
          phone: clean(data.whatsapp),
          privacyConsentAt: new Date(),
          status: "pending",
        },
        photos.map(photo => ({
          photoData: photo.buffer.toString("base64"),
          photoMimeType: photo.mimetype,
        })),
      );
      requestLimiter.recordSuccess(getClientKey(req), Date.now());
      res.status(201).json({ ok: true });
    } catch (error) {
      databaseUnavailable(res, error);
    }
  });

  app.post("/api/admin/login", (req, res) => {
    if (!isAdminConfigured()) {
      res.status(503).json({ error: "Admin sign-in is not configured." });
      return;
    }

    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and password." });
      return;
    }

    if (isAdminLoginRateLimited(getClientKey(req), Date.now())) {
      res.status(429).json({ error: "Too many sign-in attempts. Try again later." });
      return;
    }

    if (!verifyAdminCredentials(parsed.data.email, parsed.data.password)) {
      res.status(401).json({ error: "Email or password is incorrect." });
      return;
    }

    const secret = process.env.PAPICONNECT_ADMIN_SESSION_SECRET!;
    const token = createAdminSession(secret);
    setAdminSessionCookie(res, token);
    res.json({ ok: true });
  });

  app.get("/api/admin/session", (req, res) => {
    if (!isAdminConfigured()) {
      res.status(503).json({ error: "Admin sign-in is not configured." });
      return;
    }
    requireAdmin(req, res, () => {
      res.json({ email: process.env.PAPICONNECT_ADMIN_EMAIL });
    });
  });

  app.post("/api/admin/logout", (_req, res) => {
    clearAdminSessionCookie(res);
    res.json({ ok: true });
  });

  app.get("/api/admin/requests", requireAdmin, async (_req, res) => {
    try {
      res.json(await db.listRequestsForAdmin());
    } catch (error) {
      databaseUnavailable(res, error);
    }
  });

  async function sendRequestPhoto(req: Request, res: Response, photoIndex: number): Promise<void> {
    const id = getRequestId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid request ID." });
      return;
    }

    try {
      const photo = await db.getRequestPhoto(id, photoIndex);
      if (!photo) {
        res.status(404).json({ error: "Photo not found." });
        return;
      }
      const photoData = Buffer.from(photo.photoData, "base64");
      if (!isSupportedPhoto(photoData, photo.photoMimeType)) {
        res.status(404).json({ error: "Photo not found." });
        return;
      }
      res
        .set("Cache-Control", "private, no-store")
        .set("X-Content-Type-Options", "nosniff")
        .type(photo.photoMimeType)
        .send(photoData);
    } catch (error) {
      databaseUnavailable(res, error);
    }
  }

  app.get("/api/admin/requests/:id/photo", requireAdmin, (req, res) => sendRequestPhoto(req, res, 0));
  app.get("/api/admin/requests/:id/photos/:index", requireAdmin, (req, res) => {
    const photoIndex = getPhotoIndex(req.params.index);
    if (photoIndex === undefined) {
      res.status(400).json({ error: "Invalid photo index." });
      return;
    }
    void sendRequestPhoto(req, res, photoIndex);
  });

  app.put("/api/admin/requests/:id/status", requireAdmin, async (req, res) => {
    const id = getRequestId(req.params.id);
    const parsed = adminStatusSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: "Invalid request or status." });
      return;
    }

    try {
      const updated = await db.setRequestStatus(id, parsed.data.status);
      if (!updated) {
        res.status(404).json({ error: "Request not found." });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      databaseUnavailable(res, error);
    }
  });

  app.delete("/api/admin/requests/:id", requireAdmin, async (req, res) => {
    const id = getRequestId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid request ID." });
      return;
    }
    try {
      const deleted = await db.deleteRequest(id);
      if (!deleted) {
        res.status(404).json({ error: "Request not found." });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      databaseUnavailable(res, error);
    }
  });
}
