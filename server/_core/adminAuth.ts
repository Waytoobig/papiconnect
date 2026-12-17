import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { parse as parseCookieHeader } from "cookie";
import type { NextFunction, Request, Response } from "express";

export const ADMIN_COOKIE_NAME = "papiconnect_admin";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

type AdminEnv = NodeJS.ProcessEnv;

function constantTimeEqual(actual: string, expected: string): boolean {
  const actualHash = createHmac("sha256", "papiconnect-admin-compare").update(actual).digest();
  const expectedHash = createHmac("sha256", "papiconnect-admin-compare").update(expected).digest();
  return timingSafeEqual(actualHash, expectedHash);
}

export function isAdminConfigured(env: AdminEnv = process.env): boolean {
  return Boolean(
    env.PAPICONNECT_ADMIN_EMAIL?.includes("@") &&
    env.PAPICONNECT_ADMIN_PASSWORD &&
    env.PAPICONNECT_ADMIN_PASSWORD.length >= 16 &&
    env.PAPICONNECT_ADMIN_SESSION_SECRET &&
    env.PAPICONNECT_ADMIN_SESSION_SECRET.length >= 32,
  );
}

export function verifyAdminCredentials(
  email: string,
  password: string,
  env: AdminEnv = process.env,
): boolean {
  if (!isAdminConfigured(env)) return false;
  return (
    constantTimeEqual(email.trim().toLowerCase(), env.PAPICONNECT_ADMIN_EMAIL!.trim().toLowerCase()) &&
    constantTimeEqual(password, env.PAPICONNECT_ADMIN_PASSWORD!)
  );
}

export function createAdminSession(secret: string, now = Date.now()): string {
  const payload = Buffer.from(
    JSON.stringify({ expiresAt: now + SESSION_TTL_MS, nonce: randomBytes(16).toString("base64url") }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function isValidAdminSession(token: string | undefined, secret: string, now = Date.now()): boolean {
  if (!token) return false;
  const [payload, providedSignature, extra] = token.split(".");
  if (!payload || !providedSignature || extra !== undefined) return false;

  const expectedSignature = createHmac("sha256", secret).update(payload).digest();
  const actualSignature = Buffer.from(providedSignature, "base64url");
  if (actualSignature.length !== expectedSignature.length || !timingSafeEqual(actualSignature, expectedSignature)) {
    return false;
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || !("expiresAt" in parsed)) return false;
    const expiresAt = parsed.expiresAt;
    return typeof expiresAt === "number" && Number.isFinite(expiresAt) && expiresAt > now;
  } catch {
    return false;
  }
}

export function getAdminSessionToken(req: Request): string | undefined {
  return parseCookieHeader(req.headers.cookie ?? "")[ADMIN_COOKIE_NAME];
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
  env: AdminEnv = process.env,
): void {
  if (!isAdminConfigured(env)) {
    res.status(503).json({ error: "Admin sign-in is not configured." });
    return;
  }
  if (!isValidAdminSession(getAdminSessionToken(req), env.PAPICONNECT_ADMIN_SESSION_SECRET!)) {
    res.status(401).json({ error: "Admin authentication required" });
    return;
  }
  next();
}

export function setAdminSessionCookie(res: Response, token: string): void {
  res.cookie(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/admin",
    maxAge: SESSION_TTL_MS,
  });
}

export function clearAdminSessionCookie(res: Response): void {
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/admin",
  });
}
