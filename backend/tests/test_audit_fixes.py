"""Regression tests for the audit findings: concurrency, re-rating, search, validation, paging."""

import threading

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, insert, select

from support.db import (
    agents, articles, contacts, create_schema, make_engine, messages, organizations, ratings,
    ticket_events, tickets,
)
from support.main import create_app
from support.seed import SLA_TARGETS, TARGET_HOURS, utcnow


@pytest.fixture()
def empty_client(tmp_path):
    eng = make_engine(tmp_path / "e.db")
    create_schema(eng)
    now = utcnow()
    with eng.begin() as c:
        c.execute(insert(organizations).values(id=1, name="Acme_100% Ltd", industry="X"))
        c.execute(insert(organizations).values(id=2, name="Acmex1000 Ltd", industry="X"))
        c.execute(insert(contacts).values(id=1, organization_id=1, name="Cu", job_title="J", email="c@x.example"))
        c.execute(insert(agents).values(id=1, name="Ag", email="a@x.example"))
        c.execute(insert(tickets).values(id=1, subject="Open one", contact_id=1, priority="Normal",
                                         status="Open", assignee_id=1, created_at=now))
        c.execute(insert(tickets).values(id=2, subject="Other", contact_id=1, priority="Low",
                                         status="Open", assignee_id=1, created_at=now))
        c.execute(insert(messages).values(ticket_id=1, kind="customer", author="Cu", body="hi", created_at=now))
    with TestClient(create_app(eng)) as client:
        client.engine = eng
        yield client


def _events(client, tid):
    with client.engine.connect() as c:
        return c.execute(select(func.count()).select_from(ticket_events).where(ticket_events.c.ticket_id == tid)).scalar_one()


