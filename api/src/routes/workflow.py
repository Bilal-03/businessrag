from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from src.auth.dependencies import get_current_user
from src.contracts.workflow import (
    ReminderCreate,
    ReminderDeliveryRead,
    ReminderDeliveryRequest,
    ReminderRead,
    ReminderUpdate,
    TaskCompletionEventRead,
    TaskCreate,
    TaskEvidenceCreate,
    TaskEvidenceRead,
    TaskRead,
    TaskUpdate,
    WorkflowSummary,
)
from src.integrations.supabase_rest import SupabaseRestClient, SupabaseRestError
from src.utils.logger import get_logger

logger = get_logger(__name__)
router = APIRouter(prefix="/api/workflow", tags=["workflow"])


def _uuid_identifier(value: str) -> str:
    try:
        return str(UUID(value))
    except (ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(status_code=422, detail="A valid business UUID is required.") from exc


def _client(request: Request) -> SupabaseRestClient:
    token = getattr(request.state, "access_token", None)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication is required.")
    return SupabaseRestClient(token)


def _storage_error(exc: SupabaseRestError, operation: str) -> HTTPException:
    logger.warning(
        "workflow_storage_failed",
        extra={"event": "workflow_storage_failed", "operation": operation, "status_code": exc.status_code},
    )
    if operation in {"list_tasks", "list_reminders", "summary"}:
        return HTTPException(
            status_code=503,
            detail="Action Plan data is not available yet. Apply the workflow schema before using this view.",
        )
    if exc.status_code in {400, 409, 422}:
        return HTTPException(status_code=400, detail="The action change is invalid. Check the business and task details.")
    return HTTPException(
        status_code=503,
        detail="Action Plan data is not available yet. Apply the workflow schema before using this view.",
    )


async def _load_business(client: SupabaseRestClient, business_id: str) -> dict[str, Any]:
    rows = await client.request(
        "GET",
        "businesses",
        params={
            "select": "id,owner_id,legal_name,entity_type,industry,industry_code,state_code,status,metadata",
            "id": f"eq.{business_id}",
            "limit": 1,
        },
    )
    if not rows:
        # RLS intentionally makes a different user's business indistinguishable
        # from a missing record.
        raise HTTPException(status_code=404, detail="Business not found.")
    return rows[0]


async def _list_task_rows(client: SupabaseRestClient, business_id: str | None = None) -> list[TaskRead]:
    params: dict[str, Any] = {
        "select": (
            "id,business_id,obligation_id,title,status,due_date,"
            "source_message_id,source_action_id,evidence_refs,"
            "completed_at,created_at,updated_at,recurrence_rule,"
            "series_id,occurrence_number"
        ),
        "order": "created_at.desc",
    }
    if business_id:
        params["business_id"] = f"eq.{business_id}"
    rows = await client.request("GET", "tasks", params=params)
    return [TaskRead.model_validate(row) for row in rows]


async def _list_reminder_rows(client: SupabaseRestClient, business_id: str | None = None) -> list[ReminderRead]:
    params: dict[str, Any] = {
        "select": "id,business_id,task_id,title,remind_at,timezone,status,alert_offsets_days,recurrence_rule,snoozed_until,created_at,updated_at",
        "order": "remind_at.asc",
    }
    if business_id:
        params["business_id"] = f"eq.{business_id}"
    rows = await client.request("GET", "reminders", params=params)
    return [ReminderRead.model_validate(row) for row in rows]


@router.get("/tasks", response_model=list[TaskRead])
async def list_tasks(
    request: Request,
    business_id: str | None = Query(default=None, min_length=1, max_length=120),
    _user_id: str = Depends(get_current_user),
):
    scoped_business_id = _uuid_identifier(business_id) if business_id else None
    try:
        client = _client(request)
        if scoped_business_id:
            await _load_business(client, scoped_business_id)
        return await _list_task_rows(client, scoped_business_id)
    except SupabaseRestError as exc:
        raise _storage_error(exc, "list_tasks") from exc


@router.post("/tasks", response_model=TaskRead, status_code=status.HTTP_201_CREATED)
async def create_task(
    request: Request,
    body: TaskCreate,
    user_id: str = Depends(get_current_user),
):
    payload: dict[str, Any] = body.model_dump(mode="json", exclude_none=True)
    payload["owner_id"] = user_id
    if body.status == "done":
        payload["completed_at"] = datetime.now(timezone.utc).isoformat()
    try:
        client = _client(request)
        if bool(body.source_message_id) != bool(body.source_action_id):
            raise HTTPException(status_code=422, detail="An action requires its originating answer and suggestion.")
        if body.source_message_id:
            await _load_business(client, _uuid_identifier(body.business_id))
            message_id = _uuid_identifier(body.source_message_id)
            existing_params = {
                "source_message_id": f"eq.{message_id}",
                "source_action_id": f"eq.{body.source_action_id}",
                "owner_id": f"eq.{user_id}",
            }
            existing = await client.request("GET", "tasks", params=existing_params)
            if existing:
                return TaskRead.model_validate({**existing[0], "already_exists": True})
            messages = await client.request(
                "GET",
                "messages",
                params={"id": f"eq.{message_id}", "role": "eq.assistant", "select": "id,conversation_id,trust_metadata"},
            )
            if not messages:
                raise HTTPException(status_code=404, detail="The originating answer is unavailable. Save the conversation and retry.")
            metadata = messages[0].get("trust_metadata") or {}
            action = next((item for item in metadata.get("suggested_actions", []) if item.get("id") == body.source_action_id), None)
            if not action:
                raise HTTPException(status_code=422, detail="The suggestion does not belong to this answer.")
            citations = metadata.get("citations", [])
            refs = [
                item for item in citations
                if item.get("evidence_id") in action.get("citation_refs", []) and item.get("source_kind") == "user_document"
            ]
            if not refs or len(refs) != len(set(action.get("citation_refs", []))):
                raise HTTPException(status_code=422, detail="This suggestion has no complete document evidence.")
            document_ids = sorted({str(item["document_id"]) for item in refs})
            documents = await client.request(
                "GET",
                "documents",
                params={"id": f"in.({','.join(document_ids)})", "select": "id,business_id,status", "status": "eq.indexed"},
            )
            valid_ids = {
                row["id"] for row in documents
                if row.get("status") == "indexed" and row.get("business_id") in (None, body.business_id)
            }
            if valid_ids != set(document_ids):
                raise HTTPException(status_code=409, detail="Supporting documents are unavailable in this business. Refresh and review the evidence.")
            if body.obligation_id:
                raise HTTPException(status_code=422, detail="Document suggestions are planning tasks, not reviewed obligations.")
            payload["evidence_refs"] = refs
        try:
            rows = await client.request("POST", "tasks", payload=payload)
        except SupabaseRestError as conflict:
            if conflict.status_code != 409 or not body.source_message_id:
                raise
            rows = await client.request("GET", "tasks", params=existing_params)
            if not rows:
                raise
            rows[0]["already_exists"] = True
    except SupabaseRestError as exc:
        raise _storage_error(exc, "create_task") from exc
    if not rows:
        raise HTTPException(status_code=502, detail="The workflow store did not return the created task.")
    return TaskRead.model_validate(rows[0])


@router.patch("/tasks/{task_id}", response_model=TaskRead)
async def update_task(
    request: Request,
    task_id: str,
    body: TaskUpdate,
    _user_id: str = Depends(get_current_user),
):
    task_id = _uuid_identifier(task_id)
    payload = body.model_dump(mode="json", exclude_unset=True)
    if body.status == "done":
        payload["completed_at"] = datetime.now(timezone.utc).isoformat()
    elif body.status:
        payload["completed_at"] = None
    if not payload:
        raise HTTPException(status_code=422, detail="Provide at least one task field to update.")
    try:
        rows = await _client(request).request(
            "PATCH",
            "tasks",
            params={"id": f"eq.{task_id}"},
            payload=payload,
        )
    except SupabaseRestError as exc:
        raise _storage_error(exc, "update_task") from exc
    if not rows:
        raise HTTPException(status_code=404, detail="Task not found.")
    return TaskRead.model_validate(rows[0])


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    request: Request,
    task_id: str,
    _user_id: str = Depends(get_current_user),
):
    task_id = _uuid_identifier(task_id)
    try:
        await _client(request).request("DELETE", "tasks", params={"id": f"eq.{task_id}"})
    except SupabaseRestError as exc:
        raise _storage_error(exc, "delete_task") from exc
    return None


