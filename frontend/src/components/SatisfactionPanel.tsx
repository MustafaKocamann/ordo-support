import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSatisfaction } from "../api";
import { formatDate } from "../format";
import type { Satisfaction } from "../types";

/** Shows a ticket's customer rating, or the link to the satisfaction page once the ticket is solved. */
export function SatisfactionPanel({
  ticketId,
  status,
  solvedAt,
}: {
  ticketId: number | string;
  /** The ticket's status and solve time: when they change (solved, reopened, solved again) the rating is fetched again. */
  status?: string;
  solvedAt?: string | null;
}) {
  const [s, setS] = useState<Satisfaction | null>(null);

  useEffect(() => {
    getSatisfaction(ticketId).then(setS).catch(() => setS(null));
  }, [ticketId, status, solvedAt]);

  if (!s) return null;
  return (
    <section className="panel" aria-label="Customer satisfaction">
      <h2>Customer satisfaction</h2>
      {s.rating ? (
        <>
          <p>
            <strong className="mono">{s.rating.score} / 5</strong> <span className="muted">rated {formatDate(s.rating.created_at)}</span>
          </p>
          {s.rating.comment ? <p className="csat-quote">“{s.rating.comment}”</p> : <p className="muted">No comment.</p>}
        </>
      ) : s.status === "Solved" ? (
        <div className="csat-link">
          <span className="muted">Not rated yet. Send this link to the customer:</span>
          <Link to={s.path} className="mono">
            {window.location.origin}
            {s.path}
          </Link>
        </div>
      ) : (
        <p className="muted">The customer can rate the answer once the ticket is solved.</p>
      )}
    </section>
  );
}