def _run_parallel(n, fn):
    barrier = threading.Barrier(n)
    results = [None] * n

    def work(i):
        barrier.wait()
        results[i] = fn(i)

    threads = [threading.Thread(target=work, args=(i,)) for i in range(n)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    return results


def test_concurrent_solve_logs_one_event_and_keeps_solved_at(empty_client):
    c = empty_client
    for _ in range(3):  # a few rounds, since races are timing dependent
        c.patch("/api/tickets/1", json={"status": "Open"})
        before = _events(c, 1)
        out = _run_parallel(8, lambda i: c.patch("/api/tickets/1", json={"status": "Solved"}))
        assert all(r.status_code == 200 for r in out)
        assert _events(c, 1) - before == 1
        solved = {r.json()["solved_at"] for r in out}
        assert len(solved) == 1


def test_concurrent_ratings_give_one_201_and_the_rest_409(empty_client):
    c = empty_client
    c.patch("/api/tickets/1", json={"status": "Solved"})
    out = _run_parallel(8, lambda i: c.post("/api/tickets/1/satisfaction", json={"score": 5}))
    codes = sorted(r.status_code for r in out)
    assert codes == [201] + [409] * 7


def test_reopened_ticket_can_be_rated_again(empty_client):
    c = empty_client
    c.patch("/api/tickets/1", json={"status": "Solved"})
    assert c.post("/api/tickets/1/satisfaction", json={"score": 2, "comment": "Slow"}).status_code == 201
    first = c.get("/api/tickets/1").json()
    assert first["rating"]["score"] == 2

    # Reopened: the old rating is history, the page shows no rating and says it can't be rated yet.
    reopened = c.patch("/api/tickets/1", json={"status": "Open"}).json()
    assert reopened["rating"] is None
    s = c.get("/api/tickets/1/satisfaction").json()
    assert s["rating"] is None and s["can_rate"] is False
    assert c.post("/api/tickets/1/satisfaction", json={"score": 5}).status_code == 409

    # Solved again: a new rating is possible, and the list and ticket show the newest one.
    c.patch("/api/tickets/1", json={"status": "Solved"})
    assert c.get("/api/tickets/1/satisfaction").json()["can_rate"] is True
    assert c.post("/api/tickets/1/satisfaction", json={"score": 5, "comment": "Great now"}).status_code == 201
    assert c.post("/api/tickets/1/satisfaction", json={"score": 1}).status_code == 409
    item = next(t for t in c.get("/api/tickets").json()["items"] if t["id"] == 1)
    assert item["rating"]["score"] == 5 and c.get("/api/tickets/1").json()["rating"]["score"] == 5
    with c.engine.connect() as conn:
        assert conn.execute(select(func.count()).select_from(ratings)).scalar_one() == 2  # history kept
    d = c.get("/api/dashboard").json()
    assert d["totals"]["ratings"] == 1 and d["totals"]["satisfaction"] == 5.0


def test_old_ratings_table_is_migrated(tmp_path):
    from sqlalchemy import text

    eng = make_engine(tmp_path / "old.db")
    with eng.begin() as c:
        c.execute(text("CREATE TABLE tickets (id INTEGER PRIMARY KEY, solved_at DATETIME)"))
        c.execute(text("INSERT INTO tickets VALUES (1, '2026-01-02 03:04:05.000000')"))
        c.execute(text("CREATE TABLE ratings (ticket_id INTEGER PRIMARY KEY, score INTEGER NOT NULL, "
                       "comment TEXT, created_at DATETIME NOT NULL)"))
        c.execute(text("INSERT INTO ratings VALUES (1, 4, 'ok', '2026-01-03 00:00:00.000000')"))
    from support.db import _migrate_ratings

    _migrate_ratings(eng)
    with eng.connect() as c:
        row = c.execute(text("SELECT ticket_id, solved_at, score FROM ratings")).one()
    assert tuple(row) == (1, "2026-01-02 03:04:05.000000", 4)


def test_search_treats_percent_and_underscore_literally(empty_client):
    c = empty_client
    # Customer organization 1 is "Acme_100% Ltd", organization 2 "Acmex1000 Ltd" (no tickets);
    # a raw "_" or "%" would match every ticket, escaped they match only the literal characters.
    totals = {term: c.get("/api/tickets", params={"q": term}).json()["total"]
              for term in ("%", "_", "100%", "acme_", "ac_e", "a%x", "acmex")}
    assert totals == {"%": 2, "_": 2, "100%": 2, "acme_": 2, "ac_e": 0, "a%x": 0, "acmex": 0}


def test_article_search_escapes_wildcards(client):
    body = client.get("/api/articles").json()
    n_all = len(body["items"] if isinstance(body, dict) else body)
    for term in ("%", "_"):
        got = client.get("/api/articles", params={"q": term}).json()
        got = got["items"] if isinstance(got, dict) else got
        assert len(got) < n_all


@pytest.mark.parametrize("params", [
    {"status": "Bogus"}, {"priority": "Huge"}, {"assignee": "abc"}, {"sort": "nope"}, {"sla": "late"},
    {"page": 0}, {"dir": "up"},
])
def test_invalid_filters_are_422(client, params):
    assert client.get("/api/tickets", params=params).status_code == 422


@pytest.mark.parametrize("body", [{"status": None}, {"priority": None}])
def test_patch_rejects_null_status_and_priority(client, body):
    tid = client.get("/api/tickets").json()["items"][0]["id"]
    assert client.patch(f"/api/tickets/{tid}", json=body).status_code == 422
    assert client.patch(f"/api/tickets/{tid}", json={}).status_code == 200


def test_page_past_the_end_is_clamped(client):
    r = client.get("/api/tickets", params={"page": 999, "page_size": 25}).json()
    assert r["page"] == 6 and len(r["items"]) == 25 and r["total"] == 150
    r = client.get("/api/tickets", params={"page": 999, "status": "New", "q": "zzzzzz"}).json()
    assert r["page"] == 1 and r["items"] == [] and r["total"] == 0


def test_seed_targets_come_from_sla():
    for p, (first, solve) in SLA_TARGETS.items():
        assert TARGET_HOURS[p] == (first / 3600, solve / 3600)
