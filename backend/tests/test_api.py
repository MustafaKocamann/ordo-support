def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_meta(client):
    m = client.get("/api/meta").json()
    assert len(m["agents"]) == 4 and len(m["organizations"]) == 24
    assert m["statuses"] == ["New", "Open", "Waiting on customer", "Solved"]
    assert any(c["name"] == "Priya Nair" and c["organization"] == "Northlight Dental" for c in m["contacts"])


def test_list_paginates(client):
    r = client.get("/api/tickets", params={"page_size": 10}).json()
    assert r["total"] == 150 and len(r["items"]) == 10
    ids = [t["created_at"] for t in r["items"]]
    assert ids == sorted(ids, reverse=True)
    page2 = client.get("/api/tickets", params={"page_size": 10, "page": 2}).json()
    assert {t["id"] for t in page2["items"]}.isdisjoint({t["id"] for t in r["items"]})


def test_filters(client):
    r = client.get("/api/tickets", params={"status": ["New", "Open"], "priority": "Urgent", "page_size": 200}).json()
    assert r["total"] > 0
    assert all(t["status"] in ("New", "Open") and t["priority"] == "Urgent" for t in r["items"])
    un = client.get("/api/tickets", params={"assignee": "unassigned", "page_size": 200}).json()
    assert un["total"] > 0 and all(t["assignee"] is None for t in un["items"])
    both = client.get("/api/tickets", params={"assignee": ["unassigned", "1"], "page_size": 200}).json()
    assert both["total"] > un["total"]
    org = client.get("/api/tickets", params={"organization_id": 4, "page_size": 200}).json()
    assert org["total"] > 0 and {t["organization"]["name"] for t in org["items"]} == {"Northlight Dental"}


def test_search_subject_customer_org_and_number(client):
    r = client.get("/api/tickets", params={"q": "wi-fi", "page_size": 200}).json()
    assert r["total"] > 0 and all("wi-fi" in t["subject"].lower() for t in r["items"])
    c = client.get("/api/tickets", params={"q": "priya nair", "page_size": 200}).json()
    assert c["total"] > 0 and all(t["customer"]["name"] == "Priya Nair" for t in c["items"])
    o = client.get("/api/tickets", params={"q": "kestrel", "page_size": 200}).json()
    assert o["total"] > 0 and all(t["organization"]["name"] == "Kestrel Freight" for t in o["items"])
    n = client.get("/api/tickets", params={"q": "#1001"}).json()
    assert [t["id"] for t in n["items"]] == [1001]


def test_sorting(client):
    def col(sort, dir_):
        r = client.get("/api/tickets", params={"sort": sort, "dir": dir_, "page_size": 200}).json()
        return r["items"]

    pr = [t["priority"] for t in col("priority", "desc")]
    order = ["Low", "Normal", "High", "Urgent"]
    assert [order.index(p) for p in pr] == sorted((order.index(p) for p in pr), reverse=True)
    subj = [t["subject"] for t in col("subject", "asc")]
    assert subj == sorted(subj)
    assert client.get("/api/tickets", params={"sort": "nope"}).status_code == 422


def test_create_ticket_is_kept(client):
    contact = client.get("/api/meta").json()["contacts"][0]
    r = client.post("/api/tickets", json={"subject": "  Router offline ", "contact_id": contact["id"],
                                          "priority": "High", "assignee_id": 2, "message": "It is down."})
    assert r.status_code == 201
    t = r.json()
    assert t["id"] == 1151 and t["status"] == "New" and t["subject"] == "Router offline"
    assert t["assignee"]["id"] == 2 and t["customer"]["name"] == contact["name"]
    found = client.get("/api/tickets", params={"q": "router offline"}).json()
    assert [x["id"] for x in found["items"]] == [1151]


def test_create_ticket_validation(client):
    bad = {"subject": "   ", "contact_id": 1, "message": "x"}
    assert client.post("/api/tickets", json=bad).status_code == 422
    assert client.post("/api/tickets", json={"subject": "a", "contact_id": 9999, "message": "x"}).status_code == 422
    assert client.post("/api/tickets", json={"subject": "a", "contact_id": 1, "message": "x",
                                             "priority": "Huge"}).status_code == 422
    assert client.post("/api/tickets", json={"subject": "a", "contact_id": 1, "message": "x",
                                             "assignee_id": 99}).status_code == 422


def _ticket(client, **filters):
    return client.get("/api/tickets", params={"page_size": 200, **filters}).json()["items"]


def test_ticket_detail_is_oldest_first_with_events(client):
    t = _ticket(client, status="Solved")[0]
    d = client.get(f"/api/tickets/{t['id']}").json()
    assert d["id"] == t["id"] and d["customer"]["name"] == t["customer"]["name"]
    times = [i["created_at"] for i in d["timeline"]]
    assert times == sorted(times)
    assert d["timeline"][0]["type"] == "message" and d["timeline"][0]["kind"] == "customer"
    assert any(i["type"] == "event" for i in d["timeline"])
    assert client.get("/api/tickets/999999").status_code == 404


