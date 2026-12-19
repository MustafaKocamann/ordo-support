import { type FormEvent, useEffect, useRef, useState } from "react";
import type { Meta, NewTicketInput, Priority } from "../types";

interface Props {
  meta: Meta;
  onCancel: () => void;
  onSubmit: (input: NewTicketInput) => Promise<void>;
}

export function NewTicketDialog({ meta, onCancel, onSubmit }: Props) {
  const [contactId, setContactId] = useState("");
  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState<Priority>("Normal");
  const [assignee, setAssignee] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!contactId) return setError("Choose the customer who raised the ticket.");
    if (!subject.trim()) return setError("Add a subject.");
    if (!message.trim()) return setError("Add the customer's message.");
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        subject: subject.trim(),
        contact_id: Number(contactId),
        priority,
        assignee_id: assignee ? Number(assignee) : null,
        message: message.trim(),
      });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const byOrg = meta.organizations.map((o) => ({ o, people: meta.contacts.filter((c) => c.organization_id === o.id) }));

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="new-ticket-title" onSubmit={submit} noValidate>
        <h2 id="new-ticket-title">New ticket</h2>
        <p className="muted">Add a ticket on behalf of a customer who emailed or phoned.</p>

        <label>
          Customer
          <select ref={first} name="contact" value={contactId} onChange={(e) => setContactId(e.target.value)}>
            <option value="">Choose a customer</option>
            {byOrg.map(({ o, people }) => (
              <optgroup key={o.id} label={o.name}>
                {people.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}, {c.job_title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <label>
          Subject
          <input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
        </label>

        <div className="row">
          <label>
            Priority
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {meta.priorities.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Assignee
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Unassigned</option>
              {meta.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          Customer's message
          <textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} />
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
            {busy ? "Adding…" : "Add ticket"}
          </button>
        </div>
      </form>
    </div>
  );
}
