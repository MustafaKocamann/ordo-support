import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import type { DashboardData } from "../types";
import { DashboardPage, formatHours, weekLabel } from "./DashboardPage";

class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const data: DashboardData = {
  generated_at: "2026-12-17T12:00:00Z",
  totals: { tickets: 150, open: 40, median_first_reply_hours: 0.5, median_solve_hours: 30, breached_tickets: 12, satisfaction: 4.2, ratings: 60 },
  weekly: [{ week: "2026-12-14", created: 10, solved: 8, satisfaction: 4, ratings: 3 }],
  by_priority: ["Low", "Normal", "High", "Urgent"].map((priority) => ({
    priority, median_first_reply_hours: 1, median_solve_hours: 5, target_first_reply_hours: 4,
    target_solve_hours: 24, breached_first_reply: 1, breached_solve: 2,
  })),
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", RO);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(data))));
});
afterEach(() => vi.unstubAllGlobals());

test("shows the totals and a section for each chart", async () => {
  render(<DashboardPage />);
  expect(await screen.findByText("4.2 / 5")).toBeInTheDocument();
  expect(screen.getByText("30.0 h")).toBeInTheDocument();
  expect(screen.getByText("30 min")).toBeInTheDocument();
  for (const name of ["Ticket volume by week", "Satisfaction over time", "Median time to first reply", "Median time to solve", "SLA breaches"]) {
    expect(screen.getByRole("region", { name })).toBeInTheDocument();
  }
});

test("shows the error when the API fails", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
  render(<DashboardPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Request failed (500)");
});

test("formats durations and weeks", () => {
  expect(formatHours(null)).toBe("No data");
  expect(formatHours(72)).toBe("3.0 days");
  expect(weekLabel("2026-12-14")).toBe("14 Dec");
});
