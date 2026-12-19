import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { SatisfactionPanel } from "./SatisfactionPanel";

afterEach(() => vi.unstubAllGlobals());

const body = (status: string, rating: unknown) => ({
  ticket_id: 7, subject: "s", customer: "C", organization: "O", status,
  can_rate: status === "Solved" && !rating, rating, path: "/satisfaction/7",
});

test("fetches the rating again when the ticket status changes", async () => {
  let current = body("Open", null);
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(current)));
  vi.stubGlobal("fetch", fetchMock);
  const ui = (status: string, solvedAt: string | null) => (
    <MemoryRouter><SatisfactionPanel ticketId={7} status={status} solvedAt={solvedAt} /></MemoryRouter>
  );
  const { rerender } = render(ui("Open", null));
  expect(await screen.findByText(/can rate the answer once the ticket is solved/i)).toBeInTheDocument();

  current = body("Solved", null);
  rerender(ui("Solved", "2026-06-10T10:00:00Z"));
  expect(await screen.findByText(/Not rated yet/i)).toBeInTheDocument();

  // Reopened and solved again: the new solve time makes the panel look again.
  current = body("Solved", { score: 5, comment: null, created_at: "2026-06-11T10:00:00Z" });
  rerender(ui("Solved", "2026-06-11T09:00:00Z"));
  await waitFor(() => expect(screen.getByText("5 / 5")).toBeInTheDocument());
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
