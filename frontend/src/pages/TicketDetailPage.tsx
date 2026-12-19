import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { addMessage, changeTicket, getMeta, getTicket } from "../api";
import { LinkedArticles } from "../components/LinkedArticles";
import { PriorityBadge, StatusBadge } from "../components/Badge";
import { SlaBadge } from "../components/SlaBadge";
import { SatisfactionPanel } from "../components/SatisfactionPanel";
import { Timeline } from "../components/Timeline";
import { formatDateTime } from "../format";
import type { MessageKind, Meta, TicketChanges, TicketDetail } from "../types";

const COMPOSER: { kind: MessageKind; label: string; button: string; hint: string }[] = [
  { kind: "reply", label: "Reply", button: "Send reply", hint: "Written as the assignee. The customer sees this." },
  { kind: "note", label: "Internal note", button: "Add note", hint: "Only the team sees this." },
  { kind: "customer", label: "Customer answer", button: "Record answer", hint: "Record what the customer said by email or phone." },
];

export function TicketDetailPage() {
  const { id = "" } = useParams();
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [kind, setKind] = useState<MessageKind>("reply");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  busyRef.current = busy;

  useEffect(() => {
    let live = true;
    setTicket(null);
    setError(null);
    getTicket(id)
      .then((t) => live && setTicket(t))
      .catch((e: Error) => live && setError(e.message));
    getMeta().then((m) => live && setMeta(m)).catch(() => {});
    // SLA countdowns are computed by the server, so fetch again every minute to keep them current.
    const timer = setInterval(() => {
      if (busyRef.current) return;
      getTicket(id)
        .then((t) => live && !busyRef.current && setTicket(t))
        .catch(() => {});
    }, 60_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [id]);

  async function run(action: () => Promise<TicketDetail>): Promise<boolean> {
    setBusy(true);
    setActionError(null);
    try {
      setTicket(await action());
      return true;
    } catch (e) {
      setActionError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ticket || !body.trim()) return;
    if (await run(() => addMessage(ticket.id, kind, body.trim()))) setBody("");
  }

  const change = (changes: TicketChanges) => ticket && run(() => changeTicket(ticket.id, changes));
  const mode = COMPOSER.find((c) => c.kind === kind)!;

  if (error)
    return (
      <div className="page">
        <p className="crumbs"><Link to="/tickets">Tickets</Link></p>
        <div className="panel error" role="alert">{error}</div>
      </div>
    );
  if (!ticket) return <div className="page"><div className="panel empty">Loading ticket…</div></div>;

  return (
    <div className="page">
      <p className="crumbs"><Link to="/tickets">Tickets</Link></p>
      <div className="page-head">
        <div>
          <h1>{ticket.subject}</h1>
          <p className="muted">
            <span className="mono">#{ticket.id}</span> · {ticket.customer.name}, {ticket.organization.name}
          </p>
        </div>
        <div className="badges"><StatusBadge status={ticket.status} /><PriorityBadge priority={ticket.priority} /></div>
      </div>

      {actionError && <div className="panel error" role="alert">{actionError}</div>}

      <div className="detail-grid">
        <div className="detail-main">
          <section className="panel">
            <Timeline items={ticket.timeline} />
          </section>
          <form className={`panel composer kind-${kind}`} onSubmit={submit} aria-label="Add to conversation">
            <div className="tabs" role="tablist">
              {COMPOSER.map((c) => (
                <button key={c.kind} type="button" role="tab" aria-selected={c.kind === kind}
                  className={`tab${c.kind === kind ? " active" : ""}`} onClick={() => setKind(c.kind)}>
                  {c.label}
                </button>
              ))}
            </div>
            <textarea aria-label={mode.label} rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="composer-foot">
              <span className="muted">{mode.hint}</span>
              <button className="btn primary" disabled={busy || !body.trim()}>{mode.button}</button>
            </div>
          </form>
        </div>

        <aside className="detail-side">
          <section className="panel side-section" aria-label="Ticket properties">
            <h2>Details</h2>
            <label>Status
              <select value={ticket.status} disabled={busy} onChange={(e) => change({ status: e.target.value as TicketDetail["status"] })}>
                {(meta?.statuses ?? [ticket.status]).map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label>Priority
              <select value={ticket.priority} disabled={busy} onChange={(e) => change({ priority: e.target.value as TicketDetail["priority"] })}>
                {(meta?.priorities ?? [ticket.priority]).map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label>Assignee
              <select value={ticket.assignee?.id ?? ""} disabled={busy}
                onChange={(e) => change({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Unassigned</option>
                {(meta?.agents ?? (ticket.assignee ? [ticket.assignee] : [])).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          </section>
          <section className="panel side-section" aria-label="SLA">
            <h2>SLA</h2>
            <div className="sla-list">
              {([["First reply", ticket.sla.first_reply], ["Solve", ticket.sla.solve]] as const).map(([label, clock]) => (
                <div className="sla-row" key={label}>
                  <div className="sla-row-head">
                    <span className="sla-label">{label}</span>
                    <SlaBadge clock={clock} label={label} />
                  </div>
                  <div className="sla-due muted">Due {formatDateTime(clock.due_at)}</div>
                </div>
              ))}
            </div>
          </section>
          <section className="panel side-section" aria-label="Dates">
            <h2>Dates</h2>
            <dl>
              <dt>Created</dt><dd>{formatDateTime(ticket.created_at)}</dd>
              <dt>First answered</dt><dd>{ticket.first_answered_at ? formatDateTime(ticket.first_answered_at) : "Not yet"}</dd>
              <dt>Solved</dt><dd>{ticket.solved_at ? formatDateTime(ticket.solved_at) : "Not yet"}</dd>
            </dl>
          </section>
          <LinkedArticles ticketId={ticket.id} />
          <SatisfactionPanel ticketId={ticket.id} status={ticket.status} solvedAt={ticket.solved_at} />
        </aside>
      </div>
    </div>
  );
}
