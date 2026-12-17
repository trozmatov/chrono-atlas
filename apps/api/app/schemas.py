from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str
    password: str


class UserCreateRequest(BaseModel):
    email: str
    full_name: str
    institution: str = ""
    password: str = Field(min_length=8)
    role: Literal["researcher", "curator", "admin"] = "researcher"
    preferred_lang: Literal["uz", "en"] = "uz"


class UserUpdateRequest(BaseModel):
    role: Optional[Literal["researcher", "curator", "admin"]] = None
    password: Optional[str] = Field(default=None, min_length=8)
    is_active: Optional[bool] = None


class BookmarkCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    primary_jdn: int
    compare_jdn: Optional[int] = None
    compare_mode: Literal["none", "split", "swipe", "diff"] = "none"
    active_layers: List[str] = Field(default_factory=lambda: ["polities"])
    camera_state: Dict[str, Any]


class NoteCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    body: str = Field(min_length=1)
    target_jdn: int
    lng: float
    lat: float
    polity_slug: Optional[str] = None


class FeedbackCreateRequest(BaseModel):
    target_jdn: int
    polity_slug: Optional[str] = None
    lng: Optional[float] = None
    lat: Optional[float] = None
    issue_description: str = Field(min_length=5)
    suggested_citation: str = ""


class FeedbackStatusUpdate(BaseModel):
    status: Literal["open", "reviewed", "applied", "rejected"]


class TerritoryUpsertRequest(BaseModel):
    territory_id: Optional[str] = None
    polity_slug: str
    name_uz: Optional[str] = None
    name_en: Optional[str] = None
    entity_type: Literal[
        "empire", "kingdom", "khanate", "confederation", "republic", "sultanate", "principality"
    ] = "empire"
    color_hex: str = "#2563eb"
    sovereign_slug: Optional[str] = None
    start_jdn: int
    end_jdn: int
    date_precision: Literal["year", "month", "day", "circa"] = "year"
    border_type: Literal["fixed", "frontier_gradient", "nomadic_sphere", "disputed"] = "fixed"
    confidence: Literal["high", "medium", "speculative"] = "high"
    citation_short_code: str = "Admin GIS Override"
    citation_title: str = "Curated Historical Atlas Override"
    geometry: Dict[str, Any]


class QuizRecordSubmitRequest(BaseModel):
    region_id: str = Field(min_length=1, max_length=64)
    subregion_id: str = Field(default="all", max_length=64)
    score: int = Field(ge=0)
    player_name: str = Field(min_length=1, max_length=120)
    question_count: int = Field(ge=1, le=250)


class QuizRoomCreateRequest(BaseModel):
    region_id: str = Field(min_length=1, max_length=64)
    subregion_id: str = Field(default="all", max_length=64)
    question_count: int = Field(default=10, ge=0, le=250)  # 0 = all items
    time_limit: int = Field(default=20, ge=5, le=60)


class QuizHttpJoinRequest(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    session_token: Optional[str] = ""


class QuizHttpAnswerRequest(BaseModel):
    session_token: str = Field(min_length=1, max_length=120)
    choice: str = Field(min_length=1, max_length=4)


class QuizHttpReactionRequest(BaseModel):
    session_token: str = Field(min_length=1, max_length=120)
    emoji: str = Field(min_length=1, max_length=16)


class QuizAssignmentCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    region_id: str = Field(min_length=1, max_length=64)
    subregion_id: str = Field(default="all", max_length=64)
    answer_mode: Literal["markers", "map_click"] = "markers"
    question_count: int = Field(default=10, ge=0, le=250)
    time_limit: int = Field(default=20, ge=0, le=120)
    max_attempts: int = Field(default=1, ge=0, le=10)
    deadline_at: Optional[str] = None


class QuizAssignmentPatchRequest(BaseModel):
    is_closed: bool


class QuizAssignmentStartRequest(BaseModel):
    student_name: str = Field(min_length=1, max_length=60)
    student_class: Optional[str] = Field(default="", max_length=30)
    resume_attempt_id: Optional[str] = None


class QuizAssignmentAnswerRequest(BaseModel):
    choice: Optional[str] = None
    picked_item_id: Optional[str] = None
    timed_out: bool = False


class AdminProAccessUpdateRequest(BaseModel):
    free_pro_enabled: Optional[bool] = None
    free_pro_until: Optional[str] = None
    grant_days: Optional[float] = Field(default=None, gt=0, le=365)
    extend_hours: Optional[float] = Field(default=None, gt=0, le=8760)
    promo_title_uz: Optional[str] = Field(default=None, max_length=160)
    promo_title_en: Optional[str] = Field(default=None, max_length=160)
    contact: Optional[Dict[str, Any]] = None
