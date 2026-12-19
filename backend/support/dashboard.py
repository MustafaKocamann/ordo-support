"""Numbers for the dashboard, computed from the tickets in the database."""

from __future__ import annotations

from datetime import datetime, timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.engine import Connection

from .db import PRIORITIES, ratings, tickets

WEEKS = 13  # about three months

H = timedelta(hours=1)
# Same targets as the intent: (first reply, solve). Kept here so the dashboard stands alone.
DASHBOARD_SLA = {
    "Urgent": (1 * H, 4 * H),
    "High": (4 * H, 24 * H),
    "Normal": (8 * H, 72 * H),
    "Low": (24 * H, 168 * H),
}


def week_start(dt: datetime) -> datetime:
    return (dt - timedelta(days=dt.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)


def _hours(delta: timedelta) -> float:
    return round(delta.total_seconds() / 3600, 1)


def build_dashboard(conn: Connection, now: datetime) -> dict:
    first = week_start(now) - timedelta(weeks=WEEKS - 1)
    starts = [first + timedelta(weeks=i) for i in range(WEEKS)]
    index = {s: i for i, s in enumerate(starts)}
    weekly = [
        {"week": s.date().isoformat(), "created": 0, "solved": 0, "rating_sum": 0, "rating_count": 0}
        for s in starts
    ]

    rows = conn.execute(select(tickets)).mappings().all()
    reply_h: dict[str, list[float]] = {p: [] for p in PRIORITIES}
    solve_h: dict[str, list[float]] = {p: [] for p in PRIORITIES}
    breaches = {p: {"first_reply": 0, "solve": 0} for p in PRIORITIES}
    breached_tickets = 0
    open_count = 0

    for t in rows:
        p = t["priority"]
        i = index.get(week_start(t["created_at"]))
        if i is not None:
            weekly[i]["created"] += 1
        if t["solved_at"]:
            j = index.get(week_start(t["solved_at"]))
            if j is not None:
                weekly[j]["solved"] += 1
        else:
            open_count += 1
        if t["first_answered_at"]:
            reply_h[p].append(_hours(t["first_answered_at"] - t["created_at"]))
        if t["solved_at"]:
            solve_h[p].append(_hours(t["solved_at"] - t["created_at"]))

        reply_target, solve_target = DASHBOARD_SLA[p]
        reply_end = t["first_answered_at"] or now
        solve_end = t["solved_at"] or now
        late_reply = reply_end - t["created_at"] > reply_target
        late_solve = solve_end - t["created_at"] > solve_target
        breaches[p]["first_reply"] += late_reply
        breaches[p]["solve"] += late_solve
        breached_tickets += late_reply or late_solve

    all_scores = []
    for r in conn.execute(select(ratings)).mappings().all():
        all_scores.append(r["score"])
        i = index.get(week_start(r["created_at"]))
        if i is not None:
            weekly[i]["rating_sum"] += r["score"]
            weekly[i]["rating_count"] += 1

    def med(values: list[float]) -> float | None:
        return round(median(values), 1) if values else None

    all_reply = [v for vs in reply_h.values() for v in vs]
    all_solve = [v for vs in solve_h.values() for v in vs]
    return {
        "generated_at": now.isoformat() + "Z",
        "totals": {
            "tickets": len(rows),
            "open": open_count,
            "median_first_reply_hours": med(all_reply),
            "median_solve_hours": med(all_solve),
            "breached_tickets": breached_tickets,
            "satisfaction": round(sum(all_scores) / len(all_scores), 2) if all_scores else None,
            "ratings": len(all_scores),
        },
        "weekly": [
            {
                "week": w["week"],
                "created": w["created"],
                "solved": w["solved"],
                "satisfaction": round(w["rating_sum"] / w["rating_count"], 2) if w["rating_count"] else None,
                "ratings": w["rating_count"],
            }
            for w in weekly
        ],
        "by_priority": [
            {
                "priority": p,
                "median_first_reply_hours": med(reply_h[p]),
                "median_solve_hours": med(solve_h[p]),
                "target_first_reply_hours": DASHBOARD_SLA[p][0] / H,
                "target_solve_hours": DASHBOARD_SLA[p][1] / H,
                "breached_first_reply": breaches[p]["first_reply"],
                "breached_solve": breaches[p]["solve"],
            }
            for p in PRIORITIES
        ],
    }
