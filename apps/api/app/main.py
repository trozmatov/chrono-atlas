from __future__ import annotations

import os
import secrets
import sqlite3
import time
import uuid
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response

from app.core.jdn import date_to_jdn, jdn_to_date
from app.core.security import (
    create_access_token,
    get_current_user,
    require_admin_or_curator,
)
from app.schemas import (
    BookmarkCreateRequest,
    FeedbackCreateRequest,
    FeedbackStatusUpdate,
    LoginRequest,
    NoteCreateRequest,
    QuizHttpAnswerRequest,
    QuizHttpJoinRequest,
    QuizHttpReactionRequest,
    QuizRecordSubmitRequest,
    QuizRoomCreateRequest,
    TerritoryUpsertRequest,
    UserCreateRequest,
)
from app.services.quiz_engine import quiz_manager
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
def get_atlas_bundle(_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Return protected temporal GeoJSON layers, 1551 polities metadata, and initial epoch chunk."""
    return store.get_geojson_bundle()


@app.get("/api/atlas/epochs/{chunk_id}")
def get_epoch_chunk(
    chunk_id: str,
    _user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Return protected Cliopatria territories & labels for a chronological epoch chunk."""
    try:
        return store.get_epoch_chunk(chunk_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/atlas/polities/{slug}")
def get_polity_details(
    slug: str,
    jdn: int = Query(..., description="Current Julian Day Number"),
    _user: dict[str, Any] = Depends(get_current_user),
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
    _user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Chronological sequence of rulers (curated catalog, cached Wikidata fallback)."""
    return store.get_polity_rulers(slug)


@app.get("/api/analysis/diff")
def compute_territorial_diff(
    polity_slug: str = Query(...),
    jdn_a: int = Query(...),
    jdn_b: int = Query(...),
    _user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return store.compute_spatial_diff(polity_slug=polity_slug, jdn_a=jdn_a, jdn_b=jdn_b)


# ---------------- Researcher Workspace (Bookmarks, Notes, Feedback) ----------------


@app.get("/api/workspace/bookmarks")
def list_bookmarks(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"bookmarks": store.list_bookmarks(user["id"])}


@app.post("/api/workspace/bookmarks")
def create_bookmark(
    req: BookmarkCreateRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return {"bookmark": store.create_bookmark(user["id"], req.model_dump())}


@app.delete("/api/workspace/bookmarks/{bookmark_id}")
def delete_bookmark(
    bookmark_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    store.delete_bookmark(user["id"], bookmark_id)
    return {"deleted": True}


@app.get("/api/workspace/notes")
def list_notes(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"notes": store.list_notes(user["id"])}


@app.post("/api/workspace/notes")
def create_note(
    req: NoteCreateRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return {"note": store.create_note(user["id"], req.model_dump())}


@app.delete("/api/workspace/notes/{note_id}")
def delete_note(
    note_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    store.delete_note(user["id"], note_id)
    return {"deleted": True}


@app.post("/api/feedback")
def submit_feedback(
    req: FeedbackCreateRequest,
    user: dict[str, Any] = Depends(get_current_user),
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
    return {"users": store.list_users()}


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


# ---------------- Interactive Map Quiz (1v1 Records & Kahoot WebSocket) ----------------


@app.get("/api/quiz/records")
def get_quiz_records(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"records": store.get_quiz_records(user["id"])}


@app.post("/api/quiz/records")
def submit_quiz_record(
    req: QuizRecordSubmitRequest,
    user: dict[str, Any] = Depends(get_current_user),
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
    _user: dict[str, Any] = Depends(get_current_user),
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
