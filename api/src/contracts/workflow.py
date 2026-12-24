from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


Identifier = str
TaskStatus = Literal["todo", "in_progress", "blocked", "done", "dismissed"]


def _validate_identifier(value: str | None) -> str | None:
    if value is None:
        return value
    if not value or len(value) > 120 or any(char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for char in value):
        raise ValueError("Identifiers may contain only letters, numbers, hyphens, and underscores.")
    return value


class TaskCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    business_id: Identifier = Field(min_length=1, max_length=120)
    obligation_id: Identifier | None = Field(default=None, max_length=120)
    title: str = Field(min_length=1, max_length=240)
    status: TaskStatus = "todo"
    due_date: date | None = None
    source_message_id: Identifier | None = Field(default=None, max_length=120)
    source_action_id: str | None = Field(default=None, min_length=1, max_length=120)
    recurrence_rule: dict[str, Literal["monthly", "quarterly", "yearly"]] | None = None

    _business_id = field_validator("business_id")(staticmethod(_validate_identifier))
    _obligation_id = field_validator("obligation_id")(staticmethod(_validate_identifier))
    _source_message_id = field_validator("source_message_id")(staticmethod(_validate_identifier))
    _source_action_id = field_validator("source_action_id")(staticmethod(_validate_identifier))

    @field_validator("recurrence_rule")
    @classmethod
    def validate_recurrence(cls, value):
        if value is not None and set(value) != {"frequency"}:
            raise ValueError("Recurrence rule must contain only frequency.")
        return value


class TaskUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str | None = Field(default=None, min_length=1, max_length=240)
    status: TaskStatus | None = None
    due_date: date | None = None


class TaskRead(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="ignore")

    id: Identifier
    business_id: Identifier
    obligation_id: Identifier | None = None
    title: str
    status: TaskStatus
    due_date: date | None = None
    source_message_id: Identifier | None = None
    source_action_id: str | None = None
    evidence_refs: list[dict[str, Any]] = Field(default_factory=list)
    already_exists: bool = False
    completed_at: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    recurrence_rule: dict[str, Any] | None = None
    series_id: Identifier | None = None
    occurrence_number: int = Field(default=1, ge=1)


class ReminderCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    business_id: Identifier
    task_id: Identifier | None = None
    title: str = Field(min_length=1, max_length=240)
    remind_at: datetime
    timezone: str = Field(min_length=1, max_length=100)
    alert_offsets_days: list[int] = Field(default_factory=lambda: [30, 14, 7, 1], max_length=12)
    recurrence_rule: dict[str, Any] | None = None


class ReminderUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=240)
    remind_at: datetime | None = None
    timezone: str | None = Field(default=None, min_length=1, max_length=100)
    status: Literal["scheduled", "snoozed", "delivered", "dismissed"] | None = None
    snoozed_until: datetime | None = None


class ReminderDeliveryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    delivered_at: datetime | None = None
    alert_offset_days: int = Field(ge=0, le=365)


class ReminderRead(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: Identifier
    business_id: Identifier
    task_id: Identifier | None = None
    title: str
    remind_at: datetime
    timezone: str
    status: Literal["scheduled", "snoozed", "delivered", "dismissed"]
    alert_offsets_days: list[int] = Field(default_factory=list)
    recurrence_rule: dict[str, Any] | None = None
    snoozed_until: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class TaskEvidenceCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    business_id: Identifier
    evidence_type: Literal["document", "reference", "note"]
    title: str = Field(min_length=1, max_length=240)
    document_id: Identifier | None = None
    reference_url: str | None = Field(default=None, max_length=2048)
    note: str | None = Field(default=None, max_length=4000)


class TaskEvidenceRead(TaskEvidenceCreate):
    id: Identifier
    task_id: Identifier
    created_at: datetime | None = None


class TaskCompletionEventRead(BaseModel):
    id: int
    task_id: Identifier
    from_status: str | None = None
    to_status: str
    changed_at: datetime


class ReminderDeliveryRead(BaseModel):
    id: Identifier
    title: str
    business_id: Identifier
    task_id: Identifier | None = None
    scheduled_for: datetime
    timezone: str
    alert_offset_days: int = Field(ge=0, le=365)


class WorkflowSummary(BaseModel):
    business_id: Identifier | None = None
    tasks_count: int = Field(ge=0)
    tasks_done: int = Field(ge=0)
    reminders_count: int = Field(ge=0)
