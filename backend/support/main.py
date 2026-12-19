"""FastAPI app: the JSON API that the frontend uses."""

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated, Callable, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import String, and_, asc, cast, desc, func, insert, or_, select
from sqlalchemy.engine import Engine

from .db import (
    PRIORITIES,
    STATUSES,
    agents,
    contacts,
    create_schema,
    make_engine,
    messages,
    organizations,
    ticket_events,
    tickets,
)
from .seed import seed_if_empty, utcnow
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
}


def _rank(column, order: list[str]):
    from sqlalchemy import case

    return case({v: i for i, v in enumerate(order)}, value=column, else_=len(order))


def iso(dt: datetime | None) -> str | None:
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z") if dt else None


def get_engine(request: Request) -> Engine:
    return request.app.state.engine


Db = Annotated[Engine, Depends(get_engine)]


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
        )
        .select_from(
            tickets.join(contacts, contacts.c.id == tickets.c.contact_id)
            .join(organizations, organizations.c.id == contacts.c.organization_id)
            .outerjoin(agents, agents.c.id == tickets.c.assignee_id)
        )
    )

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
        conds = []
        term = q.strip()
        if term:
            like = f"%{term.lower()}%"
            conds.append(or_(
                func.lower(tickets.c.subject).like(like),
                func.lower(contacts.c.name).like(like),
                func.lower(organizations.c.name).like(like),
                cast(tickets.c.id, String).like(f"%{term.lstrip('#')}%"),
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
        else:
            col = SORT_COLUMNS[sort]
            if sort in ("subject", "customer", "organization", "assignee"):
                col = func.lower(col)  # case-insensitive, like a person would sort
        order = desc(col) if dir == "desc" else asc(col)

        where = and_(*conds) if conds else None
        count_q = select(func.count()).select_from(
            tickets.join(contacts, contacts.c.id == tickets.c.contact_id)
            .join(organizations, organizations.c.id == contacts.c.organization_id)
        )
        query = base.order_by(order, tickets.c.id.desc()).limit(page_size).offset((page - 1) * page_size)
        if where is not None:
            count_q = count_q.where(where)
            query = query.where(where)
        with db.connect() as conn:
            total = conn.execute(count_q).scalar_one()
            rows = conn.execute(query).mappings().all()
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

    return app


def app_factory() -> FastAPI:
    return create_app()
