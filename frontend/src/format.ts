const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

export function formatDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${dateFmt.format(d)}, ${timeFmt.format(d)}`;
}

/** "5 minutes ago", "3 days ago": a short age for a past timestamp. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  if (days < 60) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return formatDate(iso);
}

/** A duration with its two largest units: "2 h 15 min", "3 d 4 h", "40 min". */
export function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(Math.abs(totalSeconds) / 60);
  if (mins < 1) return "under 1 min";
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  return `${m} min`;
}

/** What a target's clock says: time left, overdue, or how a stopped clock ended. */
export function slaLabel(clock: { state: string; seconds_left: number }): string {
  switch (clock.state) {
    case "met":
      return "Met";
    case "missed":
      return `Missed by ${formatDuration(clock.seconds_left)}`;
    case "breached":
      return `Overdue by ${formatDuration(clock.seconds_left)}`;
    default:
      return `${formatDuration(clock.seconds_left)} left`;
  }
}
