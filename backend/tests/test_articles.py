def test_list_search_and_categories(client):
    r = client.get("/api/articles").json()
    assert r["total"] >= 10 and r["categories"]
    titles = [a["title"].lower() for a in r["items"]]
    assert titles == sorted(titles)
    word = r["items"][0]["title"].split()[0].lower()
    hit = client.get("/api/articles", params={"q": word}).json()
    assert hit["total"] > 0
    assert hit["items"][0]["title"].lower().count(word) >= 1
    cat = r["categories"][0]
    only = client.get("/api/articles", params={"category": cat}).json()
    assert only["total"] > 0 and {a["category"] for a in only["items"]} == {cat}
    assert client.get("/api/articles", params={"q": "zzzznothing"}).json()["total"] == 0


def test_create_edit_and_validate(client):
    new = client.post("/api/articles", json={"title": " Reset a router ", "category": "Network", "body": "Hold the button."})
    assert new.status_code == 201
    a = new.json()
    assert a["title"] == "Reset a router" and a["tickets"] == [] and a["ticket_count"] == 0
    edited = client.put(f"/api/articles/{a['id']}", json={"title": "Reset a router", "category": "Network", "body": "Hold it for ten seconds."}).json()
    assert edited["body"] == "Hold it for ten seconds."
    assert client.get(f"/api/articles/{a['id']}").json()["body"] == "Hold it for ten seconds."
    assert client.post("/api/articles", json={"title": "  ", "category": "x", "body": "y"}).status_code == 422
    assert client.get("/api/articles/99999").status_code == 404
    assert client.put("/api/articles/99999", json={"title": "a", "category": "b", "body": "c"}).status_code == 404


def test_seeded_links_show_on_article(client):
    linked = [a for a in client.get("/api/articles").json()["items"] if a["ticket_count"]]
    assert linked
    d = client.get(f"/api/articles/{linked[0]['id']}").json()
    assert len(d["tickets"]) == linked[0]["ticket_count"]
    ids = [x["id"] for x in client.get(f"/api/tickets/{d['tickets'][0]['id']}/articles").json()["items"]]
    assert d["id"] in ids


def test_link_and_unlink(client):
    a = client.post("/api/articles", json={"title": "Fresh", "category": "Misc", "body": "Text"}).json()
    assert client.put(f"/api/tickets/1001/articles/{a['id']}").status_code == 200
    again = client.put(f"/api/tickets/1001/articles/{a['id']}").json()
    assert [x["id"] for x in again["items"]].count(a["id"]) == 1
    assert [t["id"] for t in client.get(f"/api/articles/{a['id']}").json()["tickets"]] == [1001]
    pick = client.get("/api/articles", params={"exclude_ticket_id": 1001}).json()["items"]
    assert a["id"] not in [x["id"] for x in pick]
    left = client.delete(f"/api/tickets/1001/articles/{a['id']}").json()
    assert a["id"] not in [x["id"] for x in left["items"]]
    assert client.get(f"/api/articles/{a['id']}").json()["tickets"] == []


def test_link_unknown(client):
    assert client.put("/api/tickets/999999/articles/1").status_code == 404
    assert client.put("/api/tickets/1001/articles/99999").status_code == 404
    assert client.get("/api/tickets/999999/articles").status_code == 404
