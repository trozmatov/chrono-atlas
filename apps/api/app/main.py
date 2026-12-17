from __future__ import annotations

import csv
import io
import json
import math
import os
import secrets
import sqlite3
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response

from app.core.jdn import date_to_jdn, jdn_to_date
from app.core.security import (
    create_access_token,
    decode_access_token,
    get_current_user,
    get_optional_user,
    require_admin_or_curator,
)

DEMO_ALLOWED_CHUNKS = {"epoch_6", "epoch_7"}
from app.schemas import (
    AdminProAccessUpdateRequest,
    BookmarkCreateRequest,
    FeedbackCreateRequest,
    FeedbackStatusUpdate,
    LoginRequest,
    NoteCreateRequest,
    QuizAssignmentAnswerRequest,
    QuizAssignmentCreateRequest,
    QuizAssignmentPatchRequest,
    QuizAssignmentStartRequest,
    QuizHttpAnswerRequest,
    QuizHttpJoinRequest,
    QuizHttpReactionRequest,
    QuizRecordSubmitRequest,
    QuizRoomCreateRequest,
    TerritoryUpsertRequest,
    UserCreateRequest,
    UserUpdateRequest,
)
from app.services.quiz_engine import build_assignment_questions, quiz_manager
from app.services.spatial_store import store

app = FastAPI(
    title="ChronoAtlas Research GIS API",
    version="0.1.0",
    description="Closed historical research atlas API (3000 BCE – Present) with JDN temporal filtering & Spatial Diff.",
)

_default_origins = "http://localhost:3000,http://127.0.0.1:3000"
_cors_origins = [
    o.strip().rstrip("/")
    for o in os.getenv("CORS_ORIGINS", _default_origins).split(",")
    if o.strip()
]
_cors_regex = os.getenv("CORS_ORIGIN_REGEX", "").strip() or None

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "min_jdn": date_to_jdn(-3000, 1, 1),
        "max_jdn": date_to_jdn(2026, 12, 31),
    }


def _build_trial_user(trial_id: Optional[str]) -> dict[str, Any]:
    raw = (trial_id or "").strip()
    clean = "".join(ch for ch in raw if ch.isalnum() or ch in ("-", "_"))[:48]
    tid = clean if len(clean) >= 8 else "shared-guest"
    return {
        "id": f"trial:{tid}",
        "email": "trial@tarixiy-xarita.uz",
        "full_name": "3 kunlik Pro foydalanuvchi",
        "institution": "Bepul Pro sinov",
        "role": "researcher",
        "preferred_lang": "uz",
        "is_trial": True,
    }


def get_pro_access_user(
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
    x_trial_id: Optional[str] = Header(default=None, alias="X-Trial-Id"),
) -> dict[str, Any]:
    if user is not None:
        return user
    if store.is_free_pro_active():
        return _build_trial_user(x_trial_id)
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required. Closed research platform.",
    )


@app.get("/api/platform/access")
def get_public_platform_access() -> dict[str, Any]:
    return store.get_public_pro_access_status(include_contact=False)


@app.get("/api/admin/platform/access")
def get_admin_platform_access(
    _admin: dict[str, Any] = Depends(require_admin_or_curator),
) -> dict[str, Any]:
    return store.get_public_pro_access_status(include_contact=True)