@router.get("/reminders", response_model=list[ReminderRead])
async def list_reminders(
    request: Request,
    business_id: str | None = Query(default=None, min_length=1, max_length=120),
    _user_id: str = Depends(get_current_user),
):
    scoped_business_id = _uuid_identifier(business_id) if business_id else None
    try:
        client = _client(request)
        if scoped_business_id:
            await _load_business(client, scoped_business_id)
        return await _list_reminder_rows(client, scoped_business_id)
    except SupabaseRestError as exc:
        raise _storage_error(exc, "list_reminders") from exc


@router.post("/reminders", response_model=ReminderRead, status_code=status.HTTP_201_CREATED)
async def create_reminder(
    request: Request,
    body: ReminderCreate,
    user_id: str = Depends(get_current_user),
):
    business_id = _uuid_identifier(body.business_id)
    offsets = sorted(set(body.alert_offsets_days), reverse=True)
    if any(offset < 0 or offset > 365 for offset in offsets):
        raise HTTPException(status_code=422, detail="Reminder offsets must be between 0 and 365 days.")
    try:
        client = _client(request)
        await _load_business(client, business_id)
        payload = body.model_dump(mode="json", exclude_none=True)
        payload.update({"owner_id": user_id, "business_id": business_id, "alert_offsets_days": offsets})
        rows = await client.request("POST", "reminders", payload=payload)
        if rows:
            await client.request(
                "POST",
                "reminder_events",
                payload={
                    "reminder_id": rows[0]["id"],
                    "owner_id": user_id,
                    "event_type": "created",
                    "metadata": {"timezone": body.timezone, "alert_offsets_days": offsets},
                },
            )
    except SupabaseRestError as exc:
        raise _storage_error(exc, "create_reminder") from exc
    return ReminderRead.model_validate(rows[0])


