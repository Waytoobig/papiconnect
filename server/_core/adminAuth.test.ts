import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  createAdminSession,
  isAdminConfigured,
  isValidAdminSession,
  requireAdmin,
  verifyAdminCredentials,
} from "./adminAuth";

const env: NodeJS.ProcessEnv = {
  PAPICONNECT_ADMIN_EMAIL: "admin@example.com",
  PAPICONNECT_ADMIN_PASSWORD: "a-strong-password-value",
  PAPICONNECT_ADMIN_SESSION_SECRET: "a-session-signing-secret-with-at-least-32-characters",
};

describe("admin authentication", () => {
  it("requires strong configured credentials and a session secret", () => {
    expect(isAdminConfigured(env)).toBe(true);
    expect(isAdminConfigured({ ...env, PAPICONNECT_ADMIN_PASSWORD: "short" })).toBe(false);
    expect(isAdminConfigured({ ...env, PAPICONNECT_ADMIN_SESSION_SECRET: "short" })).toBe(false);
  });

  it("matches the configured admin email case-insensitively and password exactly", () => {
    expect(verifyAdminCredentials("ADMIN@example.com", "a-strong-password-value", env)).toBe(true);
    expect(verifyAdminCredentials("admin@example.com", "A-strong-password-value", env)).toBe(false);
    expect(verifyAdminCredentials("other@example.com", "a-strong-password-value", env)).toBe(false);
  });

  it("accepts only signed, unexpired sessions", () => {
    const now = 1_000_000;
    const session = createAdminSession(env.PAPICONNECT_ADMIN_SESSION_SECRET!, now);
    expect(isValidAdminSession(session, env.PAPICONNECT_ADMIN_SESSION_SECRET!, now + 1)).toBe(true);
    expect(isValidAdminSession(session, "different-secret", now + 1)).toBe(false);
    expect(isValidAdminSession(`${session}x`, env.PAPICONNECT_ADMIN_SESSION_SECRET!, now + 1)).toBe(false);
    expect(isValidAdminSession(session, env.PAPICONNECT_ADMIN_SESSION_SECRET!, now + 8 * 60 * 60 * 1000)).toBe(false);
  });

  it("rejects an existing session when admin credentials are no longer configured", () => {
    const response = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    const next = vi.fn();

    requireAdmin({ headers: {} } as Request, response, next, {
      PAPICONNECT_ADMIN_SESSION_SECRET: env.PAPICONNECT_ADMIN_SESSION_SECRET,
    });

    expect(response.status).toHaveBeenCalledWith(503);
    expect(next).not.toHaveBeenCalled();
  });
});
