from __future__ import annotations

import os
import sqlite3
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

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
    TerritoryUpsertRequest,
    UserCreateRequest,
)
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
