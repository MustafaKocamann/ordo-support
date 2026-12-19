import type { Priority, Status } from "../types";

const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge status-${slug(status)}`}>{status}</span>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`badge priority-${slug(priority)}`}>{priority}</span>;
}
