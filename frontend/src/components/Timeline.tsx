import { formatDateTime } from "../format";
import type { TimelineEvent, TimelineItem } from "../types";

const KIND_LABEL = { customer: "Customer", reply: "Reply", note: "Internal note" } as const;

export function describeEvent(e: TimelineEvent): string {
  const to = e.new_value;
  switch (e.field) {
    case "assignee":
      if (!to) return `${e.actor} unassigned the ticket (was ${e.old_value})`;
      return e.old_value ? `${e.actor} reassigned the ticket from ${e.old_value} to ${to}` : `${e.actor} assigned the ticket to ${to}`;
    case "status":
      return `${e.actor} changed the status from ${e.old_value} to ${to}`;
    case "priority":
      return `${e.actor} changed the priority from ${e.old_value} to ${to}`;
  }
}

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="timeline" aria-label="Conversation">
      {items.map((item) =>
        item.type === "event" ? (
          <li key={`e${item.id}`} className="tl-event">
            <span>{describeEvent(item)}</span>
            <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
          </li>
        ) : (
          <li key={`m${item.id}`} className={`tl-message kind-${item.kind}`}>
            <header>
              <strong>{item.author}</strong>
              <span className="tl-kind">{KIND_LABEL[item.kind]}</span>
              <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
            </header>
            <p className="tl-body">{item.body}</p>
          </li>
        ),
      )}
    </ol>
  );
}
