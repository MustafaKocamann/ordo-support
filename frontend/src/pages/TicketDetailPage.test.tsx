import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import type { Meta, TicketDetail } from "../types";
import { TicketDetailPage } from "./TicketDetailPage";

const meta: Meta = {
  statuses: ["New", "Open", "Waiting on customer", "Solved"],
  priorities: ["Low", "Normal", "High", "Urgent"],
  agents: [{ id: 1, name: "Jordan Ellis" }],
  organizations: [],
  contacts: [],
};

let ticket: TicketDetail;
let calls: { method: string; url: string; body?: any }[];

beforeEach(() => {
  calls = [];
  ticket = {
    id: 1001, subject: "Wi-Fi keeps dropping", priority: "High", status: "Open",
    customer: { id: 7, name: "Priya Nair" }, organization: { id: 4, name: "Northlight Dental" },
    assignee: { id: 1, name: "Jordan Ellis" },
    created_at: "2026-12-01T09:00:00Z", first_answered_at: null, solved_at: null, rating: null,
    sla: {
      first_reply: { target_seconds: 14400, due_at: "2026-12-01T13:00:00Z", stopped_at: null, seconds_left: -3600, state: "breached" },
      solve: { target_seconds: 86400, due_at: "2026-12-02T09:00:00Z", stopped_at: null, seconds_left: 7200, state: "on_track" },
      breached: true, due_soon: false,
    },
    timeline: [
      { type: "message", id: 1, kind: "customer", author: "Priya Nair", body: "The Wi-Fi drops.", created_at: "2026-12-01T09:00:00Z" },
      { type: "message", id: 2, kind: "note", author: "Jordan Ellis", body: "Check the router.", created_at: "2026-12-01T09:10:00Z" },
      { type: "event", id: 1, field: "status", old_value: "New", new_value: "Open", actor: "Jordan Ellis", created_at: "2026-12-01T09:11:00Z" },
    ],
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    calls.push({ method, url, body });
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url === "/api/meta") return json(meta);
    if (method === "POST") {
      ticket = { ...ticket, timeline: [...ticket.timeline, { type: "message", id: 100 + ticket.timeline.length, kind: body.kind, author: "Jordan Ellis", body: body.body, created_at: "2026-12-01T10:00:00Z" }] };
    }
    if (method === "PATCH") ticket = { ...ticket, ...(body.status ? { status: body.status } : {}) };
    return json(ticket);
  }));
});
afterEach(() => vi.unstubAllGlobals());

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/tickets/1001"]}>
      <Routes><Route path="/tickets/:id" element={<TicketDetailPage />} /></Routes>
    </MemoryRouter>,
  );
}

it("shows the conversation oldest first, with notes and changes", async () => {
  renderPage();
  expect(await screen.findByRole("heading", { name: "Wi-Fi keeps dropping" })).toBeInTheDocument();
  const items = screen.getAllByRole("listitem");
  expect(items).toHaveLength(3);
  expect(items[0]).toHaveTextContent("The Wi-Fi drops.");
  expect(items[1]).toHaveTextContent("Internal note");
  expect(items[1]).toHaveClass("kind-note");
  expect(items[2]).toHaveTextContent("Jordan Ellis changed the status from New to Open");
  expect(screen.getAllByText("Not yet")).toHaveLength(2);
});

it("shows the time left on both SLA targets", async () => {
  renderPage();
  const sla = await screen.findByRole("region", { name: "SLA" });
  expect(within(sla).getByText("Overdue by 1 h")).toHaveClass("sla-breached");
  expect(within(sla).getByText("2 h left")).toHaveClass("sla-on-track");
});

it("sends a reply and clears the box", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Wi-Fi keeps dropping" });
  const send = screen.getByRole("button", { name: "Send reply" });
  expect(send).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Reply"), "We are on it");
  await userEvent.click(send);
  expect(await screen.findByText("We are on it")).toBeInTheDocument();
  expect(calls.find((c) => c.method === "POST")).toMatchObject({ url: "/api/tickets/1001/messages", body: { kind: "reply", body: "We are on it" } });
  await waitFor(() => expect(screen.getByLabelText("Reply")).toHaveValue(""));
});

it("adds an internal note and records a customer answer", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Wi-Fi keeps dropping" });
  await userEvent.click(screen.getByRole("tab", { name: "Internal note" }));
  await userEvent.type(screen.getByLabelText("Internal note"), "Secret");
  await userEvent.click(screen.getByRole("button", { name: "Add note" }));
  await screen.findByText("Secret");
  await userEvent.click(screen.getByRole("tab", { name: "Customer answer" }));
  await userEvent.type(screen.getByLabelText("Customer answer"), "Still down");
  await userEvent.click(screen.getByRole("button", { name: "Record answer" }));
  await screen.findByText("Still down");
  expect(calls.filter((c) => c.method === "POST").map((c) => c.body.kind)).toEqual(["note", "customer"]);
});

it("changes the status", async () => {
  renderPage();
  await screen.findByRole("heading", { name: "Wi-Fi keeps dropping" });
  await userEvent.selectOptions(screen.getByLabelText("Status"), "Solved");
  await waitFor(() => expect(calls.find((c) => c.method === "PATCH")).toMatchObject({ url: "/api/tickets/1001", body: { status: "Solved" } }));
});

it("shows an error for a missing ticket", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "Ticket not found" }), { status: 404 })));
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("Ticket not found");
});
