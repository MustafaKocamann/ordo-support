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
