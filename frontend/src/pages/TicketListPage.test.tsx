import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import type { Meta, Ticket } from "../types";
import { TicketListPage } from "./TicketListPage";

const meta: Meta = {
  statuses: ["New", "Open", "Waiting on customer", "Solved"],
  priorities: ["Low", "Normal", "High", "Urgent"],
  agents: [{ id: 1, name: "Jordan Ellis" }],
  organizations: [{ id: 4, name: "Northlight Dental", industry: "Healthcare" }],
  contacts: [{ id: 7, name: "Priya Nair", job_title: "Practice Manager", organization_id: 4, organization: "Northlight Dental" }],
};

const ticket = (id: number, over: Partial<Ticket> = {}): Ticket => ({
  id,
  subject: `Subject ${id}`,
  priority: "High",
  status: "Open",
  customer: { id: 7, name: "Priya Nair" },
  organization: { id: 4, name: "Northlight Dental" },
  assignee: null,
  created_at: new Date(Date.now() - 3600_000).toISOString(),
  first_answered_at: null,
  solved_at: null,
  sla: {
    first_reply: { target_seconds: 14400, due_at: "2026-06-10T13:00:00Z", stopped_at: null, seconds_left: 7200, state: "on_track" },
    solve: { target_seconds: 86400, due_at: "2026-06-11T09:00:00Z", stopped_at: null, seconds_left: -600, state: "breached" },
    breached: true,
    due_soon: false,
  },
  rating: null,
  ...over,
});

let calls: string[];

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
      if (url === "/api/meta") return json(meta);
      if (init?.method === "POST") return json(ticket(1151, { subject: "Router offline", status: "New" }), 201);
      return json({ items: [ticket(1002), ticket(1001, { assignee: { id: 1, name: "Jordan Ellis" } })], total: 2, page: 1, page_size: 25 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function renderPage(path = "/tickets") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tickets" element={<TicketListPage />} />
        <Route path="/tickets/:id" element={<div>Detail page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

it("lists tickets with their details", async () => {
  renderPage();
  expect(await screen.findByText("Subject 1002")).toBeInTheDocument();
  const row = screen.getByText("Subject 1001").closest("tr")!;
  expect(within(row).getByText("#1001")).toBeInTheDocument();
  expect(within(row).getByText("Jordan Ellis")).toBeInTheDocument();
  expect(within(row).getByText("High")).toBeInTheDocument();
  expect(screen.getByText("2 tickets")).toBeInTheDocument();
  expect(within(screen.getByText("Subject 1002").closest("tr")!).getByText("Unassigned")).toBeInTheDocument();
});

it("shows the time left on each target and marks breaches", async () => {
  renderPage();
  const row = (await screen.findByText("Subject 1001")).closest("tr")!;
  expect(within(row).getByText("2 h left")).toHaveClass("sla-on-track");
  expect(within(row).getByText("Overdue by 10 min")).toHaveClass("sla-breached");
  expect(within(row).getByText(/Solve: breached/)).toBeInTheDocument();
});

it("filters to breached tickets", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText("Subject 1002");
  await user.selectOptions(screen.getByLabelText("SLA"), "Breached");
  await waitFor(() => expect(calls.at(-1)).toContain("sla=breached"));
});

it("sends filters and search to the API", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText("Subject 1002");
  await screen.findByRole("option", { name: "Northlight Dental" });
  await user.selectOptions(screen.getByLabelText("Status"), "Open");
  await user.selectOptions(screen.getByLabelText("Organization"), "Northlight Dental");
  await user.type(screen.getByLabelText("Search tickets"), "wifi");
  await waitFor(() => {
    const last = calls.filter((c) => c.includes("/api/tickets")).at(-1)!;
    expect(last).toContain("status=Open");
    expect(last).toContain("organization_id=4");
    expect(last).toContain("q=wifi");
  });
});

it("sorts when a column header is clicked, and flips the direction", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText("Subject 1002");
  await user.click(screen.getByRole("button", { name: /Subject/ }));
  await waitFor(() => expect(calls.at(-1)).toContain("sort=subject&dir=asc"));
  await user.click(screen.getByRole("button", { name: /Subject/ }));
  await waitFor(() => expect(calls.at(-1)).toContain("sort=subject&dir=desc"));
});

it("opens a ticket when its row is clicked", async () => {
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByText("Subject 1001"));
  expect(await screen.findByText("Detail page")).toBeInTheDocument();
});

it("adds a ticket from the dialog and checks required fields", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText("Subject 1002");
  await user.click(screen.getByRole("button", { name: "New ticket" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Add ticket" }));
  expect(within(dialog).getByRole("alert")).toHaveTextContent("Choose the customer");
  await user.selectOptions(within(dialog).getByLabelText("Customer"), "7");
  await user.type(within(dialog).getByLabelText("Subject"), "Router offline");
  await user.type(within(dialog).getByLabelText("Customer's message"), "It is down.");
  await user.click(within(dialog).getByRole("button", { name: "Add ticket" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Ticket #1151 added.");
  const post = calls.find((c) => c.startsWith("POST"));
  expect(post).toBe("POST /api/tickets");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("shows an empty state when nothing matches", async () => {
  (fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) =>
    new Response(JSON.stringify(url === "/api/meta" ? meta : { items: [], total: 0, page: 1, page_size: 25 })),
  );
  renderPage("/tickets?q=zzz");
  expect(await screen.findByText("No tickets match these filters.")).toBeInTheDocument();
});

it("keeps a sort chosen right after Clear filters (no late search update undoes it)", async () => {
  const user = userEvent.setup();
  renderPage();
  await screen.findByText("Subject 1002");
  await user.type(screen.getByLabelText("Search tickets"), "wifi");
  await waitFor(() => expect(calls.at(-1)).toContain("q=wifi"));
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  await user.click(screen.getByRole("button", { name: /Subject/ }));
  await waitFor(() => expect(calls.at(-1)).toContain("sort=subject&dir=asc"));
  // wait longer than the search debounce, then check nothing reset the URL
  await new Promise((r) => setTimeout(r, 400));
  expect(calls.at(-1)).toContain("sort=subject&dir=asc");
  expect(screen.getByRole("columnheader", { name: /Subject/ })).toHaveAttribute("aria-sort", "ascending");
  expect(screen.getByLabelText("Search tickets")).toHaveValue("");
});


test("shows the page the server returned when the requested page was past the end", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const json = (b: unknown) => new Response(JSON.stringify(b));
      if (url === "/api/meta") return json(meta);
      return json({ items: [ticket(1001)], total: 60, page: 3, page_size: 25 });
    }),
  );
  render(
    <MemoryRouter initialEntries={["/tickets?page=99"]}>
      <Routes><Route path="/tickets" element={<TicketListPage />} /></Routes>
    </MemoryRouter>,
  );
  expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
});

test("refreshes the list every minute so SLA countdowns stay current", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    render(
      <MemoryRouter initialEntries={["/tickets"]}>
        <Routes><Route path="/tickets" element={<TicketListPage />} /></Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Subject 1002");
    const before = calls.filter((c) => c.startsWith("GET /api/tickets")).length;
    await vi.advanceTimersByTimeAsync(61_000);
    await waitFor(() => expect(calls.filter((c) => c.startsWith("GET /api/tickets")).length).toBeGreaterThan(before));
  } finally {
    vi.useRealTimers();
  }
});
