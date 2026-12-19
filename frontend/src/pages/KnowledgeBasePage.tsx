import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { createArticle, getArticles } from "../api";
import { ArticleDialog } from "../components/ArticleDialog";
import { formatDate } from "../format";
import type { ArticleInput, ArticleList } from "../types";

export function KnowledgeBasePage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const [search, setSearch] = useState(q);
  const [data, setData] = useState<ArticleList | null>(null);
  const [allCategories, setAllCategories] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  function update(changes: Record<string, string | null>) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  }

  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => update({ q: search.trim() || null }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const query = params.toString();
  useEffect(() => {
    let current = true;
    getArticles(new URLSearchParams(query))
      .then((d) => {
        if (!current) return;
        setData(d);
        setAllCategories(d.categories);
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [query]);

  async function add(input: ArticleInput) {
    const a = await createArticle(input);
    navigate(`/knowledge-base/${a.id}`);
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Knowledge base</h1>
          <p className="muted">{data ? `${data.total} ${data.total === 1 ? "article" : "articles"}` : "Loading…"}</p>
        </div>
        <button className="btn primary" onClick={() => setAdding(true)}>
          New article
        </button>
      </header>

      <div className="filters">
        <input
          className="search"
          type="search"
          aria-label="Search articles"
          placeholder="Search titles, categories and text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Category" value={category} onChange={(e) => update({ category: e.target.value || null })}>
          <option value="">All categories</option>
          {allCategories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {(q || category) && (
          <button
            className="btn ghost"
            onClick={() => {
              setSearch("");
              setParams(new URLSearchParams(), { replace: true });
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {error && <div className="panel error">{error}</div>}
      {data && data.items.length === 0 && <div className="panel empty">No articles match.</div>}
      <div className="article-grid">
        {data?.items.map((a) => (
          <Link key={a.id} to={`/knowledge-base/${a.id}`} className="panel article-card">
            <span className="badge category">{a.category}</span>
            <h3>{a.title}</h3>
            <p>{a.snippet}</p>
            <span className="muted small">
              Updated {formatDate(a.updated_at)} · {a.ticket_count} {a.ticket_count === 1 ? "ticket" : "tickets"}
            </span>
          </Link>
        ))}
      </div>

      {adding && <ArticleDialog title="New article" categories={allCategories} onCancel={() => setAdding(false)} onSubmit={add} />}
    </div>
  );
}
