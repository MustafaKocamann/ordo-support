"""Knowledge base API: articles, and the links between articles and tickets."""

from datetime import datetime, timezone
from typing import Annotated

from .search import contains_pattern
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, insert, or_, select, update
from sqlalchemy.engine import Engine

from .db import articles, contacts, organizations, ticket_articles, tickets
from .seed import utcnow


def _iso(dt: datetime | None) -> str | None:
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z") if dt else None


def get_engine(request: Request) -> Engine:
    return request.app.state.engine


Db = Annotated[Engine, Depends(get_engine)]
router = APIRouter(prefix="/api")


class ArticleIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    category: str = Field(min_length=1, max_length=60)
    body: str = Field(min_length=1, max_length=50000)

    @field_validator("title", "category", "body")
    @classmethod
    def not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v


def _snippet(body: str, n: int = 160) -> str:
    text = " ".join(body.split())
    return text if len(text) <= n else text[: n - 1].rstrip() + "…"


def _summary(r) -> dict:
    return {
        "id": r["id"],
        "title": r["title"],
        "category": r["category"],
        "snippet": _snippet(r["body"]),
        "updated_at": _iso(r["updated_at"]),
        "ticket_count": r["ticket_count"],
    }


def _with_counts():
    n = (
        select(ticket_articles.c.article_id, func.count().label("n"))
        .group_by(ticket_articles.c.article_id)
        .subquery()
    )
    return select(articles, func.coalesce(n.c.n, 0).label("ticket_count")).select_from(
        articles.outerjoin(n, n.c.article_id == articles.c.id)
    )


def _get_article(conn, article_id: int):
    row = conn.execute(_with_counts().where(articles.c.id == article_id)).mappings().first()
    if not row:
        raise HTTPException(404, "Article not found")
    return row


def _linked_tickets(conn, article_id: int) -> list[dict]:
    rows = conn.execute(
        select(
            tickets.c.id, tickets.c.subject, tickets.c.status, tickets.c.priority,
            contacts.c.name.label("customer"), organizations.c.name.label("organization"),
        )
        .select_from(
            ticket_articles.join(tickets, tickets.c.id == ticket_articles.c.ticket_id)
            .join(contacts, contacts.c.id == tickets.c.contact_id)
            .join(organizations, organizations.c.id == contacts.c.organization_id)
        )
        .where(ticket_articles.c.article_id == article_id)
        .order_by(tickets.c.id.desc())
    ).mappings().all()
    return [dict(r) for r in rows]


@router.get("/articles")
def list_articles(
    db: Db,
    q: str = "",
    category: str = "",
    exclude_ticket_id: Annotated[int | None, Query(description="Leave out articles already linked to this ticket")] = None,
):
    query = _with_counts().order_by(func.lower(articles.c.title))
    term = q.strip().lower()
    if term:
        like = contains_pattern(term)
        query = query.where(or_(
            func.lower(articles.c.title).like(like, escape="\\"),
            func.lower(articles.c.category).like(like, escape="\\"),
            func.lower(articles.c.body).like(like, escape="\\"),
        ))
    if category:
        query = query.where(articles.c.category == category)
    if exclude_ticket_id is not None:
        linked = select(ticket_articles.c.article_id).where(ticket_articles.c.ticket_id == exclude_ticket_id)
        query = query.where(articles.c.id.not_in(linked))
    with db.connect() as conn:
        rows = conn.execute(query).mappings().all()
        cats = conn.execute(select(articles.c.category).distinct().order_by(articles.c.category)).scalars().all()
    items = [_summary(r) for r in rows]
    if term:  # title matches first, then the rest
        items.sort(key=lambda a: term not in a["title"].lower())
    return {"items": items, "total": len(items), "categories": cats}


@router.get("/articles/{article_id}")
def get_article(article_id: int, db: Db):
    with db.connect() as conn:
        r = _get_article(conn, article_id)
        linked = _linked_tickets(conn, article_id)
    return {**_summary(r), "body": r["body"], "created_at": _iso(r["created_at"]), "tickets": linked}


@router.post("/articles", status_code=201)
def create_article(body: ArticleIn, db: Db):
    now = utcnow()
    with db.begin() as conn:
        aid = conn.execute(insert(articles).values(
            title=body.title, category=body.category, body=body.body, created_at=now, updated_at=now,
        )).inserted_primary_key[0]
    return get_article(aid, db)


@router.put("/articles/{article_id}")
def edit_article(article_id: int, body: ArticleIn, db: Db):
    with db.begin() as conn:
        _get_article(conn, article_id)
        conn.execute(update(articles).where(articles.c.id == article_id).values(
            title=body.title, category=body.category, body=body.body, updated_at=utcnow()))
    return get_article(article_id, db)


def _check_ticket(conn, ticket_id: int):
    if conn.execute(select(tickets.c.id).where(tickets.c.id == ticket_id)).first() is None:
        raise HTTPException(404, "Ticket not found")


@router.get("/tickets/{ticket_id}/articles")
def ticket_articles_list(ticket_id: int, db: Db):
    with db.connect() as conn:
        _check_ticket(conn, ticket_id)
        rows = conn.execute(
            _with_counts()
            .where(articles.c.id.in_(select(ticket_articles.c.article_id).where(ticket_articles.c.ticket_id == ticket_id)))
            .order_by(func.lower(articles.c.title))
        ).mappings().all()
    return {"items": [_summary(r) for r in rows]}


@router.put("/tickets/{ticket_id}/articles/{article_id}")
def link_article(ticket_id: int, article_id: int, db: Db):
    """Link an article to a ticket. Linking twice does nothing."""
    with db.begin() as conn:
        _check_ticket(conn, ticket_id)
        _get_article(conn, article_id)
        exists = conn.execute(select(ticket_articles).where(
            ticket_articles.c.ticket_id == ticket_id, ticket_articles.c.article_id == article_id)).first()
        if not exists:
            conn.execute(insert(ticket_articles).values(ticket_id=ticket_id, article_id=article_id))
    return ticket_articles_list(ticket_id, db)


@router.delete("/tickets/{ticket_id}/articles/{article_id}")
def unlink_article(ticket_id: int, article_id: int, db: Db):
    with db.begin() as conn:
        _check_ticket(conn, ticket_id)
        conn.execute(delete(ticket_articles).where(
            ticket_articles.c.ticket_id == ticket_id, ticket_articles.c.article_id == article_id))
    return ticket_articles_list(ticket_id, db)
