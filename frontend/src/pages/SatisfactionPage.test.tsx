import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Satisfaction } from "../types";
import { SatisfactionPage } from "./SatisfactionPage";

const base: Satisfaction = {
  ticket_id: 1007,
  subject: "Router offline",
  customer: "Priya Nair",
  organization: "Northlight Dental",
  status: "Solved",
  can_rate: true,
  rating: null,
  path: "/satisfaction/1007",
};

let state: Satisfaction;
let posted: unknown;

beforeEach(() => {
  posted = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posted = JSON.parse(init.body as string);
        const p = posted as { score: number; comment: string };
        state = { ...state, can_rate: false, rating: { score: p.score, comment: p.comment, created_at: new Date().toISOString() } };
        return new Response(JSON.stringify(state), { status: 201 });
      }
      return new Response(JSON.stringify(state));
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/satisfaction/1007"]}>
      <Routes>
        <Route path="/satisfaction/:id" element={<SatisfactionPage />} />
      </Routes>
    </MemoryRouter>,
  );

test("a customer rates a solved ticket and sees a thank-you", async () => {
  state = base;
  renderPage();
  await screen.findByRole("heading", { name: "How did we do?" });
  await userEvent.click(screen.getByRole("radio", { name: /^4/ }));
  await userEvent.type(screen.getByLabelText(/Comment/), "Fast fix");
  await userEvent.click(screen.getByRole("button", { name: "Send rating" }));
  await screen.findByRole("heading", { name: "Thank you for your feedback" });
  expect(posted).toEqual({ score: 4, comment: "Fast fix" });
  expect(screen.getByText("“Fast fix”")).toBeInTheDocument();
});

test("asks for a rating before sending", async () => {
  state = base;
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: "Send rating" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a rating");
  expect(posted).toBeNull();
});

test("an unsolved ticket cannot be rated", async () => {
  state = { ...base, status: "Open", can_rate: false };
  renderPage();
  await screen.findByRole("heading", { name: "This ticket is still open" });
  expect(screen.queryByRole("button", { name: "Send rating" })).toBeNull();
});
