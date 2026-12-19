import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { createTicket, getMeta, getTickets } from "../api";
import { PriorityBadge, StatusBadge } from "../components/Badge";
import { SlaBadge } from "../components/SlaBadge";
import { NewTicketDialog } from "../components/NewTicketDialog";
import { formatDate, timeAgo } from "../format";
import type { Meta, NewTicketInput, SortKey, TicketPage } from "../types";

const PAGE_SIZE = 25;

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "id", label: "No." },
  { key: "subject", label: "Subject" },
  { key: "customer", label: "Customer" },
  { key: "organization", label: "Organization" },
  { key: "priority", label: "Priority" },
  { key: "status", label: "Status" },
  { key: "assignee", label: "Assignee" },
  { key: "created_at", label: "Created" },
  { key: "rating", label: "Rating" },
];

const FILTERS = ["status", "priority", "organization_id", "assignee", "sla"] as const;

const REFRESH_MS = 60_000;

export function TicketListPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [data, setData] = useState<TicketPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const q = params.get("q") ?? "";
  const [search, setSearch] = useState(q);
  const sort = (params.get("sort") ?? "created_at") as SortKey;
  const dir = params.get("dir") === "asc" ? "asc" : "desc";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);

  // The URL is the source of truth for filters. `update` can run later than the render that
  // created it (the search debounce below), so it reads the newest params from a ref instead of
  // a closed-over snapshot; otherwise a late update would write back a stale copy of the URL.
  const latest = useRef(params);
  latest.current = params;

  function update(changes: Record<string, string | null>, keepPage = false) {
    const next = new URLSearchParams(latest.current);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!keepPage) next.delete("page");
    latest.current = next;
    setParams(next, { replace: true });
  }

  useEffect(() => {
    getMeta().then(setMeta).catch((e: Error) => setError(e.message));
  }, []);

  // Typing in the search box updates the list after a short pause. The timer is also reset when
  // `q` changes, so clearing the filters cancels a pending search update instead of letting it
  // fire later and undo whatever the user chose in the meantime.
  useEffect(() => {
    if (search.trim() === q) return;
    const t = setTimeout(() => update({ q: search.trim() || null }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, q]);

  const query = params.toString();
  useEffect(() => {
    const p = new URLSearchParams(query);
    p.set("page_size", String(PAGE_SIZE));
    let current = true;
    getTickets(p)
      .then((d) => {
        if (current) {
          setData(d);
          setError(null);
        }
      })
      .catch((e: Error) => current && setError(e.message));
    // SLA countdowns are computed by the server, so fetch again every minute to keep them current.
    const timer = setInterval(() => {
      getTickets(p)
        .then((d) => current && setData(d))
        .catch(() => {});
    }, REFRESH_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [query]);

  function sortBy(key: SortKey) {
    if (sort === key) update({ sort: key, dir: dir === "asc" ? "desc" : "asc" });
    else update({ sort: key, dir: key === "created_at" || key === "id" || key === "priority" || key === "rating" ? "desc" : "asc" });
  }

  function clearAll() {
    setSearch("");
    latest.current = new URLSearchParams();
    setParams(latest.current, { replace: true });
  }

  async function add(input: NewTicketInput) {
    const t = await createTicket(input);
    setAdding(false);
    setNotice(`Ticket #${t.id} added.`);
    clearAll();
  }

  const hasFilters = FILTERS.some((f) => params.get(f)) || q;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  // The server clamps a page past the end, so show the page it actually returned.
  const shownPage = data ? data.page : page;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Tickets</h1>
          <p className="muted">{data ? `${data.total} ${data.total === 1 ? "ticket" : "tickets"}` : "Loading…"}</p>
        </div>
        <button className="btn primary" disabled={!meta} onClick={() => setAdding(true)}>
          New ticket
        </button>
      </header>

      {notice && (
        <div className="notice" role="status">
          {notice}
          <button className="link" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <section className="panel filters" aria-label="Search and filters">
        <input
          type="search"
          className="search"
          placeholder="Search subjects and customers"
          aria-label="Search tickets"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Status" value={params.get("status") ?? ""} onChange={(e) => update({ status: e.target.value || null })}>
          <option value="">All statuses</option>
          {meta?.statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select aria-label="Priority" value={params.get("priority") ?? ""} onChange={(e) => update({ priority: e.target.value || null })}>
          <option value="">All priorities</option>
          {meta?.priorities.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Organization"
          value={params.get("organization_id") ?? ""}
          onChange={(e) => update({ organization_id: e.target.value || null })}
        >
          <option value="">All organizations</option>
          {meta?.organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <select aria-label="Assignee" value={params.get("assignee") ?? ""} onChange={(e) => update({ assignee: e.target.value || null })}>
          <option value="">All assignees</option>
          <option value="unassigned">Unassigned</option>
          {meta?.agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select aria-label="SLA" value={params.get("sla") ?? ""} onChange={(e) => update({ sla: e.target.value || null })}>
          <option value="">All SLA states</option>
          <option value="breached">Breached</option>
          <option value="due_soon">Close to a target</option>
        </select>
        {hasFilters && (
          <button className="btn ghost" onClick={clearAll}>
            Clear filters
          </button>
        )}
      </section>

      {error && (
        <div className="panel error" role="alert">
          Something went wrong: {error}
        </div>
      )}

      <section className="panel table-panel">
        <table className="tickets">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} aria-sort={sort === c.key ? (dir === "asc" ? "ascending" : "descending") : "none"}>
                  <button className="sort" onClick={() => sortBy(c.key)}>
                    {c.label}
                    <span className="arrow" aria-hidden="true">
                      {sort === c.key ? (dir === "asc" ? "▲" : "▼") : ""}
                    </span>
                  </button>
                </th>
              ))}
              <th>First reply</th>
              <th>Solve</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((t) => (
              <tr key={t.id} tabIndex={0} onClick={() => navigate(`/tickets/${t.id}`)} onKeyDown={(e) => e.key === "Enter" && navigate(`/tickets/${t.id}`)}>
                <td className="mono">#{t.id}</td>
                <td className="subject">{t.subject}</td>
                <td>{t.customer.name}</td>
                <td>{t.organization.name}</td>
                <td>
                  <PriorityBadge priority={t.priority} />
                </td>
                <td>
                  <StatusBadge status={t.status} />
                </td>
                <td>{t.assignee?.name ?? <span className="muted">Unassigned</span>}</td>
                <td title={formatDate(t.created_at)}>{timeAgo(t.created_at)}</td>
                <td title={t.rating?.comment ?? undefined}>
                  {t.rating ? <span className="mono">{t.rating.score} / 5</span> : <span className="muted">–</span>}
                </td>
                <td className="sla-cell">
                  <SlaBadge clock={t.sla.first_reply} label="First reply" />
                </td>
                <td className="sla-cell">
                  <SlaBadge clock={t.sla.solve} label="Solve" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && (
          <div className="empty">{hasFilters ? "No tickets match these filters." : "There are no tickets yet."}</div>
        )}
      </section>

      {data && data.total > PAGE_SIZE && (
        <nav className="pager" aria-label="Pages">
          <button className="btn ghost" disabled={shownPage <= 1} onClick={() => update({ page: String(shownPage - 1) }, true)}>
            Previous
          </button>
          <span>
            Page {shownPage} of {totalPages}
          </span>
          <button className="btn ghost" disabled={shownPage >= totalPages} onClick={() => update({ page: String(shownPage + 1) }, true)}>
            Next
          </button>
        </nav>
      )}

      {adding && meta && <NewTicketDialog meta={meta} onCancel={() => setAdding(false)} onSubmit={add} />}
    </div>
  );
}
