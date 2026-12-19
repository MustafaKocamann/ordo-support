import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getSatisfaction, submitRating } from "../api";
import type { Satisfaction } from "../types";

const LABELS = ["Very poor", "Poor", "Okay", "Good", "Very good"];

/** The page a customer opens from a link to rate how their ticket was handled. */
export function SatisfactionPage() {
  const { id = "" } = useParams();
  const [s, setS] = useState<Satisfaction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getSatisfaction(id).then(setS).catch((e: Error) => setError(e.message));
  }, [id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!score) return setError("Choose a rating from 1 to 5.");
    setBusy(true);
    setError(null);
    try {
      setS(await submitRating(id, score, comment));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (!s) {
    body = <p className={error ? "error" : "muted"}>{error ?? "Loading…"}</p>;
  } else if (s.rating) {
    body = (
      <>
        <h1>Thank you for your feedback</h1>
        <p>
          You rated this answer <strong className="mono">{s.rating.score} / 5</strong>.
        </p>
        {s.rating.comment && <p className="csat-quote">“{s.rating.comment}”</p>}
      </>
    );
  } else if (s.status !== "Solved") {
    body = (
      <>
        <h1>This ticket is still open</h1>
        <p className="muted">You can rate the answer once the support team has solved your ticket.</p>
      </>
    );
  } else {
    body = (
      <form onSubmit={submit} className="csat-card-form" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <h1>How did we do?</h1>
        <p className="muted">
          Hi {s.customer.split(" ")[0]}, your ticket <span className="mono">#{s.ticket_id}</span> “{s.subject}” has been solved. Please rate the answer you got.
        </p>
        <div role="radiogroup" aria-label="Rating from 1 to 5" className="stars">
          {LABELS.map((label, i) => (
            <button
              type="button"
              key={label}
              role="radio"
              aria-checked={score === i + 1}
              aria-label={`${i + 1} – ${label}`}
              title={label}
              className="star"
              onClick={() => setScore(i + 1)}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <p className="muted" aria-live="polite">{score ? LABELS[score - 1] : "1 is very poor, 5 is very good."}</p>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>
          Comment (optional)
          <textarea value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <div>
          <button className="btn primary" disabled={busy}>
            Send rating
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="csat-shell">
      <div className="csat-card">
        <div className="brand-line">Ordo Support{s ? ` · ${s.organization}` : ""}</div>
        {body}
      </div>
    </div>
  );
}
