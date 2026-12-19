"""Database schema and connection (SQLAlchemy Core on a SQLite file)."""

from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    Text,
    create_engine,
    event,
)
from sqlalchemy.engine import Engine

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = ROOT / "data" / "support.db"

STATUSES = ["New", "Open", "Waiting on customer", "Solved"]
PRIORITIES = ["Low", "Normal", "High", "Urgent"]

metadata = MetaData()

agents = Table(
    "agents",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False),
    Column("email", String, nullable=False),
)

organizations = Table(
    "organizations",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String, nullable=False, unique=True),
    Column("industry", String, nullable=False),
)

contacts = Table(
    "contacts",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("organization_id", ForeignKey("organizations.id"), nullable=False),
    Column("name", String, nullable=False),
    Column("job_title", String, nullable=False),
    Column("email", String, nullable=False),
)

tickets = Table(
    "tickets",
    metadata,
    Column("id", Integer, primary_key=True),  # the ticket number
    Column("subject", String, nullable=False),
    Column("contact_id", ForeignKey("contacts.id"), nullable=False),
    Column("priority", String, nullable=False),
    Column("status", String, nullable=False),
    Column("assignee_id", ForeignKey("agents.id"), nullable=True),
    Column("created_at", DateTime, nullable=False),
    Column("first_answered_at", DateTime, nullable=True),
    Column("solved_at", DateTime, nullable=True),
)

# kind: customer | reply | note
messages = Table(
    "messages",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("ticket_id", ForeignKey("tickets.id"), nullable=False, index=True),
    Column("kind", String, nullable=False),
    Column("author", String, nullable=False),
    Column("body", Text, nullable=False),
    Column("created_at", DateTime, nullable=False),
)

# field: status | priority | assignee
ticket_events = Table(
    "ticket_events",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("ticket_id", ForeignKey("tickets.id"), nullable=False, index=True),
    Column("field", String, nullable=False),
    Column("old_value", String, nullable=True),
    Column("new_value", String, nullable=True),
    Column("actor", String, nullable=False),
    Column("created_at", DateTime, nullable=False),
)

articles = Table(
    "articles",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("title", String, nullable=False),
    Column("category", String, nullable=False),
    Column("body", Text, nullable=False),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

ticket_articles = Table(
    "ticket_articles",
    metadata,
    Column("ticket_id", ForeignKey("tickets.id"), primary_key=True),
    Column("article_id", ForeignKey("articles.id"), primary_key=True),
)

# One rating per solve cycle. `solved_at` is a copy of the ticket's solved_at when the rating was
# given: a ticket that is reopened and solved again gets a new solved_at, so the old rating stays
# as history and the customer can rate the new answer. The current rating of a ticket is the one
# whose solved_at equals the ticket's solved_at (see `current_rating_join`).
ratings = Table(
    "ratings",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("ticket_id", ForeignKey("tickets.id"), nullable=False, index=True),
    Column("solved_at", DateTime, nullable=False),
    Column("score", Integer, nullable=False),
    Column("comment", Text, nullable=True),
    Column("created_at", DateTime, nullable=False),
    UniqueConstraint("ticket_id", "solved_at", name="uq_ratings_ticket_cycle"),
)


def current_rating_join():
    """ON clause that matches a ticket with the rating for its current solve cycle."""
    from sqlalchemy import and_

    return and_(ratings.c.ticket_id == tickets.c.id, ratings.c.solved_at == tickets.c.solved_at)


def db_path() -> Path:
    return Path(os.environ.get("SUPPORT_DB") or DEFAULT_DB_PATH)


def make_engine(path: Path | str | None = None) -> Engine:
    path = Path(path) if path else db_path()
    if str(path) != ":memory:":
        path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(f"sqlite:///{path}", future=True)

    @event.listens_for(engine, "connect")
    def _pragmas(dbapi_conn, _record):  # pragma: no cover - trivial
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()

    return engine


def _migrate_ratings(engine: Engine) -> None:
    """Databases made before ratings had solve cycles: rebuild the table, keeping every rating."""
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    if not insp.has_table("ratings") or "solved_at" in {c["name"] for c in insp.get_columns("ratings")}:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE ratings RENAME TO ratings_old"))
        conn.execute(text("DROP INDEX IF EXISTS ix_ratings_ticket_id"))
        ratings.create(conn)
        conn.execute(text(
            "INSERT INTO ratings (ticket_id, solved_at, score, comment, created_at) "
            "SELECT r.ticket_id, COALESCE(t.solved_at, r.created_at), r.score, r.comment, r.created_at "
            "FROM ratings_old r JOIN tickets t ON t.id = r.ticket_id"))
        conn.execute(text("DROP TABLE ratings_old"))


def create_schema(engine: Engine) -> None:
    _migrate_ratings(engine)
    metadata.create_all(engine)
