import { slaLabel } from "../format";
import type { SlaClock } from "../types";

const WORDS: Record<string, string> = {
  on_track: "on track",
  due_soon: "close to target",
  breached: "breached",
  met: "met",
  missed: "missed",
};

/** One SLA target: the time left, coloured by how close it is. Reused on the ticket page. */
export function SlaBadge({ clock, label }: { clock: SlaClock; label: string }) {
  const text = slaLabel(clock);
  return (
    <span className={`badge sla sla-${clock.state.replace("_", "-")}`} title={`${label}: ${WORDS[clock.state]}`}>
      <span className="visually-hidden">{`${label}: ${WORDS[clock.state]}, `}</span>
      {text}
    </span>
  );
}
