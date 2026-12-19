"""FastAPI app: the JSON API that the frontend uses."""

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated, Callable, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import String, and_, asc, cast, desc, func, insert, or_, select, update
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError

from .db import (
    PRIORITIES,
    STATUSES,
    agents,
    contacts,
    create_schema,
    current_rating_join,
    make_engine,
    messages,
    organizations,
    ratings,
    ticket_events,
    tickets,
)
from .articles import router as articles_router
from .dashboard import build_dashboard
from .seed import seed_if_empty, utcnow
from .search import contains_pattern
from .sla import compute_sla, sla_condition

SORT_COLUMNS = {
    "id": tickets.c.id,
    "subject": tickets.c.subject,
    "customer": contacts.c.name,
    "organization": organizations.c.name,
    "priority": None,  # ordered by rank, below
    "status": None,
    "assignee": agents.c.name,
    "created_at": tickets.c.created_at,
    "rating": None,  # unrated tickets sort below rated ones
}


def _rank(column, order: list[str]):
    from sqlalchemy import case

    return case({v: i for i, v in enumerate(order)}, value=column, else_=len(order))


def iso(dt: datetime | None) -> str | None:
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z") if dt else None


def precise_now() -> datetime:
    """Like utcnow, but keeps microseconds so actions in the same second stay in order."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def get_engine(request: Request) -> Engine:
    return request.app.state.engine


Db = Annotated[Engine, Depends(get_engine)]


class NewMessage(BaseModel):
    kind: Literal["reply", "note", "customer"]
    body: str = Field(min_length=1, max_length=10000)

    @field_validator("body")
    @classmethod
    def not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v


class TicketChanges(BaseModel):
    status: Literal["New", "Open", "Waiting on customer", "Solved"] | None = None
    priority: Literal["Low", "Normal", "High", "Urgent"] | None = None
    # Omit to leave alone; null to unassign.
    assignee_id: int | None = None

    @model_validator(mode="after")
    def no_null_status_or_priority(self):
        # Omitting a field leaves it alone, but status and priority can't be cleared.
        for name in ("status", "priority"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} can't be null; leave it out to keep it as it is")
        return self


class NewRating(BaseModel):
    score: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        return v or None


class NewTicket(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    contact_id: int
    priority: Literal["Low", "Normal", "High", "Urgent"] = "Normal"
    assignee_id: int | None = None
    message: str = Field(min_length=1, max_length=10000)

    @field_validator("subject", "message")
    @classmethod
    def not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v


def create_app(engine: Engine | None = None, clock: Callable[[], datetime] = utcnow) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        eng = engine or make_engine()
        create_schema(eng)
        seed_if_empty(eng)
        app.state.engine = eng
        yield

    app = FastAPI(title="Accountable Support", lifespan=lifespan)
    if engine is not None:
        app.state.engine = engine

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/meta")
    def meta(db: Db):
        with db.connect() as conn:
            ag = conn.execute(select(agents).order_by(agents.c.name)).mappings().all()
            orgs = conn.execute(select(organizations).order_by(organizations.c.name)).mappings().all()
            cts = conn.execute(
                select(contacts, organizations.c.name.label("organization"))
                .join(organizations, organizations.c.id == contacts.c.organization_id)
                .order_by(contacts.c.name)
            ).mappings().all()
        return {
            "statuses": STATUSES,
            "priorities": PRIORITIES,
            "agents": [{"id": a["id"], "name": a["name"]} for a in ag],
            "organizations": [{"id": o["id"], "name": o["name"], "industry": o["industry"]} for o in orgs],
            "contacts": [
                {"id": c["id"], "name": c["name"], "job_title": c["job_title"],
                 "organization_id": c["organization_id"], "organization": c["organization"]}
                for c in cts
            ],
        }

    base = (
        select(
            tickets.c.id,
            tickets.c.subject,
            tickets.c.priority,
            tickets.c.status,
            tickets.c.created_at,
            tickets.c.first_answered_at,
            tickets.c.solved_at,
            contacts.c.id.label("contact_id"),
            contacts.c.name.label("customer"),
            organizations.c.id.label("organization_id"),
            organizations.c.name.label("organization"),
            agents.c.id.label("assignee_id"),
            agents.c.name.label("assignee"),
            ratings.c.score.label("rating_score"),
            ratings.c.comment.label("rating_comment"),
            ratings.c.created_at.label("rating_created_at"),
        )
        .select_from(
            tickets.join(contacts, contacts.c.id == tickets.c.contact_id)
            .join(organizations, organizations.c.id == contacts.c.organization_id)
            .outerjoin(agents, agents.c.id == tickets.c.assignee_id)
            .outerjoin(ratings, current_rating_join())
        )
    )

    def rating_out(r) -> dict | None:
        if r["rating_score"] is None:
            return None
        return {"score": r["rating_score"], "comment": r["rating_comment"], "created_at": iso(r["rating_created_at"])}

    def row_out(r) -> dict:
        return {
            "id": r["id"],
            "subject": r["subject"],
            "priority": r["priority"],
            "status": r["status"],
            "customer": {"id": r["contact_id"], "name": r["customer"]},
            "organization": {"id": r["organization_id"], "name": r["organization"]},
            "assignee": {"id": r["assignee_id"], "name": r["assignee"]} if r["assignee_id"] else None,
            "created_at": iso(r["created_at"]),
            "first_answered_at": iso(r["first_answered_at"]),
            "solved_at": iso(r["solved_at"]),
            "sla": compute_sla(r["priority"], r["created_at"], r["first_answered_at"], r["solved_at"], clock()),
            "rating": rating_out(r),
        }

    @app.get("/api/tickets")
    def list_tickets(
        db: Db,
        q: str = "",
        status: Annotated[list[str], Query()] = [],
        priority: Annotated[list[str], Query()] = [],
        organization_id: Annotated[list[int], Query()] = [],
        assignee: Annotated[list[str], Query(description="Agent ids, or 'unassigned'")] = [],
        sla: Annotated[Literal["breached", "due_soon"] | None, Query(description="Only tickets past or close to a target")] = None,
        sort: str = "created_at",
        dir: Literal["asc", "desc"] = "desc",
        page: Annotated[int, Query(ge=1)] = 1,
        page_size: Annotated[int, Query(ge=1, le=200)] = 25,
    ):
        if sort not in SORT_COLUMNS:
            raise HTTPException(422, f"Cannot sort by {sort}")
        for value in status:
            if value not in STATUSES:
                raise HTTPException(422, f"Unknown status: {value}")
        for value in priority:
            if value not in PRIORITIES:
                raise HTTPException(422, f"Unknown priority: {value}")
        for value in assignee:
            if value != "unassigned" and not value.isdigit():
                raise HTTPException(422, f"Unknown assignee: {value}")
        conds = []
        term = q.strip()
        if term:
            like = contains_pattern(term.lower())
            conds.append(or_(
                func.lower(tickets.c.subject).like(like, escape="\\"),
                func.lower(contacts.c.name).like(like, escape="\\"),
                func.lower(organizations.c.name).like(like, escape="\\"),
                cast(tickets.c.id, String).like(contains_pattern(term.lstrip("#")), escape="\\"),
            ))
        if status:
            conds.append(tickets.c.status.in_(status))
        if priority:
            conds.append(tickets.c.priority.in_(priority))
        if organization_id:
            conds.append(organizations.c.id.in_(organization_id))
        if assignee:
            ids = [int(a) for a in assignee if a.isdigit()]
            parts = []
            if ids:
                parts.append(tickets.c.assignee_id.in_(ids))
            if "unassigned" in assignee:
                parts.append(tickets.c.assignee_id.is_(None))
            if parts:
                conds.append(or_(*parts))

        if sla:
            conds.append(sla_condition(sla, clock()))

        if sort == "priority":
            col = _rank(tickets.c.priority, PRIORITIES)
        elif sort == "status":
            col = _rank(tickets.c.status, STATUSES)
        elif sort == "rating":
            col = func.coalesce(ratings.c.score, 0)
        else:
            col = SORT_COLUMNS[sort]
            if sort in ("subject", "customer", "organization", "assignee"):
                col = func.lower(col)  # case-insensitive, like a person would sort
        order = desc(col) if dir == "desc" else asc(col)

        where = and_(*conds) if conds else None
        count_q = select(func.count()).select_from(
            tickets.join(contacts, contacts.c.id == tickets.c.contact_id)
            .join(organizations, organizations.c.id == contacts.c.organization_id)
            .outerjoin(ratings, current_rating_join())
        )
        query = base.order_by(order, tickets.c.id.desc())
        if where is not None:
            count_q = count_q.where(where)
            query = query.where(where)
        with db.connect() as conn:
            total = conn.execute(count_q).scalar_one()
            # A page past the end (a stale link, or tickets that were solved since) gets the last page.
            page = min(page, max(1, -(-total // page_size)))
            rows = conn.execute(query.limit(page_size).offset((page - 1) * page_size)).mappings().all()
        return {"items": [row_out(r) for r in rows], "total": total, "page": page, "page_size": page_size}

    @app.post("/api/tickets", status_code=201)
    def create_ticket(body: NewTicket, db: Db):
        now = utcnow()
        with db.begin() as conn:
            contact = conn.execute(select(contacts).where(contacts.c.id == body.contact_id)).mappings().first()
            if not contact:
                raise HTTPException(422, "Unknown customer")
            assignee_name = None
            if body.assignee_id is not None:
                agent = conn.execute(select(agents).where(agents.c.id == body.assignee_id)).mappings().first()
                if not agent:
                    raise HTTPException(422, "Unknown assignee")
                assignee_name = agent["name"]
            tid = conn.execute(insert(tickets).values(
                subject=body.subject, contact_id=body.contact_id, priority=body.priority, status="New",
                assignee_id=body.assignee_id, created_at=now)).inserted_primary_key[0]
            conn.execute(insert(messages).values(
                ticket_id=tid, kind="customer", author=contact["name"], body=body.message, created_at=now))
            if assignee_name:
                conn.execute(insert(ticket_events).values(
                    ticket_id=tid, field="assignee", old_value=None, new_value=assignee_name,
                    actor="Support team", created_at=now))
            row = conn.execute(base.where(tickets.c.id == tid)).mappings().one()
        return row_out(row)

    app.include_router(articles_router)
    @app.get("/api/dashboard")
    def dashboard(db: Db):
        with db.connect() as conn:
            return build_dashboard(conn, utcnow())

    def load_ticket(conn, ticket_id: int) -> dict:
        row = conn.execute(base.where(tickets.c.id == ticket_id)).mappings().first()
        if not row:
            raise HTTPException(404, "Ticket not found")
        return row_out(row)

    def timeline(conn, ticket_id: int) -> list[dict]:
        msgs = conn.execute(select(messages).where(messages.c.ticket_id == ticket_id)).mappings().all()
        evs = conn.execute(select(ticket_events).where(ticket_events.c.ticket_id == ticket_id)).mappings().all()
        items = [
            {"type": "message", "id": m["id"], "kind": m["kind"], "author": m["author"],
             "body": m["body"], "created_at": iso(m["created_at"]), "_at": m["created_at"]}
            for m in msgs
        ] + [
            {"type": "event", "id": e["id"], "field": e["field"], "old_value": e["old_value"],
             "new_value": e["new_value"], "actor": e["actor"], "created_at": iso(e["created_at"]),
             "_at": e["created_at"]}
            for e in evs
        ]
        # Oldest first; at the same moment the message comes before the change it led to.
        items.sort(key=lambda i: (i["_at"], 0 if i["type"] == "message" else 1, i["id"]))
        for i in items:
            del i["_at"]
        return items

    def detail(conn, ticket_id: int) -> dict:
        return {**load_ticket(conn, ticket_id), "timeline": timeline(conn, ticket_id)}

    @app.get("/api/tickets/{ticket_id}")
    def get_ticket(ticket_id: int, db: Db):
        with db.connect() as conn:
            return detail(conn, ticket_id)

    @app.post("/api/tickets/{ticket_id}/messages", status_code=201)
    def add_message(ticket_id: int, body: NewMessage, db: Db):
        now = precise_now()
        with db.begin() as conn:
            t = load_ticket(conn, ticket_id)
            if body.kind == "customer":
                author = t["customer"]["name"]
            else:  # replies and notes are written as the assignee
                author = t["assignee"]["name"] if t["assignee"] else "Support team"
            conn.execute(insert(messages).values(
                ticket_id=ticket_id, kind=body.kind, author=author, body=body.body, created_at=now))
            # Only the first reply to the customer counts as the first answer; a note never does.
            if body.kind == "reply":
                conn.execute(update(tickets).where(
                    and_(tickets.c.id == ticket_id, tickets.c.first_answered_at.is_(None))
                ).values(first_answered_at=now))
            return detail(conn, ticket_id)

    @app.patch("/api/tickets/{ticket_id}")
    def change_ticket(ticket_id: int, body: TicketChanges, db: Db):
        sent = body.model_fields_set
        # Compare-and-swap: the update only applies if the ticket still looks the way we read it.
        # If another request changed it first, read it again and work out the changes from there.
        # So two agents setting the same status cannot both log an event or overwrite solved_at.
        for _ in range(5):
            now = precise_now()
            with db.begin() as conn:
                t = load_ticket(conn, ticket_id)
                actor = t["assignee"]["name"] if t["assignee"] else "Support team"
                values: dict = {}
                events: list[tuple[str, str | None, str | None]] = []
                if body.status is not None and body.status != t["status"]:
                    values["status"] = body.status
                    events.append(("status", t["status"], body.status))
                    if body.status == "Solved":
                        values["solved_at"] = now
                    elif t["status"] == "Solved":
                        values["solved_at"] = None  # reopened
                if body.priority is not None and body.priority != t["priority"]:
                    values["priority"] = body.priority
                    events.append(("priority", t["priority"], body.priority))
                if "assignee_id" in sent and body.assignee_id != (t["assignee"] or {}).get("id"):
                    new_name = None
                    if body.assignee_id is not None:
                        agent = conn.execute(select(agents).where(agents.c.id == body.assignee_id)).mappings().first()
                        if not agent:
                            raise HTTPException(422, "Unknown assignee")
                        new_name = agent["name"]
                    values["assignee_id"] = body.assignee_id
                    events.append(("assignee", t["assignee"]["name"] if t["assignee"] else None, new_name))
                if not values:
                    return detail(conn, ticket_id)
                unchanged = and_(
                    tickets.c.id == ticket_id,
                    tickets.c.status == t["status"],
                    tickets.c.priority == t["priority"],
                    tickets.c.assignee_id.is_(None) if t["assignee"] is None
                    else tickets.c.assignee_id == t["assignee"]["id"],
                )
                if conn.execute(update(tickets).where(unchanged).values(**values)).rowcount == 1:
                    for field, old, new in events:
                        conn.execute(insert(ticket_events).values(
                            ticket_id=ticket_id, field=field, old_value=old, new_value=new,
                            actor=actor, created_at=now))
                    return detail(conn, ticket_id)
        raise HTTPException(409, "The ticket keeps changing. Try again.")

    def satisfaction_out(r) -> dict:
        return {
            "ticket_id": r["id"],
            "subject": r["subject"],
            "customer": r["customer"],
            "organization": r["organization"],
            "status": r["status"],
            "can_rate": r["status"] == "Solved" and r["rating_score"] is None,
            "rating": rating_out(r),
            "path": f"/satisfaction/{r['id']}",
        }

    def get_ticket_row(conn, ticket_id: int):
        row = conn.execute(base.where(tickets.c.id == ticket_id)).mappings().first()
        if not row:
            raise HTTPException(404, "Ticket not found")
        return row

    @app.get("/api/tickets/{ticket_id}/satisfaction")
    def get_satisfaction(ticket_id: int, db: Db):
        with db.connect() as conn:
            return satisfaction_out(get_ticket_row(conn, ticket_id))

    @app.post("/api/tickets/{ticket_id}/satisfaction", status_code=201)
    def rate_ticket(ticket_id: int, body: NewRating, db: Db):
        with db.begin() as conn:
            row = get_ticket_row(conn, ticket_id)
            if row["status"] != "Solved":
                raise HTTPException(409, "This ticket is not solved yet, so it can't be rated.")
            if row["rating_score"] is not None:
                raise HTTPException(409, "This ticket has already been rated.")
            try:
                # solved_at ties the rating to this solve cycle; the unique key on
                # (ticket, solved_at) lets only one of two simultaneous ratings through.
                conn.execute(insert(ratings).values(
                    ticket_id=ticket_id, solved_at=row["solved_at"], score=body.score,
                    comment=body.comment, created_at=utcnow()))
            except IntegrityError:
                raise HTTPException(409, "This ticket has already been rated.") from None
            return satisfaction_out(get_ticket_row(conn, ticket_id))

    return app


def app_factory() -> FastAPI:
    return create_app()
