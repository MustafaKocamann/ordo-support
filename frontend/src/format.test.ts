import { timeAgo } from "./format";

const now = new Date("2026-06-10T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe("timeAgo", () => {
  it("handles minutes, hours and days", () => {
    expect(timeAgo(ago(20_000), now)).toBe("just now");
    expect(timeAgo(ago(5 * 60_000), now)).toBe("5 min ago");
    expect(timeAgo(ago(3 * 3600_000), now)).toBe("3 hours ago");
    expect(timeAgo(ago(1 * 86400_000), now)).toBe("1 day ago");
    expect(timeAgo(ago(12 * 86400_000), now)).toBe("12 days ago");
  });
  it("falls back to a date for old tickets", () => {
    expect(timeAgo(ago(90 * 86400_000), now)).toMatch(/2026/);
  });
});
