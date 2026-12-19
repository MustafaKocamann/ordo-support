from collections import Counter
from datetime import datetime, timezone

from sqlalchemy import func, select

from support import seed as seed_mod
from support.db import PRIORITIES, STATUSES, articles, organizations, ratings, ticket_articles, tickets


def test_seed_sizes_and_coverage(engine):
    with engine.connect() as c:
        n = c.execute(select(func.count()).select_from(tickets)).scalar_one()
        assert n == 150
        assert c.execute(select(func.count()).select_from(organizations)).scalar_one() == 24
        assert c.execute(select(func.count()).select_from(articles)).scalar_one() >= 15
        assert c.execute(select(func.count()).select_from(ticket_articles)).scalar_one() > 0
        statuses = {r[0] for r in c.execute(select(tickets.c.status))}
        priorities = {r[0] for r in c.execute(select(tickets.c.priority))}
        assert statuses == set(STATUSES) and priorities == set(PRIORITIES)
        solved = c.execute(select(func.count()).select_from(tickets).where(tickets.c.status == "Solved")).scalar_one()
        rated = c.execute(select(func.count()).select_from(ratings)).scalar_one()
        assert 0.6 * solved < rated <= solved


def test_dates_are_relative_to_now_and_consistent(engine):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    with engine.connect() as c:
        for t in c.execute(select(tickets)).mappings():
            assert (now - t["created_at"]).days <= 91
            assert t["created_at"] <= now
            if t["first_answered_at"]:
                assert t["created_at"] < t["first_answered_at"] <= now
            if t["solved_at"]:
                assert t["first_answered_at"] <= t["solved_at"] <= now
            assert (t["status"] == "Solved") == (t["solved_at"] is not None)
            assert (t["status"] == "New") == (t["first_answered_at"] is None)


def test_seed_is_repeatable_and_reset(engine):
    seed_mod.seed(engine)
    with engine.connect() as c:
        assert c.execute(select(func.count()).select_from(tickets)).scalar_one() == 150


def test_ticket_numbers_follow_creation_order(engine):
    with engine.connect() as c:
        rows = c.execute(select(tickets.c.id, tickets.c.created_at).order_by(tickets.c.id)).all()
    assert rows[0][0] == 1001
    assert [r[1] for r in rows] == sorted(r[1] for r in rows)
    assert Counter(r[0] for r in rows).most_common(1)[0][1] == 1
