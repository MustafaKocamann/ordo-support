from datetime import datetime, timedelta

from sqlalchemy import insert

from support.dashboard import build_dashboard, week_start
from support.db import create_schema, make_engine, tickets, agents, organizations, contacts, ratings

NOW = datetime(2026, 12, 17, 12, 0)  # a Thursday


def _engine(tmp_path):
    eng = make_engine(tmp_path / "d.db")
    create_schema(eng)
    with eng.begin() as c:
        c.execute(insert(organizations).values(id=1, name="Org", industry="X"))
        c.execute(insert(contacts).values(id=1, organization_id=1, name="Cu", job_title="J", email="c@x.example"))
        c.execute(insert(agents).values(id=1, name="Ag", email="a@x.example"))
    return eng


def _ticket(c, id, priority, created, answered=None, solved=None, status="Open"):
    c.execute(insert(tickets).values(
        id=id, subject="s", contact_id=1, priority=priority, status=status, assignee_id=1,
        created_at=created, first_answered_at=answered, solved_at=solved))


def test_week_start_is_monday():
    assert week_start(NOW) == datetime(2026, 12, 14)


def test_dashboard_numbers(tmp_path):
    eng = _engine(tmp_path)
    with eng.begin() as c:
        # Urgent, answered in 30 min, solved in 3 h: on time.
        _ticket(c, 1, "Urgent", NOW - timedelta(days=1), NOW - timedelta(days=1) + timedelta(minutes=30),
                NOW - timedelta(days=1) + timedelta(hours=3), "Solved")
        # Urgent, answered after 2 h: first reply breached; solved after 6 h: solve breached.
        _ticket(c, 2, "Urgent", NOW - timedelta(days=9), NOW - timedelta(days=9) + timedelta(hours=2),
                NOW - timedelta(days=9) + timedelta(hours=6), "Solved")
        # Normal, still open after 2 days with no reply: reply breached, solve not yet.
        _ticket(c, 3, "Normal", NOW - timedelta(days=2))
        c.execute(insert(ratings).values(ticket_id=1, solved_at=NOW - timedelta(days=1) + timedelta(hours=3), score=5, comment=None, created_at=NOW - timedelta(hours=5)))
        c.execute(insert(ratings).values(ticket_id=2, solved_at=NOW - timedelta(days=9) + timedelta(hours=6), score=3, comment=None, created_at=NOW - timedelta(days=8)))
    with eng.connect() as c:
        d = build_dashboard(c, NOW)

    assert d["totals"]["tickets"] == 3 and d["totals"]["open"] == 1
    assert d["totals"]["breached_tickets"] == 2
    assert d["totals"]["satisfaction"] == 4.0
    assert d["totals"]["median_first_reply_hours"] == 1.2  # median of 0.5 and 2.0 (ticket 3 has no reply)
    urgent = next(r for r in d["by_priority"] if r["priority"] == "Urgent")
    assert urgent["median_solve_hours"] == 4.5
    assert urgent["breached_first_reply"] == 1 and urgent["breached_solve"] == 1
    normal = next(r for r in d["by_priority"] if r["priority"] == "Normal")
    assert normal["breached_first_reply"] == 1 and normal["breached_solve"] == 0
    assert normal["median_first_reply_hours"] is None
    weeks = d["weekly"]
    assert len(weeks) == 13 and weeks[-1]["week"] == "2026-12-14"
    assert sum(w["created"] for w in weeks) == 3
    assert weeks[-1]["satisfaction"] == 5.0 and weeks[-2]["satisfaction"] == 3.0


def test_dashboard_endpoint_matches_database(client):
    d = client.get("/api/dashboard").json()
    total = client.get("/api/tickets", params={"page_size": 1}).json()["total"]
    assert d["totals"]["tickets"] == total == 150
    assert len(d["weekly"]) >= 13
    assert sum(w["created"] for w in d["weekly"]) == total
    assert [r["priority"] for r in d["by_priority"]] == ["Low", "Normal", "High", "Urgent"]
    assert 1 <= d["totals"]["satisfaction"] <= 5


def test_weekly_window_covers_old_tickets(tmp_path):
    eng = _engine(tmp_path)
    with eng.begin() as c:
        _ticket(c, 1, "Low", NOW - timedelta(weeks=30))
        _ticket(c, 2, "Low", NOW - timedelta(days=1))
    with eng.connect() as c:
        d = build_dashboard(c, NOW)
    assert len(d["weekly"]) == 31
    assert sum(w["created"] for w in d["weekly"]) == d["totals"]["tickets"] == 2


def test_breaches_use_the_sla_rules(tmp_path):
    """Solved without a reply: the solve counts as the first reply, like on the ticket page."""
    from support.sla import compute_sla

    eng = _engine(tmp_path)
    created = NOW - timedelta(days=2)
    solved = created + timedelta(hours=3)  # Urgent: first reply due in 1 h, solve in 4 h
    with eng.begin() as c:
        _ticket(c, 1, "Urgent", created, None, solved, "Solved")
        _ticket(c, 2, "Normal", created, None, created + timedelta(hours=2), "Solved")
    with eng.connect() as c:
        d = build_dashboard(c, NOW)
    sla = compute_sla("Urgent", created, None, solved, NOW)
    assert sla["first_reply"]["state"] == "missed" and sla["breached"] is True
    assert d["totals"]["breached_tickets"] == 1
    urgent = next(r for r in d["by_priority"] if r["priority"] == "Urgent")
    assert urgent["breached_first_reply"] == 1 and urgent["breached_solve"] == 0


def test_only_the_current_cycle_rating_counts(tmp_path):
    eng = _engine(tmp_path)
    solved = NOW - timedelta(days=3)
    with eng.begin() as c:
        _ticket(c, 1, "Low", NOW - timedelta(days=5), None, solved, "Solved")
        c.execute(insert(ratings).values(ticket_id=1, solved_at=NOW - timedelta(days=4), score=1,
                                         comment=None, created_at=NOW - timedelta(days=4)))
        c.execute(insert(ratings).values(ticket_id=1, solved_at=solved, score=5,
                                         comment=None, created_at=NOW - timedelta(days=2)))
    with eng.connect() as c:
        d = build_dashboard(c, NOW)
    assert d["totals"]["ratings"] == 1 and d["totals"]["satisfaction"] == 5.0
