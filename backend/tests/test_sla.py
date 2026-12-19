from datetime import datetime, timedelta

import pytest
from sqlalchemy import select

from support.db import tickets
from support.sla import SLA_TARGETS, compute_sla
from support.seed import utcnow

T0 = datetime(2026, 6, 10, 9, 0, 0)
H = timedelta(hours=1)


def sla(priority, created=T0, first=None, solved=None, now=T0):
    return compute_sla(priority, created, first, solved, now)


def test_targets_per_priority():
    assert {p: tuple(s // 3600 for s in t) for p, t in SLA_TARGETS.items()} == {
        "Urgent": (1, 4), "High": (4, 24), "Normal": (8, 72), "Low": (24, 168)}


def test_running_clock_counts_down_in_calendar_hours():
    s = sla("Normal", now=T0 + 3 * H)
    assert s["first_reply"]["seconds_left"] == 5 * 3600
    assert s["first_reply"]["state"] == "on_track"
    assert s["solve"]["seconds_left"] == 69 * 3600
    assert s["first_reply"]["due_at"] == "2026-06-10T17:00:00Z"
    assert not s["breached"] and not s["due_soon"]


def test_clock_does_not_pause_overnight_or_weekends():
    s = sla("Low", created=datetime(2026, 6, 12, 17, 0), now=datetime(2026, 6, 14, 17, 0))  # Friday to Sunday
    assert s["first_reply"]["seconds_left"] == -24 * 3600
    assert s["first_reply"]["state"] == "breached"


@pytest.mark.parametrize("priority,elapsed,state", [
    ("Urgent", timedelta(minutes=44), "on_track"),
    ("Urgent", timedelta(minutes=45), "due_soon"),  # exactly a quarter left
    ("Urgent", timedelta(hours=1), "due_soon"),     # exactly at the target
    ("Urgent", timedelta(hours=1, seconds=1), "breached"),
])
def test_first_reply_states(priority, elapsed, state):
    assert sla(priority, now=T0 + elapsed)["first_reply"]["state"] == state


def test_ticket_flags():
    soon = sla("Urgent", now=T0 + timedelta(minutes=50))
    assert soon["due_soon"] and not soon["breached"]
    late = sla("Urgent", now=T0 + 2 * H)
    assert late["breached"] and not late["due_soon"]


def test_reply_stops_first_reply_clock_only():
    s = sla("High", first=T0 + 2 * H, now=T0 + 30 * H)
    assert s["first_reply"]["state"] == "met"
    assert s["first_reply"]["seconds_left"] == 2 * 3600  # frozen at the reply
    assert s["solve"]["state"] == "breached"
    assert s["breached"]


def test_late_reply_stays_missed_after_it_is_sent():
    s = sla("Urgent", first=T0 + 3 * H, now=T0 + 3 * H)
    assert s["first_reply"]["state"] == "missed" and s["first_reply"]["seconds_left"] == -2 * 3600
    assert s["breached"]


def test_solved_ticket_stops_both_clocks():
    s = sla("Normal", first=T0 + H, solved=T0 + 48 * H, now=T0 + 500 * H)
    assert s["first_reply"]["state"] == "met" and s["solve"]["state"] == "met"
    assert not s["breached"] and not s["due_soon"]


def test_solved_without_a_reply_stops_the_reply_clock_at_solve():
    s = sla("Normal", solved=T0 + 2 * H, now=T0 + 500 * H)
    assert s["first_reply"]["state"] == "met"


def test_api_shape_and_filter_agree_with_python_rules(client, engine):
    now = utcnow()
    with engine.connect() as conn:
        rows = conn.execute(select(tickets)).mappings().all()
    assert len(rows) == 150
    expected = {}
    for t in rows:
        expected[t["id"]] = compute_sla(t["priority"], t["created_at"], t["first_answered_at"], t["solved_at"], now)
    for kind in ("breached", "due_soon"):
        got = set()
        for page in (1, 2):
            res = client.get("/api/tickets", params={"sla": kind, "page_size": 100, "page": page}).json()
            got |= {t["id"] for t in res["items"]}
            assert all(t["sla"][kind] for t in res["items"])
        assert got == {i for i, s in expected.items() if s[kind]}
        assert 0 < len(got) < 150  # the sample data has both kinds


def test_breached_filter_combines_with_other_filters(client):
    r = client.get("/api/tickets", params={"sla": "breached", "status": "Open", "page_size": 200}).json()
    assert r["total"] == len(r["items"])
    assert all(t["status"] == "Open" and t["sla"]["breached"] for t in r["items"])


def test_bad_sla_value_is_rejected(client):
    assert client.get("/api/tickets", params={"sla": "nope"}).status_code == 422


def test_new_ticket_starts_on_track(client):
    m = client.get("/api/meta").json()
    t = client.post("/api/tickets", json={"subject": "Printer jam", "contact_id": m["contacts"][0]["id"],
                                          "priority": "Urgent", "message": "Stuck."}).json()
    assert t["sla"]["first_reply"]["state"] in ("on_track", "due_soon")
    assert t["sla"]["first_reply"]["target_seconds"] == 3600 and t["sla"]["solve"]["target_seconds"] == 4 * 3600
    assert not t["sla"]["breached"]


def test_ticket_detail_has_sla_and_reply_stops_first_reply_clock(client):
    t = client.post("/api/tickets", json={"subject": "Printer jam", "contact_id": client.get("/api/meta").json()["contacts"][0]["id"],
                                          "priority": "Urgent", "assignee_id": 1, "message": "Stuck."}).json()
    d = client.get(f"/api/tickets/{t['id']}").json()
    assert d["sla"]["first_reply"]["stopped_at"] is None
    d = client.post(f"/api/tickets/{t['id']}/messages", json={"kind": "reply", "body": "On it."}).json()
    assert d["sla"]["first_reply"]["stopped_at"] is not None and d["sla"]["first_reply"]["state"] == "met"
    assert d["sla"]["solve"]["state"] != "met"
    d = client.patch(f"/api/tickets/{t['id']}", json={"priority": "Low"}).json()
    assert d["sla"]["solve"]["target_seconds"] == 7 * 86400  # follows the new priority