@app.put("/api/admin/platform/access")
def update_admin_platform_access(
    req: AdminProAccessUpdateRequest,
    _admin: dict[str, Any] = Depends(require_admin_or_curator),
) -> dict[str, Any]:
    try:
        return store.update_pro_access_config(req.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---------------- Closed Platform Authentication ----------------


@app.post("/api/auth/login")
def login(req: LoginRequest) -> dict[str, Any]:
    user = store.authenticate_user(req.email, req.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email yoki parol noto'g'ri / Invalid email or password.",
        )
    token = create_access_token(user)
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.get("/api/auth/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": user}


# ---------------- Protected Atlas & Analytical Endpoints ----------------


@app.get("/api/atlas/bundle")
def get_atlas_bundle(
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
) -> dict[str, Any]:
    """Return temporal GeoJSON layers, 1551 polities metadata, and initial 1300-1500 epoch chunk."""
    has_pro = (user is not None) or store.is_free_pro_active()
    return store.get_geojson_bundle(
        initial_chunk="epoch_6",
        include_analytical_layers=has_pro,
    )


@app.get("/api/atlas/epochs/{chunk_id}")
def get_epoch_chunk(
    chunk_id: str,
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
) -> dict[str, Any]:
    """Return Cliopatria territories & labels for an epoch chunk (1300-1750 open in demo mode)."""
    if user is None and not store.is_free_pro_active() and chunk_id not in DEMO_ALLOWED_CHUNKS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Pro obuna talab qilinadi (Bepul rejimda faqat 1300–1750-yillar ochiq).",
        )
    try:
        return store.get_epoch_chunk(chunk_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/atlas/polities/{slug}")
def get_polity_details(
    slug: str,
    jdn: int = Query(..., description="Current Julian Day Number"),
    _user: Optional[dict[str, Any]] = Depends(get_optional_user),
) -> dict[str, Any]:
    result = store.get_polity_inspector(slug, jdn)
    if not result:
        raise HTTPException(status_code=404, detail=f"Polity '{slug}' not found.")
    dt = jdn_to_date(jdn)
    result["queried_date"] = {
        "jdn": jdn,
        "year": dt.year,
        "month": dt.month,
        "day": dt.day,
        "label_uz": dt.format_label("uz"),
        "label_en": dt.format_label("en"),
    }
    return result


@app.get("/api/atlas/polities/{slug}/rulers")
def get_polity_rulers(
    slug: str,
    _user: Optional[dict[str, Any]] = Depends(get_optional_user),
) -> dict[str, Any]:
    """Chronological sequence of rulers (curated catalog, cached Wikidata fallback)."""
    return store.get_polity_rulers(slug)


@app.get("/api/analysis/diff")
def compute_territorial_diff(
    polity_slug: str = Query(...),
    jdn_a: int = Query(...),
    jdn_b: int = Query(...),
    _user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    return store.compute_spatial_diff(polity_slug=polity_slug, jdn_a=jdn_a, jdn_b=jdn_b)


# ---------------- Researcher Workspace (Bookmarks, Notes, Feedback) ----------------


@app.get("/api/workspace/bookmarks")
def list_bookmarks(user: dict[str, Any] = Depends(get_pro_access_user)) -> dict[str, Any]:
    return {"bookmarks": store.list_bookmarks(user["id"])}


@app.post("/api/workspace/bookmarks")
def create_bookmark(
    req: BookmarkCreateRequest,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    return {"bookmark": store.create_bookmark(user["id"], req.model_dump())}


@app.delete("/api/workspace/bookmarks/{bookmark_id}")
def delete_bookmark(
    bookmark_id: str,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    store.delete_bookmark(user["id"], bookmark_id)
    return {"deleted": True}


@app.get("/api/workspace/notes")
def list_notes(user: dict[str, Any] = Depends(get_pro_access_user)) -> dict[str, Any]:
    return {"notes": store.list_notes(user["id"])}


@app.post("/api/workspace/notes")
def create_note(
    req: NoteCreateRequest,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    return {"note": store.create_note(user["id"], req.model_dump())}


@app.delete("/api/workspace/notes/{note_id}")
def delete_note(
    note_id: str,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    store.delete_note(user["id"], note_id)
    return {"deleted": True}


@app.post("/api/feedback")
def submit_feedback(
    req: FeedbackCreateRequest,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    return {"ticket": store.create_feedback(user, req.model_dump())}


# ---------------- Closed Admin & GIS Curator Panel Endpoints ----------------


@app.get("/api/admin/feedback")
def admin_list_feedback(_admin: dict[str, Any] = Depends(require_admin_or_curator)) -> dict[str, Any]:
    return {"tickets": store.list_feedback()}


@app.patch("/api/admin/feedback/{ticket_id}")
def admin_update_feedback(
    ticket_id: str,
    req: FeedbackStatusUpdate,
    _admin: dict[str, Any] = Depends(require_admin_or_curator),
) -> dict[str, Any]:
    store.update_feedback_status(ticket_id, req.status)
    return {"updated": True, "status": req.status}


@app.post("/api/admin/territories")
def admin_upsert_territory(
    req: TerritoryUpsertRequest,
    _admin: dict[str, Any] = Depends(require_admin_or_curator),
) -> dict[str, Any]:
    try:
        record = store.upsert_admin_territory(req.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"territory": record}


@app.get("/api/admin/users")
def admin_list_users(_admin: dict[str, Any] = Depends(require_admin_or_curator)) -> dict[str, Any]:
    return {
        "users": store.list_users(),
        "storage": store.get_storage_status(),
    }


@app.post("/api/admin/users")
def admin_create_user(
    req: UserCreateRequest,
    _admin: dict[str, Any] = Depends(require_admin_or_curator),
) -> dict[str, Any]:
    try:
        created = store.create_user(
            email=req.email,
            full_name=req.full_name,
            institution=req.institution,
            password=req.password,
            role=req.role,
            preferred_lang=req.preferred_lang,
        )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Bu email allaqachon ro'yxatdan o'tgan.") from exc
    return {"user": created}


@app.patch("/api/admin/users/{user_id}")
def admin_update_user(
    user_id: str,
    req: UserUpdateRequest,
    admin: dict[str, Any] = Depends(require_admin_or_curator),
) -> dict[str, Any]:
    if user_id == admin["id"] and (
        (req.role is not None and req.role != admin["role"]) or req.is_active is False
    ):
        raise HTTPException(
            status_code=400,
            detail="O'z hisobingiz rolini pasaytira olmaysiz yoki bloklay olmaysiz.",
        )
    updated = store.update_user(
        user_id=user_id,
        role=req.role,
        password=req.password,
        is_active=req.is_active,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi.")
    return {"user": updated}


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(
    user_id: str,
    admin: dict[str, Any] = Depends(require_admin_or_curator),
) -> dict[str, Any]:
    if user_id == admin["id"]:
        raise HTTPException(status_code=400, detail="O'z hisobingizni o'chira olmaysiz.")
    if not store.delete_user(user_id):
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi.")
    return {"ok": True}


# ---------------- Interactive Map Quiz (1v1 Records & Kahoot WebSocket) ----------------


@app.get("/api/quiz/records")
def get_quiz_records(user: dict[str, Any] = Depends(get_pro_access_user)) -> dict[str, Any]:
    return {"records": store.get_quiz_records(user["id"])}


@app.post("/api/quiz/records")
def submit_quiz_record(
    req: QuizRecordSubmitRequest,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    record = store.upsert_quiz_record(
        user_id=user["id"],
        region_id=req.region_id,
        score=req.score,
        player_name=req.player_name,
    )
    return {"record": record}


@app.post("/api/quiz/rooms")
def create_quiz_room(
    req: QuizRoomCreateRequest,
    _user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    try:
        room = quiz_manager.create_room(
            region_id=req.region_id,
            subregion_id=req.subregion_id,
            question_count=req.question_count,
            time_limit=req.time_limit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "pin": room.pin,
        "host_token": room.host_token,
        "region_id": room.region["id"],
        "region_name_uz": room.region["name_uz"],
        "subregion_id": room.subregion["id"],
        "question_count": len(room.questions),
        "time_limit": room.time_limit,
    }


@app.get("/api/quiz/rooms/{pin}/info")
def get_quiz_room_info(pin: str) -> dict[str, Any]:
    """Public endpoint for student phones to validate a PIN before opening WebSocket."""
    room = quiz_manager.get_room(pin)
    if not room:
        raise HTTPException(status_code=404, detail="Bunday PIN-kodli o'yin topilmadi.")
    return {
        "pin": room.pin,
        "locked": room.locked,
        "phase": room.phase,
        "region_name_uz": room.region["name_uz"],
        "subregion_name_uz": room.subregion["name_uz"],
        "player_count": len(room.active_players),
    }


@app.get("/api/quiz/rooms/{pin}/export.csv")
def export_quiz_room_csv(
    pin: str,
    token: str = Query(..., description="Host token"),
) -> Response:
    room = quiz_manager.get_room(pin)
    if not room:
        raise HTTPException(status_code=404, detail="O'yin topilmadi.")
    if not secrets.compare_digest(room.host_token, token):
        raise HTTPException(status_code=403, detail="Ruxsat yo'q.")
    csv_text = room.export_csv()
    return Response(
        content=csv_text.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="viktorina_{pin}_natijalar.csv"'
        },
    )


# ---- Public HTTP Fallback Endpoints for Networks Blocking WebSockets ----

@app.post("/api/quiz/rooms/{pin}/join")
async def quiz_http_join_room(pin: str, req: QuizHttpJoinRequest) -> dict[str, Any]:
    room = quiz_manager.get_room(pin)
    if not room:
        raise HTTPException(status_code=404, detail="O'yin xonasi topilmadi.")
    player, err_detail, err_code = room.join_or_resume_player(
        req.name, req.session_token or ""
    )
    if player is None:
        if err_code == 4003:
            raise HTTPException(status_code=403, detail="kicked")
        if err_code == 4002:
            raise HTTPException(status_code=403, detail=err_detail or "Xona qulflangan.")
        raise HTTPException(status_code=400, detail=err_detail or "Qo'shilib bo'lmadi.")

    player.last_http_seen_at = time.monotonic()
    await room.send_state_to_host()
    return {
        "type": "joined",
        "pin": room.pin,
        "player_id": player.player_id,
        "session_token": player.session_token,
        "name": player.name,
        "region_name_uz": room.region["name_uz"],
        "state": room.get_player_state_payload(player),
    }


@app.get("/api/quiz/rooms/{pin}/player-state")
def quiz_http_player_state(
    pin: str,
    session_token: str = Query(..., description="Player session token"),
) -> dict[str, Any]:
    room = quiz_manager.get_room(pin)
    if not room:
        raise HTTPException(status_code=404, detail="O'yin xonasi topilmadi.")
    player = room.players.get(session_token)
    if not player:
        raise HTTPException(status_code=404, detail="O'yinchi sessiyasi topilmadi.")
    if player.kicked:
        raise HTTPException(status_code=403, detail="kicked")
    player.last_http_seen_at = time.monotonic()
    return room.get_player_state_payload(player)


@app.post("/api/quiz/rooms/{pin}/answer")
async def quiz_http_submit_answer(pin: str, req: QuizHttpAnswerRequest) -> dict[str, Any]:
    room = quiz_manager.get_room(pin)
    if not room:
        raise HTTPException(status_code=404, detail="O'yin xonasi topilmadi.")
    player = room.players.get(req.session_token)
    if not player:
        raise HTTPException(status_code=404, detail="O'yinchi sessiyasi topilmadi.")
    if player.kicked:
        raise HTTPException(status_code=403, detail="kicked")
    player.last_http_seen_at = time.monotonic()
    await room.submit_answer(player, req.choice.strip().upper())
    return room.get_player_state_payload(player)


@app.post("/api/quiz/rooms/{pin}/reaction")
async def quiz_http_send_reaction(pin: str, req: QuizHttpReactionRequest) -> dict[str, Any]:
    room = quiz_manager.get_room(pin)
    if not room:
        raise HTTPException(status_code=404, detail="O'yin xonasi topilmadi.")
    player = room.players.get(req.session_token)
    if not player:
        raise HTTPException(status_code=404, detail="O'yinchi sessiyasi topilmadi.")
    if player.kicked:
        raise HTTPException(status_code=403, detail="kicked")
    player.last_http_seen_at = time.monotonic()
    await room.send_reaction(player, req.emoji.strip())
    return {"ok": True}


@app.get("/api/quiz/catalog")
def get_quiz_catalog() -> dict[str, Any]:
    return quiz_manager.get_catalog()


# ---------------- Self-Paced Quiz Assignments (Link Mode) ----------------

def _enrich_assignment_meta(assignment: dict[str, Any]) -> dict[str, Any]:
    catalog = quiz_manager.get_catalog()
    region = next((r for r in catalog["regions"] if r["id"] == assignment["region_id"]), None)
    subregion = None
    if region:
        subregion = next(
            (s for s in region.get("subregions", []) if s["id"] == assignment["subregion_id"]),
            region.get("subregions", [None])[0],
        )
    return {
        **assignment,
        "region_name_uz": region["name_uz"] if region else assignment["region_id"],
        "subregion_name_uz": subregion["name_uz"] if subregion else assignment["subregion_id"],
        "geojson_url": region["geojson_url"] if region else "",
        "bbox": subregion["bbox"] if subregion else (region["bbox"] if region else [-180, -60, 180, 75]),
    }


def _sanitize_assignment_question(q: dict[str, Any], answer_mode: str) -> dict[str, Any]:
    item = q["item"]
    payload: dict[str, Any] = {
        "index": q["index"],
        "name_uz": item["name_uz"],
        "capital_uz": item.get("capital_uz", ""),
        "hint_uz": item.get("hint_uz", ""),
        "bbox": item.get("bbox"),
    }
    if answer_mode == "markers":
        payload["markers"] = [
            {"letter": m["letter"], "lng": m["lng"], "lat": m["lat"]}
            for m in q.get("markers", [])
        ]
        payload["options"] = [m["letter"] for m in q.get("markers", [])]
    elif item.get("distractor_ids"):
        payload["candidate_ids"] = [m["item_id"] for m in q.get("markers", [])]
    return payload


def _compute_attempt_elapsed(started_val: float) -> float:
    if started_val > 1_600_000_000:
        return max(0.0, time.time() - started_val)
    return 0.0


def _build_attempt_response(assignment: dict[str, Any], att: dict[str, Any]) -> dict[str, Any]:
    enriched = _enrich_assignment_meta(assignment)
    questions = json.loads(att["questions_json"])
    answers = json.loads(att.get("answers_json") or "[]")
    total_q = att["total_questions"]
    status_val = att["status"]
    time_limit = int(assignment["time_limit"] or 0)

    base: dict[str, Any] = {
        "attempt_id": att["id"],
        "status": status_val,
        "completion_reason": att.get("completion_reason") or "",
        "student_name": att["student_name"],
        "student_class": att["student_class"],
        "current_index": att["current_index"],
        "answered_count": len(answers),
        "total_questions": total_q,
        "score": att["score"],
        "correct_count": att["correct_count"],
        "accuracy": round((att["correct_count"] / total_q) * 100.0, 1) if total_q else 0.0,
        "streak": att["streak"],
        "best_streak": att["best_streak"],
        "assignment": {
            "code": enriched["code"],
            "title": enriched["title"],
            "region_id": enriched["region_id"],
            "region_name_uz": enriched["region_name_uz"],
            "subregion_id": enriched["subregion_id"],
            "subregion_name_uz": enriched["subregion_name_uz"],
            "geojson_url": enriched["geojson_url"],
            "bbox": enriched["bbox"],
            "answer_mode": enriched["answer_mode"],
            "time_limit": time_limit,
            "max_attempts": enriched["max_attempts"],
            "deadline_at": enriched["deadline_at"],
        },
    }

    if status_val == "in_progress" and 0 <= att["current_index"] < len(questions):
        cur_q = questions[att["current_index"]]
        base["question"] = _sanitize_assignment_question(cur_q, assignment["answer_mode"])
        if time_limit > 0:
            elapsed = _compute_attempt_elapsed(float(att["question_started_at"] or 0))
            base["remaining_seconds"] = max(0, math.ceil(time_limit - elapsed))
        else:
            base["remaining_seconds"] = 0
    elif status_val == "paused":
        # Anti-cheat: withhold question details & markers while paused
        if time_limit > 0:
            paused_rem = att.get("paused_remaining_seconds")
            rem_val = float(paused_rem) if paused_rem is not None else float(time_limit)
            base["remaining_seconds"] = max(0, math.ceil(rem_val))
        else:
            base["remaining_seconds"] = 0
    else:
        completed = store.list_assignment_attempts(assignment["id"], completed_only=True)
        my_rank = next((r["rank"] for r in completed if r["attempt_id"] == att["id"]), 1)
        base["rank"] = my_rank
        base["total_completed"] = len(completed)
        base["leaderboard"] = completed[:10]

    return base


def _require_assignment_owner(assignment_id: str, user: dict[str, Any]) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_id(assignment_id)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    if assignment["creator_user_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Ushbu topshiriqqa ruxsat yo'q.")
    return assignment


@app.post("/api/quiz/assignments")
def create_quiz_assignment(
    req: QuizAssignmentCreateRequest,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    try:
        # Validate region/subregion & question pool before saving
        _reg, _sub, qs = build_assignment_questions(
            req.region_id, req.subregion_id, req.question_count
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    created = store.create_quiz_assignment(
        creator_user_id=user["id"],
        title=req.title,
        region_id=req.region_id,
        subregion_id=req.subregion_id,
        answer_mode=req.answer_mode,
        question_count=req.question_count,
        time_limit=req.time_limit,
        max_attempts=req.max_attempts,
        deadline_at=req.deadline_at,
    )
    enriched = _enrich_assignment_meta(created)
    enriched["effective_question_count"] = len(qs)
    return {"assignment": enriched}


@app.get("/api/quiz/assignments")
def list_quiz_assignments(
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    items = store.list_quiz_assignments(user["id"], is_admin=(user.get("role") == "admin"))
    return {"assignments": [_enrich_assignment_meta(x) for x in items]}


@app.get("/api/quiz/assignments/{assignment_id}")
def get_quiz_assignment_report(
    assignment_id: str,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    assignment = _require_assignment_owner(assignment_id, user)
    attempts = store.list_assignment_attempts(
        assignment["id"], completed_only=False, include_answers=True
    )
    catalog_items = quiz_manager.get_catalog().get("items", [])
    item_meta_map: dict[str, dict[str, Any]] = {}
    for it in catalog_items:
        # Base country/region items should take precedence for picked_name_uz lookup
        if it.get("region") != "alliances" or it["id"] not in item_meta_map:
            item_meta_map[it["id"]] = it
    scoped_meta_map = {
        it["id"]: it
        for it in catalog_items
        if it.get("region") == assignment.get("region_id")
        and (
            assignment.get("subregion_id") in (None, "", "all")
            or it.get("subregion") == assignment.get("subregion_id")
        )
    }

    by_question: dict[str, dict[str, Any]] = {}
    for att in attempts:
        for ans in att.get("answers") or []:
            picked_id = ans.get("picked_item_id")
            picked_meta = item_meta_map.get(picked_id) if picked_id else None
            picked_name_uz = (
                (picked_meta.get("reveal_name_uz") or picked_meta["name_uz"])
                if picked_meta
                else None
            )
            ans["picked_name_uz"] = picked_name_uz

            tid = str(ans.get("target_id") or "")
            if not tid:
                continue
            meta = scoped_meta_map.get(tid) or item_meta_map.get(tid) or {}
            tname = str(ans.get("target_name_uz") or meta.get("name_uz") or tid)
            cap = str(meta.get("capital_uz") or "")

            bucket = by_question.get(tid)
            if bucket is None:
                bucket = {
                    "target_id": tid,
                    "target_name_uz": tname,
                    "capital_uz": cap,
                    "total_answered": 0,
                    "correct_count": 0,
                    "wrong_count": 0,
                    "mistake_counts": {},
                    "responses": [],
                }
                by_question[tid] = bucket

            is_ok = bool(ans.get("is_correct"))
            bucket["total_answered"] += 1
            if is_ok:
                bucket["correct_count"] += 1
            else:
                bucket["wrong_count"] += 1
                if picked_name_uz:
                    mc = bucket["mistake_counts"]
                    mc[picked_name_uz] = mc.get(picked_name_uz, 0) + 1

            bucket["responses"].append(
                {
                    "attempt_id": att["attempt_id"],
                    "student_name": att["student_name"],
                    "student_class": att["student_class"],
                    "is_correct": is_ok,
                    "gained": int(ans.get("gained") or 0),
                    "choice": ans.get("choice"),
                    "picked_name_uz": picked_name_uz,
                }
            )

    question_stats: list[dict[str, Any]] = []
    for bucket in by_question.values():
        tot = bucket["total_answered"]
        acc = round((bucket["correct_count"] / tot) * 100.0, 1) if tot else 0.0
        mistakes = [
            {"name_uz": k, "count": v}
            for k, v in sorted(
                bucket["mistake_counts"].items(), key=lambda kv: (-kv[1], kv[0])
            )[:3]
        ]
        question_stats.append(
            {
                "target_id": bucket["target_id"],
                "target_name_uz": bucket["target_name_uz"],
                "capital_uz": bucket["capital_uz"],
                "total_answered": tot,
                "correct_count": bucket["correct_count"],
                "wrong_count": bucket["wrong_count"],
                "accuracy": acc,
                "common_mistakes": mistakes,
                "responses": bucket["responses"],
            }
        )

    question_stats.sort(
        key=lambda q: (q["accuracy"], -q["total_answered"], q["target_name_uz"])
    )

    return {
        "assignment": _enrich_assignment_meta(assignment),
        "attempts": attempts,
        "question_stats": question_stats,
    }


@app.patch("/api/quiz/assignments/{assignment_id}")
def patch_quiz_assignment(
    assignment_id: str,
    req: QuizAssignmentPatchRequest,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    _require_assignment_owner(assignment_id, user)
    updated = store.set_quiz_assignment_closed(assignment_id, req.is_closed)
    assert updated is not None
    return {"assignment": _enrich_assignment_meta(updated)}


@app.delete("/api/quiz/assignments/{assignment_id}")
def delete_quiz_assignment(
    assignment_id: str,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    _require_assignment_owner(assignment_id, user)
    store.delete_quiz_assignment(assignment_id)
    return {"ok": True}


def _attempt_status_label_uz(status: str, reason: str) -> str:
    if status == "paused":
        return "Pauzada"
    if status != "completed":
        return "Jarayonda"
    mapping = {
        "early_exit": "Muddatidan avval",
        "abandoned": "Chiqib ketgan",
        "expired": "Muddat tugagan",
        "closed": "Topshiriq yopilgan",
        "teacher_closed": "O'qituvchi yakunlagan",
    }
    return mapping.get(reason, "Tugatgan")


@app.post("/api/quiz/assignments/{assignment_id}/attempts/{attempt_id}/finish")
def teacher_finish_assignment_attempt(
    assignment_id: str,
    attempt_id: str,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    _require_assignment_owner(assignment_id, user)
    att = store.get_assignment_attempt(attempt_id)
    if not att or att["assignment_id"] != assignment_id:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    store.finish_assignment_attempt(attempt_id, reason="teacher_closed")
    return {"ok": True}


@app.delete("/api/quiz/assignments/{assignment_id}/attempts/{attempt_id}")
def teacher_delete_assignment_attempt(
    assignment_id: str,
    attempt_id: str,
    user: dict[str, Any] = Depends(get_pro_access_user),
) -> dict[str, Any]:
    _require_assignment_owner(assignment_id, user)
    deleted = store.delete_assignment_attempt(assignment_id, attempt_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    return {"ok": True}


@app.get("/api/quiz/assignments/{assignment_id}/export.csv")
def export_quiz_assignment_csv(
    assignment_id: str,
    token: str = Query("", description="Optional bearer token for browser link downloads"),
    trial_id: str = Query("", description="Optional trial ID during free Pro access"),
    authorization: Optional[str] = Header(default=None),
) -> Response:
    jwt_token = token.strip()
    if not jwt_token and authorization and authorization.lower().startswith("bearer "):
        jwt_token = authorization.split(" ", 1)[1].strip()
    if jwt_token:
        user = decode_access_token(jwt_token)
    elif store.is_free_pro_active() and trial_id.strip():
        user = _build_trial_user(trial_id)
    else:
        raise HTTPException(status_code=401, detail="Avtorizatsiya talab qilinadi.")
    assignment = _require_assignment_owner(assignment_id, user)
    attempts = store.list_assignment_attempts(assignment["id"], completed_only=False)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "O'rin",
            "Ism-familiya",
            "Sinf",
            "Holat",
            "Javob berilgan",
            "Ball",
            "To'g'ri javoblar",
            "Jami savollar",
            "Aniqlik (%)",
            "Eng yaxshi seriya",
            "Yakunlangan vaqt",
        ]
    )
    for row in attempts:
        writer.writerow(
            [
                row["rank"],
                row["student_name"],
                row["student_class"],
                _attempt_status_label_uz(row["status"], row.get("completion_reason", "")),
                f"{row.get('answered_count', row['correct_count'])}/{row['total_questions']}",
                row["score"],
                row["correct_count"],
                row["total_questions"],
                row["accuracy"],
                row["best_streak"],
                row["completed_at"] or "",
            ]
        )
    csv_text = "\ufeff" + buf.getvalue()
    return Response(
        content=csv_text.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="topshiriq_{assignment["code"]}_natijalar.csv"'
        },
    )


# ---- Public Student Assignment Endpoints (NO JWT) ----

@app.get("/api/quiz/public/assignments/{code}")
def get_public_assignment_info(code: str) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    enriched = _enrich_assignment_meta(assignment)
    _, _, qs = build_assignment_questions(
        assignment["region_id"], assignment["subregion_id"], assignment["question_count"]
    )
    return {
        "code": enriched["code"],
        "title": enriched["title"],
        "region_id": enriched["region_id"],
        "region_name_uz": enriched["region_name_uz"],
        "subregion_id": enriched["subregion_id"],
        "subregion_name_uz": enriched["subregion_name_uz"],
        "geojson_url": enriched["geojson_url"],
        "bbox": enriched["bbox"],
        "answer_mode": enriched["answer_mode"],
        "question_count": len(qs),
        "time_limit": enriched["time_limit"],
        "max_attempts": enriched["max_attempts"],
        "deadline_at": enriched["deadline_at"],
        "is_closed": enriched["is_closed"],
        "is_expired": enriched["is_expired"],
        "completed_count": enriched["completed_count"],
    }


@app.post("/api/quiz/public/assignments/{code}/start")
def start_public_assignment_attempt(
    code: str, req: QuizAssignmentStartRequest
) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")

    # Allow resuming an already existing attempt even cleanly if matching code
    if req.resume_attempt_id:
        existing_att = store.get_assignment_attempt(req.resume_attempt_id)
        if existing_att and existing_att["assignment_id"] == assignment["id"]:
            return _build_attempt_response(assignment, existing_att)

    if assignment["is_closed"]:
        raise HTTPException(status_code=403, detail="Ushbu topshiriq o'qituvchi tomonidan yopilgan.")
    if assignment["is_expired"]:
        raise HTTPException(status_code=403, detail="Topshiriq topshirish muddati tugagan.")

    clean_name = req.student_name.strip()[:60]
    clean_class = (req.student_class or "").strip()[:30]
    if not clean_name:
        raise HTTPException(status_code=400, detail="Ism-familiyangizni kiriting.")

    student_key = f"{clean_name.lower()}::{clean_class.lower()}"

    in_prog = store.find_in_progress_attempt(assignment["id"], student_key)
    if in_prog:
        return _build_attempt_response(assignment, in_prog)

    max_attempts = int(assignment["max_attempts"] or 0)
    if max_attempts > 0:
        done_cnt = store.count_student_completed_attempts(assignment["id"], student_key)
        if done_cnt >= max_attempts:
            raise HTTPException(
                status_code=409,
                detail="Siz ushbu topshiriqni maksimal urinish soni bo'yicha allaqachon topshirgansiz.",
            )

    _, _, questions = build_assignment_questions(
        assignment["region_id"], assignment["subregion_id"], assignment["question_count"]
    )
    att = store.create_assignment_attempt(
        assignment_id=assignment["id"],
        student_name=clean_name,
        student_class=clean_class,
        student_key=student_key,
        questions=questions,
        started_ts=time.time(),
    )
    return _build_attempt_response(assignment, att)


@app.get("/api/quiz/public/assignments/{code}/attempts/{attempt_id}")
def get_public_assignment_attempt(code: str, attempt_id: str) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    att = store.get_assignment_attempt(attempt_id)
    if not att or att["assignment_id"] != assignment["id"]:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    return _build_attempt_response(assignment, att)


@app.post("/api/quiz/public/assignments/{code}/attempts/{attempt_id}/pause")
def pause_public_assignment_attempt(code: str, attempt_id: str) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    att = store.get_assignment_attempt(attempt_id)
    if not att or att["assignment_id"] != assignment["id"]:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    if att["status"] == "in_progress":
        time_limit = int(assignment["time_limit"] or 0)
        rem: Optional[float] = None
        if time_limit > 0:
            elapsed = _compute_attempt_elapsed(float(att["question_started_at"] or 0))
            rem = max(1.0, float(time_limit) - elapsed)
        updated = store.pause_assignment_attempt(att["id"], rem)
        if updated:
            att = updated
    return _build_attempt_response(assignment, att)


@app.post("/api/quiz/public/assignments/{code}/attempts/{attempt_id}/resume")
def resume_public_assignment_attempt(code: str, attempt_id: str) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    att = store.get_assignment_attempt(attempt_id)
    if not att or att["assignment_id"] != assignment["id"]:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    if att["status"] == "paused":
        time_limit = int(assignment["time_limit"] or 0)
        if time_limit > 0:
            rem_raw = att.get("paused_remaining_seconds")
            rem = float(rem_raw) if rem_raw is not None else float(time_limit)
            new_started = time.time() - max(0.0, float(time_limit) - rem)
        else:
            new_started = time.time()
        updated = store.resume_assignment_attempt(att["id"], new_started)
        if updated:
            att = updated
    return _build_attempt_response(assignment, att)


@app.post("/api/quiz/public/assignments/{code}/attempts/{attempt_id}/finish")
def finish_public_assignment_attempt(code: str, attempt_id: str) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    att = store.get_assignment_attempt(attempt_id)
    if not att or att["assignment_id"] != assignment["id"]:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    if att["status"] in ("in_progress", "paused"):
        updated = store.finish_assignment_attempt(att["id"], reason="early_exit")
        if updated:
            att = updated
    return _build_attempt_response(assignment, att)


@app.post("/api/quiz/public/assignments/{code}/attempts/{attempt_id}/heartbeat")
def heartbeat_public_assignment_attempt(code: str, attempt_id: str) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    att = store.get_assignment_attempt(attempt_id)
    if not att or att["assignment_id"] != assignment["id"]:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    if att["status"] == "in_progress":
        updated = store.touch_assignment_attempt(att["id"])
        if updated:
            att = updated
    return {"ok": True, "status": att["status"]}


@app.post("/api/quiz/public/assignments/{code}/attempts/{attempt_id}/answer")
def submit_public_assignment_answer(
    code: str, attempt_id: str, req: QuizAssignmentAnswerRequest
) -> dict[str, Any]:
    assignment = store.get_quiz_assignment_by_code(code)
    if not assignment:
        raise HTTPException(status_code=404, detail="Topshiriq topilmadi.")
    att = store.get_assignment_attempt(attempt_id)
    if not att or att["assignment_id"] != assignment["id"]:
        raise HTTPException(status_code=404, detail="Urinish topilmadi.")
    if att["status"] == "paused":
        raise HTTPException(status_code=409, detail="Topshiriq pauzada. Avval davom ettiring.")
    if att["status"] != "in_progress":
        return _build_attempt_response(assignment, att)

    questions = json.loads(att["questions_json"])
    answers = json.loads(att["answers_json"])
    idx = int(att["current_index"])
    if idx >= len(questions):
        return _build_attempt_response(assignment, att)

    q = questions[idx]
    target_item = q["item"]
    answer_mode = assignment["answer_mode"]
    time_limit = int(assignment["time_limit"] or 0)

    is_correct = False
    if not req.timed_out:
        if answer_mode == "markers":
            choice = (req.choice or "").strip().upper()
            is_correct = choice == q["correct_letter"]
        else:
            picked_id = (req.picked_item_id or "").strip()
            is_correct = picked_id == target_item["id"]

    score = int(att["score"])
    correct_count = int(att["correct_count"])
    streak = int(att["streak"])
    best_streak = int(att["best_streak"])

    if is_correct:
        streak += 1
        best_streak = max(best_streak, streak)
        correct_count += 1
        if time_limit > 0:
            elapsed = _compute_attempt_elapsed(float(att["question_started_at"] or 0))
            remaining = max(0.0, time_limit - elapsed)
            speed_score = round(500 + 500 * min(1.0, remaining / max(1, time_limit)))
            streak_bonus = min(300, (streak - 1) * 100)
            gained = speed_score + streak_bonus
        else:
            gained = 100 + min(60, (streak - 1) * 20)
        score += gained
    else:
        streak = 0
        gained = 0

    answers.append(
        {
            "index": idx,
            "target_id": target_item["id"],
            "target_name_uz": target_item["name_uz"],
            "is_correct": is_correct,
            "gained": gained,
            "choice": req.choice,
            "picked_item_id": req.picked_item_id,
        }
    )

    next_idx = idx + 1
    completed = next_idx >= len(questions)
    now_ts = time.time()
    completed_iso = datetime.now(timezone.utc).isoformat() if completed else None
    updated = store.update_assignment_attempt(
        attempt_id=att["id"],
        answers=answers,
        current_index=next_idx,
        score=score,
        correct_count=correct_count,
        streak=streak,
        best_streak=best_streak,
        question_started_at=now_ts,
        status_val="completed" if completed else "in_progress",
        completed_at=completed_iso,
        completion_reason="completed" if completed else "",
    )

    state_payload = _build_attempt_response(assignment, updated)
    state_payload["feedback"] = {
        "is_correct": is_correct,
        "gained": gained,
        "correct_item_id": target_item["id"],
        "correct_name_uz": target_item.get("reveal_name_uz") or target_item["name_uz"],
        "capital_uz": target_item.get("capital_uz", ""),
        "correct_letter": q.get("correct_letter") if answer_mode == "markers" else None,
        "picked_item_id": req.picked_item_id,
    }
    return state_payload


@app.websocket("/ws/quiz/{pin}")
async def quiz_websocket_endpoint(
    websocket: WebSocket,
    pin: str,
    role: str = Query("player"),
    token: str = Query(""),
    name: str = Query(""),
    session_token: str = Query(""),
) -> None:
    room = quiz_manager.get_room(pin)
    if not room:
        await websocket.accept()
        await websocket.send_json({"type": "error", "detail": "O'yin xonasi topilmadi."})
        await websocket.close(code=4004)
        return

    if role == "host":
        if not token or not secrets.compare_digest(room.host_token, token):
            await websocket.accept()
            await websocket.send_json({"type": "error", "detail": "Host token noto'g'ri."})
            await websocket.close(code=4001)
            return

        await websocket.accept()
        room.host_ws = websocket
        await room.send_state_to_host()

        try:
            while True:
                msg = await websocket.receive_json()
                action = msg.get("action")
                if action == "start_game":
                    if room.phase == "lobby":
                        await room.start_question(0)
                elif action == "next_step":
                    await room.next_step()
                elif action == "end_game":
                    await room.end_game()
                elif action == "toggle_lock":
                    await room.toggle_lock()
                elif action == "kick_player":
                    pid = str(msg.get("player_id") or "")
                    if pid:
                        await room.kick_player(pid)
                elif action == "ping":
                    await websocket.send_json({"type": "pong"})
        except WebSocketDisconnect:
            if room.host_ws is websocket:
                room.host_ws = None
        return

    # Public student player connection
    player, err_detail, err_code = room.join_or_resume_player(
        name, session_token, ws=websocket
    )
    if player is None:
        await websocket.accept()
        if err_code == 4003:
            await websocket.send_json({"type": "kicked"})
        else:
            await websocket.send_json({"type": "error", "detail": err_detail or "Xatolik"})
        await websocket.close(code=err_code or 4000)
        return

    await websocket.accept()
    await websocket.send_json(
        {
            "type": "joined",
            "pin": room.pin,
            "player_id": player.player_id,
            "session_token": player.session_token,
            "name": player.name,
            "region_name_uz": room.region["name_uz"],
        }
    )
    await room.send_state_to_player(player)
    await room.send_state_to_host()

    try:
        while True:
            msg = await websocket.receive_json()
            action = msg.get("action")
            if action == "submit_answer":
                choice = str(msg.get("choice") or "").upper()
                await room.submit_answer(player, choice)
            elif action == "send_reaction":
                emoji = str(msg.get("emoji") or "").strip()
                await room.send_reaction(player, emoji)
            elif action == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        if player.ws is websocket:
            player.connected = False
            player.ws = None
            await room.send_state_to_host()
