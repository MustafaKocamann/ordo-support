"""SLA targets: how long each priority gets for a first reply and for solving.

The clocks run in calendar hours from when the ticket was created and never
pause. The first-reply clock stops at the first reply to the customer (or when
the ticket is solved, if it was solved without one). The solve clock stops when
the ticket is solved.

The same rules are written twice: in Python for the numbers shown on each
ticket, and as SQL conditions so the list can be filtered and paginated by the
database. The tests check that the two agree.
"""

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import Integer, and_, case, cast, func, or_

from .db import tickets

HOUR = 3600
DAY = 24 * HOUR

# priority -> (first reply, solve), in seconds
SLA_TARGETS: dict[str, tuple[int, int]] = {
    "Urgent": (1 * HOUR, 4 * HOUR),
    "High": (4 * HOUR, 1 * DAY),
    "Normal": (8 * HOUR, 3 * DAY),
    "Low": (1 * DAY, 7 * DAY),
}

# A running clock is marked "due soon" once this share of the target is left.
DUE_SOON_SHARE = 0.25

_EPOCH = datetime(1970, 1, 1)


def _secs(dt: datetime) -> int:
    """Whole seconds since the epoch, like SQLite's strftime('%s')."""
    return int((dt - _EPOCH).total_seconds() // 1)


def _iso(secs: int) -> str:
    return datetime.fromtimestamp(secs, tz=timezone.utc).isoformat().replace("+00:00", "Z")


def _state(target: int, left: int, running: bool) -> str:
    if not running:
        return "met" if left >= 0 else "missed"
    if left < 0:
        return "breached"
    return "due_soon" if left <= target * DUE_SOON_SHARE else "on_track"


def first_reply_end(first_answered_at: datetime | None, solved_at: datetime | None) -> datetime | None:
    """When the first-reply clock stopped: the first reply, or the solve if there was none."""
    return first_answered_at or solved_at


def _clock(created: datetime, target: int, ended: datetime | None, now: datetime) -> dict[str, Any]:
    due = _secs(created) + target
    end = _secs(ended) if ended else _secs(now)
    left = due - end
    return {
        "target_seconds": target,
        "due_at": _iso(due),
        "stopped_at": _iso(_secs(ended)) if ended else None,
        "seconds_left": left,  # negative when past the target
        "state": _state(target, left, ended is None),
    }


def compute_sla(priority: str, created_at: datetime, first_answered_at: datetime | None,
                solved_at: datetime | None, now: datetime) -> dict[str, Any]:
    first_target, solve_target = SLA_TARGETS[priority]
    first = _clock(created_at, first_target, first_reply_end(first_answered_at, solved_at), now)
    solve = _clock(created_at, solve_target, solved_at, now)
    states = {first["state"], solve["state"]}
    return {
        "first_reply": first,
        "solve": solve,
        "breached": bool(states & {"breached", "missed"}),
        "due_soon": "due_soon" in states and not states & {"breached", "missed"},
    }


# ---- the same rules as SQL, for filtering ----------------------------------

def _epoch(col):
    return cast(func.strftime("%s", col), Integer)


def _target_sql(index: int):
    return case({p: t[index] for p, t in SLA_TARGETS.items()}, value=tickets.c.priority, else_=0)


def _clock_sql(index: int, ended, now: datetime):
    """Returns (running, left) SQL expressions for one clock."""
    now_s = _secs(now)
    created = _epoch(tickets.c.created_at)
    end = case((ended.is_(None), now_s), else_=_epoch(ended))
    left = created + _target_sql(index) - end
    return ended.is_(None), left


def sla_condition(kind: str, now: datetime):
    """SQL condition for sla=breached or sla=due_soon."""
    first_end = func.coalesce(tickets.c.first_answered_at, tickets.c.solved_at)  # as first_reply_end
    clocks = [_clock_sql(0, first_end, now), _clock_sql(1, tickets.c.solved_at, now)]
    breached = or_(*[left < 0 for _, left in clocks])
    if kind == "breached":
        return breached
    soon = or_(*[and_(running, left >= 0, left <= _target_sql(i) * DUE_SOON_SHARE)
                 for i, (running, left) in enumerate(clocks)])
    return and_(~breached, soon)
