"""Runs against a real Postgres. Set DATABASE_URL to one whose name contains "test"."""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

assert "test" in main.DATABASE_URL.rsplit("/", 1)[-1], "these tests delete accounts, so the database name must contain 'test'"

# The list of taken seats is shared for a second. Tests look straight after changing it.
main.FRESH = 0


@pytest.fixture(scope="session")
def client():
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def api(client):
    with main.pool.connection() as db:
        db.execute("TRUNCATE users, sessions, failed_logins, lines CASCADE")
    client.cookies.clear()
    return client
