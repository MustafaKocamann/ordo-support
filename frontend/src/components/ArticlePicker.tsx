import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getArticles } from "../api";
import type { ArticleSummary } from "../types";

interface Props {
  ticketId: number;
  onPick: (article: ArticleSummary) => void | Promise<void>;
}

/**
 * Search box and results for linking an article to a ticket. Articles already
 * linked to the ticket are left out. The ticket page mounts this.
 */
export function ArticlePicker({ ticketId, onPick }: Props) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ArticleSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    const t = setTimeout(() => {
      const p = new URLSearchParams({ exclude_ticket_id: String(ticketId) });
      if (q.trim()) p.set("q", q.trim());
      getArticles(p)
        .then((d) => current && (setItems(d.items), setError(null)))
        .catch((e: Error) => current && setError(e.message));
    }, 200);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [q, ticketId, version]);

  async function pick(a: ArticleSummary) {
    try {
      await onPick(a);
      setVersion((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="picker">
      <input type="search" aria-label="Search articles" placeholder="Search articles to link" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <p className="form-error">{error}</p>}
      {items && items.length === 0 && <p className="muted">No articles match.</p>}
      <ul className="picker-list">
        {(items ?? []).slice(0, 8).map((a) => (
          <li key={a.id}>
            <div>
              <Link to={`/knowledge-base/${a.id}`}>{a.title}</Link>
              <span className="muted"> · {a.category}</span>
            </div>
            <button type="button" className="btn ghost small" onClick={() => pick(a)} aria-label={`Link ${a.title}`}>
              Link
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
