import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getArticle, getArticles, updateArticle } from "../api";
import { ArticleDialog } from "../components/ArticleDialog";
import { PriorityBadge, StatusBadge } from "../components/Badge";
import { formatDate } from "../format";
import type { Article, ArticleInput } from "../types";

export function ArticlePage() {
  const { id } = useParams();
  const [article, setArticle] = useState<Article | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setArticle(null);
    getArticle(id!)
      .then(setArticle)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  const openEditor = useCallback(() => {
    getArticles(new URLSearchParams()).then((d) => setCategories(d.categories)).catch(() => {});
    setEditing(true);
  }, []);

  async function save(input: ArticleInput) {
    setArticle(await updateArticle(article!.id, input));
    setEditing(false);
    setSaved(true);
  }

  if (error) {
    return (
      <div className="page">
        <p className="crumbs"><Link to="/knowledge-base">Knowledge base</Link></p>
        <div className="panel error">{error}</div>
      </div>
    );
  }
  if (!article) return <div className="page muted">Loading…</div>;

  return (
    <div className="page">
      <p className="crumbs"><Link to="/knowledge-base">Knowledge base</Link></p>
      <header className="page-head">
        <div>
          <span className="badge category">{article.category}</span>
          <h1>{article.title}</h1>
          <p className="muted">
            Created {formatDate(article.created_at)} · Updated {formatDate(article.updated_at)}
          </p>
        </div>
        <button className="btn ghost" onClick={openEditor}>
          Edit article
        </button>
      </header>
      {saved && <div className="notice" role="status">Article saved.</div>}

      <div className="panel article-body">{article.body}</div>

      <section className="panel">
        <h2>Linked tickets</h2>
        {article.tickets.length === 0 ? (
          <p className="muted">No tickets are linked to this article yet.</p>
        ) : (
          <ul className="linked-tickets">
            {article.tickets.map((t) => (
              <li key={t.id}>
                <Link to={`/tickets/${t.id}`}>
                  <span className="mono">#{t.id}</span> {t.subject}
                </Link>
                <span className="muted">{t.customer}, {t.organization}</span>
                <StatusBadge status={t.status} />
                <PriorityBadge priority={t.priority} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing && (
        <ArticleDialog
          title="Edit article"
          initial={{ title: article.title, category: article.category, body: article.body }}
          categories={categories}
          onCancel={() => setEditing(false)}
          onSubmit={save}
        />
      )}
    </div>
  );
}