@router.patch("/reminders/{reminder_id}", response_model=ReminderRead)
async def update_reminder(
    request: Request,
    reminder_id: str,
    body: ReminderUpdate,
    user_id: str = Depends(get_current_user),
):
    reminder_id = _uuid_identifier(reminder_id)
    payload = body.model_dump(mode="json", exclude_unset=True)
    if not payload:
        raise HTTPException(status_code=422, detail="Provide at least one reminder field to update.")
    if body.status == "snoozed" and not body.snoozed_until:
        raise HTTPException(status_code=422, detail="A snoozed reminder requires snoozed_until.")
    try:
        client = _client(request)
        rows = await client.request("PATCH", "reminders", params={"id": f"eq.{reminder_id}"}, payload=payload)
        if not rows:
            raise HTTPException(status_code=404, detail="Reminder not found.")
        event = "snoozed" if body.status == "snoozed" else "dismissed" if body.status == "dismissed" else "rescheduled"
        await client.request(
            "POST",
            "reminder_events",
            payload={
                "reminder_id": reminder_id,
                "owner_id": user_id,
                "event_type": event,
                "metadata": {"status": body.status} if body.status else {},
            },
        )
    except SupabaseRestError as exc:
        raise _storage_error(exc, "update_reminder") from exc
    return ReminderRead.model_validate(rows[0])


