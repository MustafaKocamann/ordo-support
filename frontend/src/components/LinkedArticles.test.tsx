import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import type { ArticleSummary } from "../types";
import { LinkedArticles } from "./LinkedArticles";

const art = (id: number, title: string): ArticleSummary => ({
  id, title, category: "Network", snippet: "", updated_at: "2026-12-01T09:00:00Z", ticket_count: 0,
});

let linked: ArticleSummary[];
let calls: string[];
beforeEach(() => {
  linked = [art(1, "Fix Wi-Fi drops")];
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.startsWith("/api/articles?")) return json({ items: [art(2, "Reset a router")], total: 1, categories: [] });
    if (method === "PUT") linked = [...linked, art(2, "Reset a router")];
    if (method === "DELETE") linked = linked.filter((a) => !url.endsWith(`/${a.id}`));
    return json({ items: linked });
  }));
});
afterEach(() => vi.unstubAllGlobals());

it("shows linked articles, links another from a search and unlinks one", async () => {
  render(<MemoryRouter><LinkedArticles ticketId={1001} /></MemoryRouter>);
  expect(await screen.findByText("Fix Wi-Fi drops")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Link an article" }));
  await userEvent.click(await screen.findByRole("button", { name: "Link Reset a router" }));
  await waitFor(() => expect(calls).toContain("PUT /api/tickets/1001/articles/2"));
  expect(await screen.findAllByText("Reset a router")).not.toHaveLength(0);

  await userEvent.click(screen.getByRole("button", { name: "Unlink Fix Wi-Fi drops" }));
  await waitFor(() => expect(screen.queryByText("Fix Wi-Fi drops")).not.toBeInTheDocument());
  expect(calls).toContain("DELETE /api/tickets/1001/articles/1");
});
