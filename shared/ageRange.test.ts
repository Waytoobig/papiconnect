import { describe, expect, it } from "vitest";
import { formatDesiredAgeRange, isValidDesiredAgeRange } from "./ageRange";

describe("isValidDesiredAgeRange", () => {
  it("allows inclusive ranges and a single-age range, but rejects reversed bounds", () => {
    expect(isValidDesiredAgeRange(20, 30)).toBe(true);
    expect(isValidDesiredAgeRange(30, 30)).toBe(true);
    expect(isValidDesiredAgeRange(31, 30)).toBe(false);
  });
});

describe("formatDesiredAgeRange", () => {
  it("formats a range or a legacy single age", () => {
    expect(formatDesiredAgeRange(20, 30)).toBe("Looking for ages 20–30");
    expect(formatDesiredAgeRange(35, 35)).toBe("Looking for age 35");
    expect(formatDesiredAgeRange(null, null)).toBe("Age preference not provided");
  });
});
