import { describe, expect, it } from "vitest";
import { toReceivedDate } from "../src/normalize/date.js";

describe("toReceivedDate", () => {
  it("formats a Date to YYYY-MM-DD in UTC", () => {
    expect(toReceivedDate(new Date("2024-11-15T23:30:00Z"))).toBe("2024-11-15");
  });

  it("parses an ISO string", () => {
    expect(toReceivedDate("2023-01-05T10:00:00Z")).toBe("2023-01-05");
  });

  it("pads single-digit months and days", () => {
    expect(toReceivedDate(new Date("2024-03-07T00:00:00Z"))).toBe("2024-03-07");
  });

  it("returns empty string for null/undefined", () => {
    expect(toReceivedDate(null)).toBe("");
    expect(toReceivedDate(undefined)).toBe("");
  });

  it("returns empty string for invalid input", () => {
    expect(toReceivedDate("not-a-date")).toBe("");
  });
});