@router.delete("/reminders/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reminder(request: Request, reminder_id: str, _user_id: str = Depends(get_current_user)):
    reminder_id = _uuid_identifier(reminder_id)
    try:
        await _client(request).request("DELETE", "reminders", params={"id": f"eq.{reminder_id}"})
    except SupabaseRestError as exc:
        raise _storage_error(exc, "delete_reminder") from exc
    return None


@router.get("/reminders/due", response_model=list[ReminderDeliveryRead])
async def due_reminders(request: Request, _user_id: str = Depends(get_current_user)):
    """Return due owner-scoped reminders without changing delivery state."""
    now = datetime.now(timezone.utc)
    try:
        client = _client(request)
        rows = await client.request(
            "GET",
            "reminders",
            params={
                "select": "id,title,business_id,task_id,remind_at,timezone,status,alert_offsets_days,snoozed_until",
                "status": "in.(scheduled,snoozed)",
                "remind_at": f"lte.{(now + timedelta(days=365)).isoformat()}",
                "order": "remind_at.asc",
                "limit": 100,
            },
        )
        reminder_ids = [row["id"] for row in rows]
        events = await client.request(
            "GET",
            "reminder_events",
            params={
                "select": "reminder_id,metadata",
                "event_type": "eq.delivered",
                "reminder_id": f"in.({','.join(reminder_ids)})" if reminder_ids else "eq.00000000-0000-0000-0000-000000000000",
                "limit": 1000,
            },
        )
    except SupabaseRestError as exc:
        raise _storage_error(exc, "due_reminders") from exc
    delivered_offsets: dict[str, set[int]] = {}
    for event in events:
        offset = (event.get("metadata") or {}).get("alert_offset_days")
        if isinstance(offset, int):
            delivered_offsets.setdefault(event["reminder_id"], set()).add(offset)
    due: list[ReminderDeliveryRead] = []
    for row in rows:
        if row["status"] == "snoozed":
            scheduled_for = datetime.fromisoformat((row.get("snoozed_until") or "").replace("Z", "+00:00")) if row.get("snoozed_until") else None
            if scheduled_for and scheduled_for <= now:
                due.append(ReminderDeliveryRead(
                    id=row["id"], title=row["title"], business_id=row["business_id"], task_id=row.get("task_id"),
                    scheduled_for=scheduled_for, timezone=row["timezone"], alert_offset_days=0,
                ))
            continue
        target = datetime.fromisoformat(row["remind_at"].replace("Z", "+00:00"))
        offsets = sorted({int(value) for value in row.get("alert_offsets_days") or []}, reverse=True)
        already_delivered = delivered_offsets.get(row["id"], set())
        candidates = [offset for offset in offsets if target - timedelta(days=offset) <= now and offset not in already_delivered]
        if not candidates:
            continue
        offset = min(candidates)
        due.append(ReminderDeliveryRead(
            id=row["id"], title=row["title"], business_id=row["business_id"], task_id=row.get("task_id"),
            scheduled_for=target - timedelta(days=offset), timezone=row["timezone"], alert_offset_days=offset,
        ))
    return due


@router.post("/reminders/{reminder_id}/delivered", response_model=ReminderRead)
async def mark_reminder_delivered(
    request: Request,
    reminder_id: str,
    body: ReminderDeliveryRequest,
    user_id: str = Depends(get_current_user),
):
    reminder_id = _uuid_identifier(reminder_id)
    delivered_at = body.delivered_at or datetime.now(timezone.utc)
    try:
        client = _client(request)
        reminder_rows = await client.request(
            "GET",
            "reminders",
            params={"select": "id,status,remind_at,alert_offsets_days", "id": f"eq.{reminder_id}", "limit": 1},
        )
        if not reminder_rows:
            raise HTTPException(status_code=404, detail="Reminder not found.")
        reminder = reminder_rows[0]
        allowed_offsets = {int(value) for value in reminder.get("alert_offsets_days") or []}
        if reminder["status"] != "snoozed" and body.alert_offset_days not in allowed_offsets:
            raise HTTPException(status_code=422, detail="The alert offset is not configured for this reminder.")
        final_alert = reminder["status"] == "snoozed" or body.alert_offset_days == min(allowed_offsets, default=0)
        rows = await client.request(
            "PATCH",
            "reminders",
            params={"id": f"eq.{reminder_id}"},
            payload={"status": "delivered" if final_alert else "scheduled", "snoozed_until": None},
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Reminder not found.")
        await client.request(
            "POST",
            "reminder_events",
            payload={
                "reminder_id": reminder_id,
                "owner_id": user_id,
                "event_type": "delivered",
                "event_at": delivered_at.isoformat(),
                "metadata": {"alert_offset_days": body.alert_offset_days},
            },
        )
    except SupabaseRestError as exc:
        raise _storage_error(exc, "deliver_reminder") from exc
    return ReminderRead.model_validate(rows[0])


@router.get("/tasks/{task_id}/evidence", response_model=list[TaskEvidenceRead])
async def list_task_evidence(request: Request, task_id: str, _user_id: str = Depends(get_current_user)):
    task_id = _uuid_identifier(task_id)
    try:
        rows = await _client(request).request(
            "GET",
            "task_evidence",
            params={
                "select": "id,business_id,task_id,evidence_type,title,document_id,reference_url,note,created_at",
                "task_id": f"eq.{task_id}",
                "order": "created_at.desc",
            },
        )
    except SupabaseRestError as exc:
        raise _storage_error(exc, "list_task_evidence") from exc
    return [TaskEvidenceRead.model_validate(row) for row in rows]


@router.post("/tasks/{task_id}/evidence", response_model=TaskEvidenceRead, status_code=status.HTTP_201_CREATED)
async def add_task_evidence(
    request: Request,
    task_id: str,
    body: TaskEvidenceCreate,
    user_id: str = Depends(get_current_user),
):
    task_id = _uuid_identifier(task_id)
    business_id = _uuid_identifier(body.business_id)
    if body.evidence_type == "document" and not body.document_id:
        raise HTTPException(status_code=422, detail="Document evidence requires document_id.")
    if body.evidence_type == "reference" and not body.reference_url:
        raise HTTPException(status_code=422, detail="Reference evidence requires an HTTPS URL.")
    if body.evidence_type == "note" and not body.note:
        raise HTTPException(status_code=422, detail="Note evidence requires note text.")
    try:
        client = _client(request)
        await _load_business(client, business_id)
        payload = body.model_dump(mode="json", exclude_none=True) | {
            "owner_id": user_id,
            "business_id": business_id,
            "task_id": task_id,
        }
        rows = await client.request("POST", "task_evidence", payload=payload)
    except SupabaseRestError as exc:
        raise _storage_error(exc, "add_task_evidence") from exc
    return TaskEvidenceRead.model_validate(rows[0])


@router.get("/tasks/{task_id}/history", response_model=list[TaskCompletionEventRead])
async def task_completion_history(request: Request, task_id: str, _user_id: str = Depends(get_current_user)):
    task_id = _uuid_identifier(task_id)
    try:
        rows = await _client(request).request(
            "GET",
            "task_completion_events",
            params={"select": "id,task_id,from_status,to_status,changed_at", "task_id": f"eq.{task_id}", "order": "changed_at.desc"},
        )
    except SupabaseRestError as exc:
        raise _storage_error(exc, "task_history") from exc
    return [TaskCompletionEventRead.model_validate(row) for row in rows]


@router.get("/summary", response_model=WorkflowSummary)
async def workflow_summary(
    request: Request,
    business_id: str | None = Query(default=None, min_length=1, max_length=120),
    _user_id: str = Depends(get_current_user),
):
    scoped_business_id = _uuid_identifier(business_id) if business_id else None
    try:
        client = _client(request)
        if scoped_business_id:
            await _load_business(client, scoped_business_id)
        tasks = await _list_task_rows(client, scoped_business_id)
        reminders = await _list_reminder_rows(client, scoped_business_id)
    except SupabaseRestError as exc:
        raise _storage_error(exc, "summary") from exc
    return WorkflowSummary(
        business_id=scoped_business_id,
        tasks_count=len(tasks),
        tasks_done=sum(task.status == "done" for task in tasks),
        reminders_count=sum(reminder.status in {"scheduled", "snoozed"} for reminder in reminders),
    )
