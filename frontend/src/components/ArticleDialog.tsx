import { type FormEvent, useEffect, useRef, useState } from "react";
import type { ArticleInput } from "../types";

interface Props {
  title: string;
  initial?: ArticleInput;
  categories: string[];
  onCancel: () => void;
  onSubmit: (input: ArticleInput) => Promise<void>;
}

export function ArticleDialog({ title, initial, categories, onCancel, onSubmit }: Props) {
  const [name, setName] = useState(initial?.title ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Add a title.");
    if (!category.trim()) return setError("Add a category.");
    if (!body.trim()) return setError("Write the article.");
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ title: name.trim(), category: category.trim(), body: body.trim() });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form className="dialog wide" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit}>
        <h2>{title}</h2>
        <label>
          Title
          <input ref={first} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Category
          <input value={category} maxLength={60} list="article-categories" onChange={(e) => setCategory(e.target.value)} />
          <datalist id="article-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label>
          Article
          <textarea rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Saving…" : "Save article"}
          </button>
        </div>
      </form>
    </div>
  );
}