def test_first_reply_sets_first_answered_but_note_does_not(client):
    new = client.post("/api/tickets", json={
        "subject": "Printer down", "contact_id": 1, "priority": "Normal", "assignee_id": 2, "message": "It is broken"}).json()
    tid = new["id"]
    assert new["first_answered_at"] is None
    d = client.post(f"/api/tickets/{tid}/messages", json={"kind": "note", "body": "Looks like toner"}).json()
    assert d["first_answered_at"] is None
    last = d["timeline"][-1]
    assert last["kind"] == "note" and last["author"] == new["assignee"]["name"]
    d = client.post(f"/api/tickets/{tid}/messages", json={"kind": "customer", "body": "Any news?"}).json()
    assert d["first_answered_at"] is None and d["timeline"][-1]["author"] == new["customer"]["name"]
    d = client.post(f"/api/tickets/{tid}/messages", json={"kind": "reply", "body": "On it"}).json()
    first = d["first_answered_at"]
    assert first is not None
    d = client.post(f"/api/tickets/{tid}/messages", json={"kind": "reply", "body": "Fixed"}).json()
    assert d["first_answered_at"] == first
    assert [i["kind"] for i in d["timeline"] if i["type"] == "message"] == ["customer", "note", "customer", "reply", "reply"]


def test_message_validation(client):
    tid = _ticket(client)[0]["id"]
    assert client.post(f"/api/tickets/{tid}/messages", json={"kind": "reply", "body": "   "}).status_code == 422
    assert client.post(f"/api/tickets/{tid}/messages", json={"kind": "shout", "body": "x"}).status_code == 422
    assert client.post("/api/tickets/999999/messages", json={"kind": "reply", "body": "x"}).status_code == 404


def test_changes_record_events_and_solved_time(client):
    tid = client.post("/api/tickets", json={
        "subject": "Slow site", "contact_id": 2, "priority": "Low", "message": "Slow"}).json()["id"]
    d = client.patch(f"/api/tickets/{tid}", json={"status": "Open", "priority": "High", "assignee_id": 3}).json()
    assert (d["status"], d["priority"], d["assignee"]["id"]) == ("Open", "High", 3)
    evs = [i for i in d["timeline"] if i["type"] == "event"]
    assert {(e["field"], e["old_value"], e["new_value"]) for e in evs} == {
        ("status", "New", "Open"), ("priority", "Low", "High"), ("assignee", None, d["assignee"]["name"])}
    # No change, no event.
    d2 = client.patch(f"/api/tickets/{tid}", json={"status": "Open"}).json()
    assert len(d2["timeline"]) == len(d["timeline"])
    d = client.patch(f"/api/tickets/{tid}", json={"status": "Solved"}).json()
    assert d["solved_at"] is not None
    d = client.patch(f"/api/tickets/{tid}", json={"status": "Open"}).json()
    assert d["solved_at"] is None
    d = client.patch(f"/api/tickets/{tid}", json={"assignee_id": None}).json()
    assert d["assignee"] is None
    assert [e for e in d["timeline"] if e["type"] == "event"][-1]["new_value"] is None
    assert client.patch(f"/api/tickets/{tid}", json={"assignee_id": 999}).status_code == 422
    assert client.patch(f"/api/tickets/{tid}", json={"status": "Bogus"}).status_code == 422
    assert client.patch("/api/tickets/999999", json={"status": "Open"}).status_code == 404
    # Changes persist.
    assert client.get(f"/api/tickets/{tid}").json()["assignee"] is None

def _ticket_with(client, solved: bool, rated: bool):
    items = client.get("/api/tickets", params={"page_size": 200}).json()["items"]
    for t in items:
        if (t["status"] == "Solved") == solved and (t["rating"] is not None) == rated:
            return t
    raise AssertionError("no matching sample ticket")


def test_list_shows_rating_and_sorts_by_it(client):
    items = client.get("/api/tickets", params={"sort": "rating", "dir": "desc", "page_size": 200}).json()["items"]
    scores = [t["rating"]["score"] if t["rating"] else 0 for t in items]
    assert scores == sorted(scores, reverse=True) and scores[0] >= 4
    rated = _ticket_with(client, solved=True, rated=True)
    assert 1 <= rated["rating"]["score"] <= 5


def test_satisfaction_page_data(client):
    t = _ticket_with(client, solved=True, rated=False) if any(
        x["status"] == "Solved" and not x["rating"]
        for x in client.get("/api/tickets", params={"page_size": 200}).json()["items"]
    ) else None
    open_t = _ticket_with(client, solved=False, rated=False)
    s = client.get(f"/api/tickets/{open_t['id']}/satisfaction").json()
    assert s["can_rate"] is False and s["rating"] is None and s["path"] == f"/satisfaction/{open_t['id']}"
    if t:
        assert client.get(f"/api/tickets/{t['id']}/satisfaction").json()["can_rate"] is True
    assert client.get("/api/tickets/999999/satisfaction").status_code == 404


def test_rate_a_solved_ticket_once(client, engine):
    from sqlalchemy import delete

    from support.db import ratings

    t = _ticket_with(client, solved=True, rated=True)
    with engine.begin() as conn:
        conn.execute(delete(ratings).where(ratings.c.ticket_id == t["id"]))
    url = f"/api/tickets/{t['id']}/satisfaction"
    assert client.get(url).json()["can_rate"] is True
    r = client.post(url, json={"score": 4, "comment": "  Quick and clear.  "})
    assert r.status_code == 201 and r.json()["rating"]["score"] == 4 and r.json()["can_rate"] is False
    shown = next(x for x in client.get("/api/tickets", params={"q": f"#{t['id']}"}).json()["items"] if x["id"] == t["id"])
    assert shown["rating"]["comment"] == "Quick and clear."
    assert client.post(url, json={"score": 5}).status_code == 409


def test_rating_validation_and_unsolved(client):
    open_t = _ticket_with(client, solved=False, rated=False)
    assert client.post(f"/api/tickets/{open_t['id']}/satisfaction", json={"score": 5}).status_code == 409
    solved = _ticket_with(client, solved=True, rated=True)
    for bad in (0, 6):
        assert client.post(f"/api/tickets/{solved['id']}/satisfaction", json={"score": bad}).status_code == 422
