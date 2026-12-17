import { describe, expect, it } from "vitest";
import { createSuccessfulRequestLimiter } from "./requestRateLimit";

describe("successful request rate limiter", () => {
  it("does not count failed or abandoned attempts", () => {
    const limiter = createSuccessfulRequestLimiter(3, 60 * 60 * 1000);

    expect(limiter.isLimited("client", 0)).toBe(false);
    expect(limiter.isLimited("client", 1)).toBe(false);
    expect(limiter.isLimited("client", 2)).toBe(false);
    expect(limiter.isLimited("client", 3)).toBe(false);
  });

  it("limits three successful submissions and releases them after the window", () => {
    const limiter = createSuccessfulRequestLimiter(3, 60 * 60 * 1000);

    for (const time of [0, 1, 2]) {
      expect(limiter.isLimited("client", time)).toBe(false);
      limiter.recordSuccess("client", time);
    }

    expect(limiter.isLimited("client", 3)).toBe(true);
    expect(limiter.isLimited("client", 60 * 60 * 1000)).toBe(false);
  });
});
