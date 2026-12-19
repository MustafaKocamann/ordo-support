import pytest
from fastapi.testclient import TestClient

from support.db import create_schema, make_engine
from support.main import create_app
from support.seed import seed


@pytest.fixture()
def engine(tmp_path):
    eng = make_engine(tmp_path / "test.db")
    create_schema(eng)
    seed(eng)
    return eng


@pytest.fixture()
def client(engine):
    with TestClient(create_app(engine)) as c:
        yield c
