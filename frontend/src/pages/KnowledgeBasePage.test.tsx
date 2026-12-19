import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import type { ArticleSummary } from "../types";
import { KnowledgeBasePage } from "./KnowledgeBasePage";

const art = (id: number, over: Partial<ArticleSummary> = {}): ArticleSummary => ({
  id, title: `Article ${id}`, category: "Network", snippet: "Steps to fix it.", updated_at: new Date().toISOString(), ticket_count: 2, ...over,
});

let calls: string[];
beforeEach(() => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (init?.method === "POST") return json({ ...art(99, { title: "Reset a router" }), body: "x", created_at: new Date().toISOString(), tickets: [] }, 201);
    return json({ items: [art(1), art(2, { category: "Email", ticket_count: 1 })], total: 2, categories: ["Email", "Network"] });
  }));
});
afterEach(() => vi.unstubAllGlobals());

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/knowledge-base"]}>
      <Routes>
        <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
        <Route path="/knowledge-base/:id" element={<div>Article page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

it("lists articles with category and ticket counts", async () => {
  renderPage();
  expect(await screen.findByText("Article 1")).toBeInTheDocument();
  expect(screen.getByText("2 articles")).toBeInTheDocument();
  expect(screen.getByText(/2 tickets/)).toBeInTheDocument();
  expect(screen.getByText(/1 ticket$/)).toBeInTheDocument();
});

it("searches and filters through the API", async () => {
  renderPage();
  await screen.findByText("Article 1");
  await userEvent.type(screen.getByLabelText("Search articles"), "wifi");
  await waitFor(() => expect(calls.some((c) => c.includes("q=wifi"))).toBe(true));
  await userEvent.selectOptions(screen.getByLabelText("Category"), "Email");
  await waitFor(() => expect(calls.some((c) => c.includes("category=Email"))).toBe(true));
});

it("creates an article and opens it", async () => {
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: "New article" }));
  await userEvent.click(screen.getByRole("button", { name: "Save article" }));
  expect(await screen.findByText("Add a title.")).toBeInTheDocument();
  const dialog = within(screen.getByRole("dialog"));
  await userEvent.type(dialog.getByLabelText("Title"), "Reset a router");
  await userEvent.type(dialog.getByLabelText("Category"), "Network");
  await userEvent.type(dialog.getByLabelText("Article"), "Hold the button.");
  await userEvent.click(screen.getByRole("button", { name: "Save article" }));
  expect(await screen.findByText("Article page")).toBeInTheDocument();
  expect(calls.some((c) => c.startsWith("POST /api/articles"))).toBe(true);
});
