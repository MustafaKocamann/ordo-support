"""Sample data. Dates are relative to now, so a fresh copy always looks current."""

from __future__ import annotations

import random
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import insert
from sqlalchemy.engine import Engine

from . import sample_content as sc
from .sla import SLA_TARGETS
from .db import (
    agents,
    articles,
    contacts,
    create_schema,
    make_engine,
    messages,
    metadata,
    organizations,
    ratings,
    ticket_articles,
    ticket_events,
    tickets,
)

H = timedelta(hours=1)
# (first reply, solve) targets in hours, taken from the real SLA targets so the sample data can't drift
TARGET_HOURS = {p: tuple(s / 3600 for s in t) for p, t in SLA_TARGETS.items()}
TICKET_COUNT = 150
FIRST_TICKET_NUMBER = 1001
MAX_AGE_HOURS = 90 * 24


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


def _email(name: str, org: str) -> str:
    local = "".join(c for c in name.lower().replace(" ", ".") if c.isalnum() or c == ".").replace("dr.", "")
    domain = "".join(c for c in org.lower() if c.isalnum()) + ".example"
    return f"{local}@{domain}"


def build_rows(now: datetime, seed: int = 42) -> dict[str, list[dict]]:
    rng = random.Random(seed)
    out: dict[str, list[dict]] = {k: [] for k in
                                  ("agents", "organizations", "contacts", "articles", "tickets", "messages",
                                   "ticket_events", "ticket_articles", "ratings")}

    for i, (name, email) in enumerate(sc.AGENTS, 1):
        out["agents"].append(dict(id=i, name=name, email=email))

    contact_ids_by_org: dict[int, list[int]] = {}
    contact_id = 0
    for oid, (org, industry, c1, t1, c2, t2) in enumerate(sc.CUSTOMERS, 1):
        out["organizations"].append(dict(id=oid, name=org, industry=industry))
        contact_ids_by_org[oid] = []
        for cname, title in ((c1, t1), (c2, t2)):
            contact_id += 1
            out["contacts"].append(dict(id=contact_id, organization_id=oid, name=cname, job_title=title,
                                        email=_email(cname, org)))
            contact_ids_by_org[oid].append(contact_id)

    article_ids: dict[str, int] = {}
    for i, (title, category, body) in enumerate(sc.ARTICLES, 1):
        created = now - timedelta(days=rng.randint(20, 85))
        out["articles"].append(dict(id=i, title=title, category=category, body=body, created_at=created,
                                    updated_at=created + timedelta(days=rng.randint(0, 15))))
        article_ids[title] = i

    agent_names = {a["id"]: a["name"] for a in out["agents"]}
    contact_names = {c["id"]: c["name"] for c in out["contacts"]}

    drafts = []
    for _ in range(TICKET_COUNT):
        topic = rng.choice(sc.TOPICS)
        priority = rng.choices(["Low", "Normal", "High", "Urgent"], [20, 50, 22, 8])[0]
        status = rng.choices(["Solved", "Open", "Waiting on customer", "New"], [62, 15, 10, 13])[0]
        first_t, solve_t = (h * H for h in TARGET_HOURS[priority])
        scenario = rng.random()

        first_frac = rng.choice([rng.uniform(0.05, 0.9)] * 4 + [rng.uniform(1.0, 1.8)])
        first_delay = first_t * first_frac
        if status == "Solved":
            solve_frac = rng.choice([rng.uniform(0.1, 0.95)] * 4 + [rng.uniform(1.0, 1.7)])
            solve_delay = max(solve_t * solve_frac, first_delay + H)
            age = solve_delay + timedelta(hours=rng.uniform(1, MAX_AGE_HOURS) )
            age = min(age, timedelta(hours=MAX_AGE_HOURS))
            age = max(age, solve_delay + H)
        elif status == "New":
            # waiting for a first reply: some close to the target, some past it
            frac = rng.uniform(0.85, 0.97) if scenario < 0.2 else rng.uniform(1.05, 1.8) if scenario < 0.4 else rng.uniform(0.05, 0.7)
            age = first_t * frac
            first_delay = solve_delay = None
        else:
            frac = rng.uniform(0.82, 0.97) if scenario < 0.2 else rng.uniform(1.05, 1.9) if scenario < 0.4 else rng.uniform(0.1, 0.7)
            age = solve_t * frac
            first_delay = min(first_delay, age * 0.6)
            solve_delay = None
        age = max(age, timedelta(minutes=10))
        created = now - age
        drafts.append(dict(topic=topic, priority=priority, status=status, created=created,
                           first_delay=first_delay, solve_delay=solve_delay, org=rng.randint(1, len(sc.CUSTOMERS))))

    drafts.sort(key=lambda d: d["created"])
    msg_id = ev_id = 0

    def add_msg(tid, kind, author, body, at):
        nonlocal msg_id
        msg_id += 1
        out["messages"].append(dict(id=msg_id, ticket_id=tid, kind=kind, author=author, body=body, created_at=at))

    def add_ev(tid, field, old, new, actor, at):
        nonlocal ev_id
        ev_id += 1
        out["ticket_events"].append(dict(id=ev_id, ticket_id=tid, field=field, old_value=old, new_value=new,
                                         actor=actor, created_at=at))

    for n, d in enumerate(drafts):
        tid = FIRST_TICKET_NUMBER + n
        subject, first_msg, reply, resolution, article_title = d["topic"]
        status, created = d["status"], d["created"]
        cid = rng.choice(contact_ids_by_org[d["org"]])
        customer = contact_names[cid]
        unassigned = status == "New" and rng.random() < 0.6
        assignee = None if unassigned else rng.randint(1, len(sc.AGENTS))
        who = agent_names.get(assignee, "Support team")

        first_at = created + d["first_delay"] if d["first_delay"] is not None else None
        solved_at = created + d["solve_delay"] if d["solve_delay"] is not None else None
        if first_at and first_at > now:
            first_at = now - timedelta(minutes=5)

        add_msg(tid, "customer", customer, first_msg, created)
        if assignee:
            add_ev(tid, "assignee", None, who, "Support team", created + timedelta(minutes=rng.randint(1, 30)))
        if first_at:
            add_msg(tid, "reply", who, reply, first_at)
            add_ev(tid, "status", "New", "Open", who, first_at)
            if rng.random() < 0.4:
                add_msg(tid, "note", who, rng.choice(sc.NOTES), first_at + timedelta(minutes=rng.randint(5, 90)))
        if rng.random() < 0.08:
            add_ev(tid, "priority", "Normal" if d["priority"] != "Normal" else "Low", d["priority"], who,
                   created + timedelta(minutes=rng.randint(5, 120)))

        if status == "Waiting on customer":
            add_ev(tid, "status", "Open", "Waiting on customer", who, first_at + timedelta(minutes=2))
        elif status == "Open" and first_at and rng.random() < 0.5:
            at = min(first_at + timedelta(hours=rng.uniform(1, 20)), now - timedelta(minutes=1))
            add_msg(tid, "customer", customer, rng.choice(sc.FOLLOW_UPS), at)
        elif status == "Solved":
            mid = first_at + (solved_at - first_at) / 2
            if rng.random() < 0.6:
                add_ev(tid, "status", "Open", "Waiting on customer", who, first_at + timedelta(minutes=2))
                add_msg(tid, "customer", customer, rng.choice(sc.FOLLOW_UPS), mid)
                add_ev(tid, "status", "Waiting on customer", "Open", who, mid + timedelta(minutes=1))
            add_msg(tid, "reply", who, resolution, solved_at)
            add_ev(tid, "status", "Open", "Solved", who, solved_at)

        out["tickets"].append(dict(
            id=tid, subject=subject, contact_id=cid, priority=d["priority"], status=status,
            assignee_id=assignee, created_at=created, first_answered_at=first_at, solved_at=solved_at))

        if article_title and rng.random() < 0.5:
            out["ticket_articles"].append(dict(ticket_id=tid, article_id=article_ids[article_title]))

        if status == "Solved" and rng.random() < 0.8:
            score = rng.choices([5, 4, 3, 2, 1], [45, 30, 12, 7, 6])[0]
            if d["solve_delay"] > TARGET_HOURS[d["priority"]][1] * H and score > 1 and rng.random() < 0.5:
                score -= 1
            out["ratings"].append(dict(ticket_id=tid, solved_at=solved_at, score=score, comment=rng.choice(sc.RATING_COMMENTS[score]),
                                       created_at=min(solved_at + timedelta(hours=rng.uniform(1, 30)), now)))
    return out


def seed(engine: Engine, now: datetime | None = None) -> dict[str, int]:
    """Replace everything in the database with the sample data."""
    now = now or utcnow()
    rows = build_rows(now)
    metadata.drop_all(engine)
    create_schema(engine)
    tables = metadata.tables
    with engine.begin() as conn:
        for name in ("agents", "organizations", "contacts", "articles", "tickets", "messages",
                     "ticket_events", "ticket_articles", "ratings"):
            if rows[name]:
                conn.execute(insert(tables[name]), rows[name])
    return {k: len(v) for k, v in rows.items()}


def seed_if_empty(engine: Engine) -> bool:
    """Fill a brand new database. Returns True if it seeded."""
    from sqlalchemy import inspect, select, func

    if not inspect(engine).has_table("tickets"):
        seed(engine)
        return True
    with engine.connect() as conn:
        if conn.execute(select(func.count()).select_from(tickets)).scalar_one() == 0:
            seed(engine)
            return True
    return False


def main() -> None:
    engine = make_engine()
    counts = seed(engine)
    print("Database reset to the sample data:", ", ".join(f"{v} {k}" for k, v in counts.items()))


if __name__ == "__main__":
    sys.exit(main())
