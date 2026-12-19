import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getTicketArticles, linkArticle, unlinkArticle } from "../api";
import type { ArticleSummary } from "../types";
import { ArticlePicker } from "./ArticlePicker";

/** Knowledge base section of the ticket page: linked articles, and a search to link another. */
export function LinkedArticles({ ticketId }: { ticketId: number }) {
  const [items, setItems] = useState<ArticleSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    let live = true;
    setItems(null);
    getTicketArticles(ticketId)
      .then((d) => live && setItems(d.items))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [ticketId]);

  async function unlink(a: ArticleSummary) {
    try {
      setItems((await unlinkArticle(ticketId, a.id)).items);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section className="panel side-section" aria-label="Knowledge base articles">
      <h2>Knowledge base</h2>
      {error && <p className="form-error" role="alert">{error}</p>}
      {items && items.length === 0 && <p className="muted">No articles linked.</p>}
      <ul className="picker-list">
        {(items ?? []).map((a) => (
          <li key={a.id}>
            <Link to={`/knowledge-base/${a.id}`}>{a.title}</Link>
            <button type="button" className="btn ghost small" onClick={() => unlink(a)} aria-label={`Unlink ${a.title}`}>
              Unlink
            </button>
          </li>
        ))}
      </ul>
      {picking ? (
        <>
          <ArticlePicker
            ticketId={ticketId}
            onPick={async (a) => {
              setItems((await linkArticle(ticketId, a.id)).items);
            }}
          />
          <button type="button" className="btn ghost small" onClick={() => setPicking(false)}>
            Done
          </button>
        </>
      ) : (
        <button type="button" className="btn ghost small" onClick={() => setPicking(true)}>
          Link an article
        </button>
      )}
    </section>
  );
}
