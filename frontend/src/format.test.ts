import { formatDuration, slaLabel, timeAgo } from "./format";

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

describe("formatDuration", () => {
  it("uses the two largest units", () => {
    expect(formatDuration(20)).toBe("under 1 min");
    expect(formatDuration(40 * 60)).toBe("40 min");
    expect(formatDuration(2 * 3600)).toBe("2 h");
    expect(formatDuration(2 * 3600 + 15 * 60 + 59)).toBe("2 h 15 min");
    expect(formatDuration(3 * 86400 + 4 * 3600 + 600)).toBe("3 d 4 h");
    expect(formatDuration(-90 * 60)).toBe("1 h 30 min");
  });
});

describe("slaLabel", () => {
  it("describes running and stopped clocks", () => {
    expect(slaLabel({ state: "on_track", seconds_left: 5 * 3600 })).toBe("5 h left");
    expect(slaLabel({ state: "due_soon", seconds_left: 600 })).toBe("10 min left");
    expect(slaLabel({ state: "breached", seconds_left: -3600 })).toBe("Overdue by 1 h");
    expect(slaLabel({ state: "met", seconds_left: 3600 })).toBe("Met");
    expect(slaLabel({ state: "missed", seconds_left: -7200 })).toBe("Missed by 2 h");
  });
});
