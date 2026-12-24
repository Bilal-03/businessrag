from datetime import datetime, timedelta, timezone

import jwt
from config import get_settings
from fastapi.testclient import TestClient
from main import app
from src.integrations import supabase_rest
from src.routes import workflow

client = TestClient(app)
settings = get_settings()
BUSINESS_ID = "22222222-2222-4222-8222-222222222222"


def auth_headers(*, audience=None, expires_in_minutes=5):
    now = datetime.now(timezone.utc)
    token = jwt.encode(
        {
            "sub": "test-user-id",
            "aud": audience or settings.supabase_jwt_audience,
            "iss": settings.jwt_issuer,
            "iat": now,
            "exp": now + timedelta(minutes=expires_in_minutes),
        },
        settings.supabase_jwt_secret,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def test_workflow_tasks_require_authentication():
    response = client.get("/api/workflow/tasks")
    assert response.status_code == 401


def test_removed_compliance_endpoints_return_404():
    headers = auth_headers()
    assert client.get("/api/workflow/plan", params={"business_id": BUSINESS_ID}, headers=headers).status_code == 404
    assert client.get("/api/workflow/obligations", params={"business_id": BUSINESS_ID}, headers=headers).status_code == 404
    assert client.patch(f"/api/workflow/businesses/{BUSINESS_ID}/compliance-profile", json={}, headers=headers).status_code == 404
    assert client.get("/api/review/me", headers=headers).status_code == 404


def test_list_tasks_supports_all_businesses_and_selects_evidence_fields(monkeypatch):
    seen = {}

    async def fake_request(self, method, table, *, params=None, payload=None):
        seen["table"] = table
        seen["params"] = params
        return [{
            "id": "50000000-0000-4000-8000-000000000001",
            "business_id": BUSINESS_ID,
            "obligation_id": None,
            "title": "Confirm approval contact",
            "status": "todo",
            "due_date": "2026-09-01",
            "source_message_id": "70000000-0000-4000-8000-000000000001",
            "source_action_id": "request-inputs",
            "evidence_refs": [{"evidence_id": "document:1", "file_name": "brief.pdf", "page_number": 2, "snippet": "Confirm contact."}],
            "completed_at": None,
            "created_at": None,
            "updated_at": None,
        }]

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", fake_request)
    response = client.get("/api/workflow/tasks", headers=auth_headers())
    assert response.status_code == 200
    assert seen["table"] == "tasks"
    assert "business_id" not in seen["params"]
    for field in ("source_message_id", "source_action_id", "evidence_refs"):
        assert field in seen["params"]["select"]
    body = response.json()
    assert body[0]["source_action_id"] == "request-inputs"
    assert body[0]["evidence_refs"][0]["file_name"] == "brief.pdf"


def test_list_tasks_filters_by_business_when_provided(monkeypatch):
    calls = []

    async def fake_request(self, method, table, *, params=None, payload=None):
        calls.append((table, params))
        if table == "businesses":
            return [{"id": BUSINESS_ID, "owner_id": "test-user-id", "legal_name": "Test Co", "entity_type": "LLP"}]
        return []

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", fake_request)
    response = client.get("/api/workflow/tasks", params={"business_id": BUSINESS_ID}, headers=auth_headers())
    assert response.status_code == 200
    assert calls[0][0] == "businesses"
    assert calls[1][0] == "tasks"
    assert calls[1][1]["business_id"] == f"eq.{BUSINESS_ID}"


def test_list_tasks_rejects_unowned_business(monkeypatch):
    async def fake_request(self, method, table, *, params=None, payload=None):
        return []

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", fake_request)
    response = client.get("/api/workflow/tasks", params={"business_id": BUSINESS_ID}, headers=auth_headers())
    assert response.status_code == 404


def test_create_task_is_owner_scoped_and_returns_created_task(monkeypatch):
    captured = {}

    async def fake_request(self, method, table, *, params=None, payload=None):
        captured.update({"method": method, "table": table, "payload": payload})
        return [{
            "id": "task-1",
            "business_id": "biz-1",
            "obligation_id": None,
            "title": "Collect records",
            "status": "todo",
            "due_date": "2026-09-01",
            "completed_at": None,
            "created_at": None,
            "updated_at": None,
        }]

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", fake_request)
    response = client.post(
        "/api/workflow/tasks",
        headers=auth_headers(),
        json={"business_id": "biz-1", "title": "Collect records", "due_date": "2026-09-01"},
    )
    assert response.status_code == 201
    assert captured["payload"]["owner_id"] == "test-user-id"
    assert response.json()["status"] == "todo"


def test_update_task_allows_clearing_due_date(monkeypatch):
    captured = {}

    async def fake_request(self, method, table, *, params=None, payload=None):
        captured["payload"] = payload
        return [{
            "id": BUSINESS_ID,
            "business_id": BUSINESS_ID,
            "title": "Updated title",
            "status": "todo",
            "due_date": None,
        }]

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", fake_request)
    response = client.patch(
        f"/api/workflow/tasks/{BUSINESS_ID}",
        headers=auth_headers(),
        json={"title": "Updated title", "due_date": None},
    )
    assert response.status_code == 200
    assert "due_date" in captured["payload"]
    assert captured["payload"]["due_date"] is None
    assert response.json()["due_date"] is None


def test_list_reminders_supports_all_businesses(monkeypatch):
    seen = {}

    async def fake_request(self, method, table, *, params=None, payload=None):
        seen["table"] = table
        seen["params"] = params
        return []

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", fake_request)
    response = client.get("/api/workflow/reminders", headers=auth_headers())
    assert response.status_code == 200
    assert seen["table"] == "reminders"
    assert "business_id" not in seen["params"]


def test_workflow_summary_supports_all_businesses(monkeypatch):
    async def fake_request(self, method, table, *, params=None, payload=None):
        if table == "tasks":
            return [
                {"id": "t1", "business_id": BUSINESS_ID, "title": "A", "status": "done"},
                {"id": "t2", "business_id": BUSINESS_ID, "title": "B", "status": "todo"},
            ]
        if table == "reminders":
            return [
                {"id": "r1", "business_id": BUSINESS_ID, "title": "R", "remind_at": "2026-09-01T10:00:00Z", "timezone": "Asia/Kolkata", "status": "scheduled"},
                {"id": "r2", "business_id": BUSINESS_ID, "title": "R2", "remind_at": "2026-09-02T10:00:00Z", "timezone": "Asia/Kolkata", "status": "dismissed"},
            ]
        raise AssertionError(table)

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", fake_request)
    response = client.get("/api/workflow/summary", headers=auth_headers())
    assert response.status_code == 200
    assert response.json() == {"business_id": None, "tasks_count": 2, "tasks_done": 1, "reminders_count": 1}


def test_workflow_storage_failure_is_fail_closed(monkeypatch):
    async def unavailable(*args, **kwargs):
        raise supabase_rest.SupabaseRestError(404)

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", unavailable)
    response = client.get("/api/workflow/tasks", headers=auth_headers())
    assert response.status_code == 503
    assert "Action Plan data is not available yet" in response.json()["detail"]


def test_workflow_schema_read_failure_keeps_cors_header(monkeypatch):
    async def unavailable(*args, **kwargs):
        raise supabase_rest.SupabaseRestError(400)

    monkeypatch.setattr(supabase_rest.SupabaseRestClient, "request", unavailable)
    response = client.get(
        "/api/workflow/tasks",
        headers={**auth_headers(), "Origin": "https://businessrag.vercel.app"},
    )
    assert response.status_code == 503
    assert response.headers.get("access-control-allow-origin")


def test_unhandled_workflow_failure_keeps_cors_header(monkeypatch):
    async def explode(*args, **kwargs):
        raise RuntimeError("simulated backend failure")

    monkeypatch.setattr(workflow, "_list_task_rows", explode)
    no_raise_client = TestClient(app, raise_server_exceptions=False)
    response = no_raise_client.get(
        "/api/workflow/tasks",
        headers={**auth_headers(), "Origin": "https://businessrag.vercel.app"},
    )
    assert response.status_code == 500
    assert response.headers.get("access-control-allow-origin")
    assert response.json()["code"] == "internal_error"


def test_invalid_uuid_on_tasks_endpoints_returns_422():
    headers = auth_headers()
    assert client.get("/api/workflow/tasks", params={"business_id": "not-a-uuid"}, headers=headers).status_code == 422
    assert client.patch("/api/workflow/tasks/not-a-uuid", json={"title": "Updated"}, headers=headers).status_code == 422
    assert client.delete("/api/workflow/tasks/not-a-uuid", headers=headers).status_code == 422
