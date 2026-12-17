from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from pyproj import Transformer
from shapely.geometry import GeometryCollection, MultiPolygon, Polygon, mapping, shape
from shapely.ops import transform, unary_union

from app.core.jdn import jdn_to_date
from app.core.security import hash_password, verify_password
from app.services.alliances_catalog import get_curated_alliances
from app.services.analytical_layers_catalog import (
    get_curated_cultural_layers,
    get_curated_demographics,
    get_curated_military_events,
    get_curated_trade_routes,
)
from app.services.gdp_catalog import get_curated_gdp_series
from app.services.rulers_catalog import CURATED_RULERS, fetch_wikidata_rulers
from app.services.wikipedia_rulers import fetch_wikipedia_rulers

ROOT_DIR = Path(__file__).resolve().parents[4]
ETL_OUTPUT_DIR = ROOT_DIR / "packages" / "etl" / "output"
ETL_DATASET_PATH = ETL_OUTPUT_DIR / "historical_atlas_db.json"
ETL_TERR_BY_SLUG_PATH = ETL_OUTPUT_DIR / "territories_by_slug.json"
ETL_EPOCHS_DIR = ETL_OUTPUT_DIR / "epochs"

_EXPLICIT_DATA_DIR = (
    os.getenv("CHRONOATLAS_DATA_DIR") or os.getenv("RAILWAY_VOLUME_MOUNT_PATH") or ""
).strip()
STATE_DIR = Path(_EXPLICIT_DATA_DIR or str(ROOT_DIR / "apps" / "api" / "data"))
IS_PERSISTENT_STORAGE = bool(_EXPLICIT_DATA_DIR)
SQLITE_PATH = STATE_DIR / "platform_state.sqlite3"
OVERRIDES_PATH = STATE_DIR / "admin_overrides.json"

# EPSG:6933 is World Cylindrical Equal-Area (eliminates Mercator area distortion globally)
_TO_EQUAL_AREA = Transformer.from_crs("EPSG:4326", "EPSG:6933", always_xy=True).transform


def compute_equal_area_sq_km(geom_dict: dict[str, Any]) -> float:
    """Compute true Earth surface area in km² without Mercator distortion."""
    geom = shape(geom_dict)
    if geom.is_empty:
        return 0.0
    projected = transform(_TO_EQUAL_AREA, geom)
    return round(abs(projected.area) / 1_000_000.0, 1)


def ensure_multipolygon_geojson(geom_obj: Any) -> dict[str, Any] | None:
    """Extract clean Polygon/MultiPolygon GeoJSON from any Shapely boolean output."""
    if geom_obj.is_empty:
        return None
    if isinstance(geom_obj, Polygon):
        return mapping(MultiPolygon([geom_obj]))
    if isinstance(geom_obj, MultiPolygon):
        return mapping(geom_obj)
    if isinstance(geom_obj, GeometryCollection):
        polys = [
            g for g in geom_obj.geoms if isinstance(g, (Polygon, MultiPolygon)) and not g.is_empty
        ]
        if not polys:
            return None
        merged = unary_union(polys)
        if isinstance(merged, Polygon):
            return mapping(MultiPolygon([merged]))
        if isinstance(merged, MultiPolygon):
            return mapping(merged)
    return None


class PlatformStore:
    """Unified Cliopatria spatial & closed researcher state engine."""

    def __init__(self) -> None:
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        self._stale_sweep_lock = threading.Lock()
        self._last_stale_sweep: dict[str, float] = {}
        self._pro_access_cache: tuple[float, dict[str, Any]] | None = None
        self._init_sqlite()
        self._atlas_cache: dict[str, Any] | None = None
        self._terr_by_slug_cache: dict[str, list[dict[str, Any]]] | None = None
        self._epoch_raw_cache: dict[str, dict[str, Any]] = {}

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(SQLITE_PATH), timeout=20.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA busy_timeout = 15000")
            conn.execute("PRAGMA synchronous = NORMAL")
            conn.execute("PRAGMA temp_store = MEMORY")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_sqlite(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("PRAGMA wal_autocheckpoint = 1000")
            conn.execute("PRAGMA cache_size = -16000")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    full_name TEXT NOT NULL,
                    institution TEXT NOT NULL DEFAULT '',
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'researcher',
                    is_active INTEGER NOT NULL DEFAULT 1,
                    preferred_lang TEXT NOT NULL DEFAULT 'uz',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS bookmarks (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    primary_jdn INTEGER NOT NULL,
                    compare_jdn INTEGER,
                    compare_mode TEXT NOT NULL DEFAULT 'none',
                    active_layers_json TEXT NOT NULL,
                    camera_state_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS research_notes (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    body TEXT NOT NULL,
                    target_jdn INTEGER NOT NULL,
                    lng REAL NOT NULL,
                    lat REAL NOT NULL,
                    polity_slug TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS rulers_cache (
                    polity_slug TEXT PRIMARY KEY,
                    source TEXT NOT NULL,
                    rulers_json TEXT NOT NULL,
                    fetched_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS feedback_tickets (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    user_email TEXT NOT NULL,
                    target_jdn INTEGER NOT NULL,
                    polity_slug TEXT,
                    lng REAL,
                    lat REAL,
                    issue_description TEXT NOT NULL,
                    suggested_citation TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'open',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS quiz_records (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    region_id TEXT NOT NULL,
                    best_score INTEGER NOT NULL,
                    best_player_name TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(user_id, region_id)
                );

                CREATE TABLE IF NOT EXISTS quiz_assignments (
                    id TEXT PRIMARY KEY,
                    code TEXT UNIQUE NOT NULL,
                    creator_user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    region_id TEXT NOT NULL,
                    subregion_id TEXT NOT NULL DEFAULT 'all',
                    answer_mode TEXT NOT NULL DEFAULT 'markers',
                    question_count INTEGER NOT NULL DEFAULT 10,
                    time_limit INTEGER NOT NULL DEFAULT 20,
                    max_attempts INTEGER NOT NULL DEFAULT 1,
                    deadline_at TEXT,
                    is_closed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS quiz_assignment_attempts (
                    id TEXT PRIMARY KEY,
                    assignment_id TEXT NOT NULL,
                    student_name TEXT NOT NULL,
                    student_class TEXT NOT NULL DEFAULT '',
                    student_key TEXT NOT NULL,
                    questions_json TEXT NOT NULL,
                    answers_json TEXT NOT NULL DEFAULT '[]',
                    current_index INTEGER NOT NULL DEFAULT 0,
                    total_questions INTEGER NOT NULL,
                    score INTEGER NOT NULL DEFAULT 0,
                    correct_count INTEGER NOT NULL DEFAULT 0,
                    streak INTEGER NOT NULL DEFAULT 0,
                    best_streak INTEGER NOT NULL DEFAULT 0,
                    question_started_at REAL NOT NULL DEFAULT 0,
                    paused_remaining_seconds REAL,
                    paused_at TEXT,
                    last_activity_at TEXT,
                    completion_reason TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'in_progress',
                    started_at TEXT NOT NULL,
                    completed_at TEXT
                );
                """
            )

            existing_attempt_cols = {
                r["name"]
                for r in conn.execute("PRAGMA table_info(quiz_assignment_attempts)").fetchall()
            }
            for col_name, col_def in (
                ("paused_remaining_seconds", "REAL"),
                ("paused_at", "TEXT"),
                ("last_activity_at", "TEXT"),
                ("completion_reason", "TEXT NOT NULL DEFAULT ''"),
            ):
                if col_name not in existing_attempt_cols:
                    conn.execute(
                        f"ALTER TABLE quiz_assignment_attempts ADD COLUMN {col_name} {col_def}"
                    )

            conn.executescript(
                """
                CREATE INDEX IF NOT EXISTS idx_attempts_assignment_status
                    ON quiz_assignment_attempts(assignment_id, status);
                CREATE INDEX IF NOT EXISTS idx_attempts_assignment_student
                    ON quiz_assignment_attempts(assignment_id, student_key);
                CREATE INDEX IF NOT EXISTS idx_assignments_creator
                    ON quiz_assignments(creator_user_id, created_at);
                CREATE INDEX IF NOT EXISTS idx_bookmarks_user
                    ON bookmarks(user_id);
                CREATE INDEX IF NOT EXISTS idx_notes_user
                    ON research_notes(user_id);

                CREATE TABLE IF NOT EXISTS platform_settings (
                    key TEXT PRIMARY KEY,
                    value_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )

            existing_pro_cfg = conn.execute(
                "SELECT 1 FROM platform_settings WHERE key = 'pro_access_config'"
            ).fetchone()
            if existing_pro_cfg is None:
                now_dt = datetime.now(timezone.utc)
                default_cfg = self._default_pro_access_config(now_dt)
                conn.execute(
                    "INSERT INTO platform_settings (key, value_json, updated_at) VALUES ('pro_access_config', ?, ?)",
                    (json.dumps(default_cfg, ensure_ascii=False), now_dt.isoformat()),
                )

            row = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()
            if row["cnt"] == 0:
                now = datetime.now(timezone.utc).isoformat()
                admin_email = os.getenv("CHRONOATLAS_ADMIN_EMAIL", "admin@chronoatlas.org").strip()
                admin_password = os.getenv("CHRONOATLAS_ADMIN_PASSWORD", "ChronoAdmin2026!")
                researcher_password = os.getenv("CHRONOATLAS_RESEARCHER_PASSWORD", "Research2026!")
                conn.executemany(
                    """
                    INSERT INTO users (id, email, full_name, institution, password_hash, role, is_active, preferred_lang, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    [
                        (
                            str(uuid.uuid4()),
                            admin_email,
                            "Bosh Kurator (Admin)",
                            "ChronoAtlas Historical GIS Lab",
                            hash_password(admin_password),
                            "admin",
                            "uz",
                            now,
                        ),
                        (
                            str(uuid.uuid4()),
                            "researcher@chronoatlas.org",
                            "Dr. Alisher Navro'zov",
                            "Tarix Instituti / Historical Research Fellow",
                            hash_password(researcher_password),
                            "researcher",
                            "uz",
                            now,
                        ),
                    ],
                )
                conn.commit()

    # ---------------- Auth & User Management ----------------

    def authenticate_user(self, email: str, password: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND is_active = 1",
                (email.strip(),),
            ).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                return None
            return {
                "id": row["id"],
                "email": row["email"],
                "full_name": row["full_name"],
                "institution": row["institution"],
                "role": row["role"],
                "preferred_lang": row["preferred_lang"],
            }

    def list_users(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, email, full_name, institution, role, is_active, preferred_lang, created_at FROM users ORDER BY created_at DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def create_user(
        self,
        email: str,
        full_name: str,
        institution: str,
        password: str,
        role: str,
        preferred_lang: str,
    ) -> dict[str, Any]:
        user_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO users (id, email, full_name, institution, password_hash, role, is_active, preferred_lang, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
                """,
                (
                    user_id,
                    email.strip().lower(),
                    full_name.strip(),
                    institution.strip(),
                    hash_password(password),
                    role,
                    preferred_lang,
                    now,
                ),
            )
            conn.commit()
        return {
            "id": user_id,
            "email": email.strip().lower(),
            "full_name": full_name.strip(),
            "institution": institution.strip(),
            "role": role,
            "preferred_lang": preferred_lang,
            "created_at": now,
        }

    def get_storage_status(self) -> dict[str, Any]:
        return {
            "is_persistent": IS_PERSISTENT_STORAGE,
            "data_dir": str(STATE_DIR),
            "sqlite_path": str(SQLITE_PATH),
        }

    def update_user(
        self,
        user_id: str,
        role: str | None = None,
        password: str | None = None,
        is_active: bool | None = None,
    ) -> dict[str, Any] | None:
        sets: list[str] = []
        vals: list[Any] = []
        if role is not None:
            sets.append("role = ?")
            vals.append(role)
        if password is not None:
            sets.append("password_hash = ?")
            vals.append(hash_password(password))
        if is_active is not None:
            sets.append("is_active = ?")
            vals.append(1 if is_active else 0)

        with self._connect() as conn:
            if sets:
                vals.append(user_id)
                cur = conn.execute(
                    f"UPDATE users SET {', '.join(sets)} WHERE id = ?",
                    tuple(vals),
                )
                if cur.rowcount == 0:
                    return None
                conn.commit()
            row = conn.execute(
                "SELECT id, email, full_name, institution, role, is_active, preferred_lang, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
            return dict(row) if row else None

    def delete_user(self, user_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
            conn.commit()
            return cur.rowcount > 0

    # ---------------- Atlas Dataset, Epoch Chunks & Overrides ----------------

    def _load_overrides(self) -> dict[str, Any]:
        if OVERRIDES_PATH.exists():
            return json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
        return {"polities": [], "territories": [], "citations": []}

    def get_atlas_data(self) -> dict[str, Any]:
        if self._atlas_cache is not None:
            return self._atlas_cache

        if ETL_DATASET_PATH.exists():
            base_data = json.loads(ETL_DATASET_PATH.read_text(encoding="utf-8"))
        else:
            base_data = {
                "epochs_index": [],
                "polities": [],
                "dynasties": [],
                "rulers": [],
                "military_events": [],
                "trade_routes": [],
                "demographics": [],
                "cultural_layers": [],
                "citations": [],
            }

        overrides = self._load_overrides()
        if overrides.get("polities"):
            polities_by_slug = {p["slug"]: p for p in base_data["polities"]}
            for op in overrides["polities"]:
                polities_by_slug[op["slug"]] = op
            base_data["polities"] = sorted(
                polities_by_slug.values(), key=lambda x: x["name_en"]
            )

        if overrides.get("citations"):
            cit_by_code = {c["short_code"]: c for c in base_data["citations"]}
            for oc in overrides["citations"]:
                cit_by_code[oc["short_code"]] = oc
            base_data["citations"] = list(cit_by_code.values())

        # Merge rich curated multi-era analytical layers (deduplicated)
        mil_by_id = {m["id"]: m for m in base_data.get("military_events", [])}
        for cm in get_curated_military_events():
            mil_by_id.setdefault(cm["id"], cm)
        base_data["military_events"] = list(mil_by_id.values())

        route_by_id = {r["id"]: r for r in base_data.get("trade_routes", [])}
        for cr in get_curated_trade_routes():
            route_by_id.setdefault(cr["id"], cr)
        base_data["trade_routes"] = list(route_by_id.values())

        # Replace legacy crude ETL cultural boxes with coastline-clipped curated layers
        base_data["cultural_layers"] = get_curated_cultural_layers()

        demo_existing = base_data.get("demographics", [])
        demo_keys = {
            (d.get("polity_slug", ""), d.get("name_en", ""), d.get("start_jdn", 0))
            for d in demo_existing
        }
        for cd in get_curated_demographics():
            key = (cd["polity_slug"], cd["name_en"], cd["start_jdn"])
            if key not in demo_keys:
                demo_existing.append(cd)
                demo_keys.add(key)
        base_data["demographics"] = demo_existing

        self._atlas_cache = base_data
        return base_data

    def get_territories_by_slug(self) -> dict[str, list[dict[str, Any]]]:
        if self._terr_by_slug_cache is None:
            if ETL_TERR_BY_SLUG_PATH.exists():
                self._terr_by_slug_cache = json.loads(
                    ETL_TERR_BY_SLUG_PATH.read_text(encoding="utf-8")
                )
            else:
                self._terr_by_slug_cache = {}
        result = dict(self._terr_by_slug_cache)
        overrides = self._load_overrides()
        for ot in overrides.get("territories", []):
            slug = ot["polity_slug"]
            existing = [x for x in result.get(slug, []) if x["id"] != ot["id"]]
            result[slug] = existing + [ot]
        return result

    def get_epoch_chunk(self, chunk_id: str) -> dict[str, Any]:
        """Return crisp Cliopatria territories & labels for a chronological epoch chunk."""
        safe_id = Path(chunk_id).name
        if safe_id not in self._epoch_raw_cache:
            chunk_file = ETL_EPOCHS_DIR / f"{safe_id}.json"
            if not chunk_file.exists():
                raise FileNotFoundError(f"Epoch chunk '{safe_id}' not found.")
            self._epoch_raw_cache[safe_id] = json.loads(chunk_file.read_text(encoding="utf-8"))

        chunk = self._epoch_raw_cache[safe_id]
        overrides = self._load_overrides()
        ovr_territories = overrides.get("territories", [])
        if not ovr_territories:
            return chunk

        data = self.get_atlas_data()
        polity_map = {p["slug"]: p for p in data["polities"]}
        extra_terr = []
        extra_lbl = []
        for t in ovr_territories:
            if t["end_jdn"] < chunk["min_jdn"] or t["start_jdn"] > chunk["max_jdn"]:
                continue
            pol = polity_map.get(t["polity_slug"], {})
            sov = polity_map.get(t.get("sovereign_slug") or "", {})
            props = {
                "territory_id": t["id"],
                "polity_slug": t["polity_slug"],
                "name_uz": pol.get("name_uz", t["polity_slug"]),
                "name_en": pol.get("name_en", t["polity_slug"]),
                "entity_type": pol.get("entity_type", "empire"),
                "color_hex": pol.get("color_hex", "#3b82f6"),
                "sovereign_slug": t.get("sovereign_slug") or "",
                "sovereign_color": sov.get("color_hex", ""),
                "start_jdn": t["start_jdn"],
                "end_jdn": t["end_jdn"],
                "border_type": t.get("border_type", "fixed"),
                "area_sq_km": t.get("area_sq_km", 0),
                "confidence": t.get("confidence", "high"),
            }
            extra_terr.append(
                {
                    "type": "Feature",
                    "id": t["id"],
                    "properties": props,
                    "geometry": t["geometry"],
                }
            )
            extra_lbl.append(
                {
                    "type": "Feature",
                    "properties": props,
                    "geometry": {"type": "Point", "coordinates": t["label_point"]},
                }
            )

        if not extra_terr:
            return chunk

        return {
            **chunk,
            "territories": {
                "type": "FeatureCollection",
                "features": chunk["territories"]["features"] + extra_terr,
            },
            "territory_labels": {
                "type": "FeatureCollection",
                "features": chunk["territory_labels"]["features"] + extra_lbl,
            },
        }

    def get_geojson_bundle(
        self,
        initial_chunk: str = "epoch_6",
        include_analytical_layers: bool = True,
    ) -> dict[str, Any]:
        """Return metadata, thematic layers, epochs index, and initial epoch territories."""
        data = self.get_atlas_data()
        polity_map = {p["slug"]: p for p in data["polities"]}

        try:
            init_epoch = self.get_epoch_chunk(initial_chunk)
            territories_fc = init_epoch["territories"]
            labels_fc = init_epoch["territory_labels"]
        except FileNotFoundError:
            territories_fc = {"type": "FeatureCollection", "features": []}
            labels_fc = {"type": "FeatureCollection", "features": []}

        if not include_analytical_layers:
            empty_fc = {"type": "FeatureCollection", "features": []}
            return {
                "epochs_index": data.get("epochs_index", []),
                "initial_chunk_id": initial_chunk,
                "polities_meta": data["polities"],
                "territories": territories_fc,
                "territory_labels": labels_fc,
                "military_events": empty_fc,
                "trade_routes": empty_fc,
                "cultural_layers": empty_fc,
                "demographics_points": empty_fc,
                "alliances": [],
                "gdp_series": [],
            }

        military_features = [
            {
                "type": "Feature",
                "id": m["id"],
                "properties": {
                    "id": m["id"],
                    "name_uz": m["name_uz"],
                    "name_en": m["name_en"],
                    "event_type": m["event_type"],
                    "event_year": (
                        m["event_year"]
                        if m.get("event_year") is not None
                        else jdn_to_date((m["start_jdn"] + m["end_jdn"]) // 2).year
                    ),
                    "focus_jdn": m.get("focus_jdn") or ((m["start_jdn"] + m["end_jdn"]) // 2),
                    "start_jdn": m["start_jdn"],
                    "end_jdn": m["end_jdn"],
                    "belligerents": json.dumps(m.get("belligerents", [])),
                    "outcome_uz": m.get("outcome_uz", ""),
                    "outcome_en": m.get("outcome_en", ""),
                    "citation_code": m.get("citation_code", ""),
                },
                "geometry": m["geometry"],
            }
            for m in data["military_events"]
        ]

        trade_features = [
            {
                "type": "Feature",
                "id": r["id"],
                "properties": {
                    "id": r["id"],
                    "name_uz": r["name_uz"],
                    "name_en": r["name_en"],
                    "route_type": r["route_type"],
                    "start_jdn": r["active_start_jdn"],
                    "end_jdn": r["active_end_jdn"],
                    "commodities_uz": ", ".join(r.get("commodities_uz", [])),
                    "commodities_en": ", ".join(r.get("commodities_en", [])),
                },
                "geometry": r["geometry"],
            }
            for r in data["trade_routes"]
        ]

        cultural_features = [
            {
                "type": "Feature",
                "id": c["id"],
                "properties": {
                    "id": c["id"],
                    "category": c["category"],
                    "short_uz": c.get("short_uz", c["name_uz"]),
                    "short_en": c.get("short_en", c["name_en"]),
                    "name_uz": c["name_uz"],
                    "name_en": c["name_en"],
                    "description_uz": c.get("description_uz", ""),
                    "description_en": c.get("description_en", ""),
                    "color_hex": c["color_hex"],
                    "start_year": c.get("start_year"),
                    "end_year": c.get("end_year"),
                    "start_jdn": c["start_jdn"],
                    "end_jdn": c["end_jdn"],
                    "label_lng": (c.get("label_point") or [0, 0])[0],
                    "label_lat": (c.get("label_point") or [0, 0])[1],
                    "dominance_level": c.get("dominance_level", "majority"),
                },
                "geometry": c["geometry"],
            }
            for c in data["cultural_layers"]
        ]

        demographic_features = []
        for d in data["demographics"]:
            polity = polity_map.get(d["polity_slug"], {})
            if d.get("center"):
                demographic_features.append(
                    {
                        "type": "Feature",
                        "properties": {
                            "polity_slug": d["polity_slug"],
                            "name_uz": d.get("name_uz") or polity.get("name_uz", d["polity_slug"]),
                            "name_en": d.get("name_en") or polity.get("name_en", d["polity_slug"]),
                            "start_jdn": d["start_jdn"],
                            "end_jdn": d["end_jdn"],
                            "population_est": d["population_est"],
                            "gdp_millions": d.get("gdp_millions", 0),
                            "urbanization_rate": d.get("urbanization_rate", 0),
                        },
                        "geometry": {"type": "Point", "coordinates": d["center"]},
                    }
                )

        return {
            "epochs_index": data.get("epochs_index", []),
            "initial_chunk_id": initial_chunk,
            "polities_meta": data["polities"],
            "territories": territories_fc,
            "territory_labels": labels_fc,
            "military_events": {"type": "FeatureCollection", "features": military_features},
            "trade_routes": {"type": "FeatureCollection", "features": trade_features},
            "cultural_layers": {"type": "FeatureCollection", "features": cultural_features},
            "demographics_points": {"type": "FeatureCollection", "features": demographic_features},
            "alliances": get_curated_alliances(),
            "gdp_series": get_curated_gdp_series(),
        }

    def get_polity_inspector(self, slug: str, jdn: int) -> dict[str, Any] | None:
        data = self.get_atlas_data()
        polity = next((p for p in data["polities"] if p["slug"] == slug), None)
        if not polity:
            return None

        by_slug = self.get_territories_by_slug()
        territories = sorted(by_slug.get(slug, []), key=lambda x: x["start_jdn"])
        active_territory = next(
            (t for t in territories if t["start_jdn"] <= jdn <= t["end_jdn"]),
            territories[0] if territories else None,
        )

        dynasties = [d for d in data["dynasties"] if d["polity_slug"] == slug]
        rulers = CURATED_RULERS.get(slug) or [r for r in data["rulers"] if r["polity_slug"] == slug]
        active_ruler = next(
            (r for r in rulers if r["reign_start_jdn"] <= jdn <= r["reign_end_jdn"]),
            None,
        )
        active_dynasty = next(
            (d for d in dynasties if d["start_jdn"] <= jdn <= d["end_jdn"]),
            None,
        )

        demographics = sorted(
            [d for d in data["demographics"] if d["polity_slug"] == slug],
            key=lambda x: x["snapshot_jdn"],
        )
        active_demo = next(
            (d for d in demographics if d["start_jdn"] <= jdn <= d["end_jdn"]),
            demographics[-1] if demographics else None,
        )

        vassals = []
        if slug == "timurid-empire" and "shirvan" in by_slug:
            for st in by_slug["shirvan"]:
                if st.get("sovereign_slug") == slug and st["start_jdn"] <= jdn <= st["end_jdn"]:
                    vp = next((p for p in data["polities"] if p["slug"] == "shirvan"), None)
                    if vp:
                        vassals.append({"slug": vp["slug"], "name_uz": vp["name_uz"], "name_en": vp["name_en"]})

        sovereign_info = None
        if active_territory and active_territory.get("sovereign_slug"):
            sp = next(
                (p for p in data["polities"] if p["slug"] == active_territory["sovereign_slug"]),
                None,
            )
            if sp:
                sovereign_info = {"slug": sp["slug"], "name_uz": sp["name_uz"], "name_en": sp["name_en"]}

        related_events = [
            m for m in data["military_events"] if slug in m.get("polity_slugs", [])
        ]

        citations_map = {c["short_code"]: c for c in data["citations"]}
        citation_codes = set(polity.get("citation_codes", ["CLIOPATRIA-2024"]))
        if active_territory and active_territory.get("citation_code"):
            citation_codes.add(active_territory["citation_code"])
        citations = [citations_map[code] for code in citation_codes if code in citations_map]

        area_series = [
            {
                "start_jdn": t["start_jdn"],
                "end_jdn": t["end_jdn"],
                "area_sq_km": t["area_sq_km"],
            }
            for t in territories[:12]
        ]

        return {
            "polity": polity,
            "active_territory": (
                {
                    "id": active_territory["id"],
                    "border_type": active_territory["border_type"],
                    "area_sq_km": active_territory["area_sq_km"],
                    "confidence": active_territory["confidence"],
                    "date_precision": active_territory.get("date_precision", "year"),
                    "start_jdn": active_territory["start_jdn"],
                    "end_jdn": active_territory["end_jdn"],
                }
                if active_territory
                else None
            ),
            "sovereign": sovereign_info,
            "vassals": vassals,
            "active_dynasty": active_dynasty,
            "active_ruler": active_ruler,
            "dynasties": dynasties,
            "rulers": sorted(rulers, key=lambda r: r["reign_start_jdn"]),
            "active_demographics": active_demo,
            "demographics_series": demographics,
            "area_series": area_series,
            "related_military_events": sorted(related_events, key=lambda e: e["start_jdn"]),
            "citations": citations,
        }

    def get_polity_rulers(self, slug: str) -> dict[str, Any]:
        """Chronological rulers: Curated catalog -> SQLite cache -> Wikidata SPARQL -> Wikipedia API."""
        if slug in CURATED_RULERS:
            return {"source": "curated", "rulers": CURATED_RULERS[slug]}

        with self._connect() as conn:
            row = conn.execute(
                "SELECT source, rulers_json FROM rulers_cache WHERE polity_slug = ? AND source != 'none'",
                (slug,),
            ).fetchone()
            if row:
                return {"source": row["source"], "rulers": json.loads(row["rulers_json"])}

        data = self.get_atlas_data()
        polity = next((p for p in data["polities"] if p["slug"] == slug), None)
        if not polity:
            return {"source": "none", "rulers": []}

        from_y = int(polity.get("from_year", -3000))
        to_y = int(polity.get("to_year", 2026))

        wd_rulers = fetch_wikidata_rulers(
            polity.get("wikidata_qid", ""),
            slug,
            from_y,
            to_y,
        )
        source = "wikidata"
        rulers = wd_rulers

        if len(rulers) < 2:
            wiki_title = polity.get("wikipedia") or polity.get("name_en", "")
            wiki_rulers = fetch_wikipedia_rulers(wiki_title, slug, from_y, to_y)
            if len(wiki_rulers) > len(rulers):
                rulers = wiki_rulers
                source = "wikipedia"

        if rulers:
            with self._connect() as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO rulers_cache (polity_slug, source, rulers_json, fetched_at) VALUES (?, ?, ?, ?)",
                    (
                        slug,
                        source,
                        json.dumps(rulers, ensure_ascii=False),
                        datetime.now(timezone.utc).isoformat(),
                    ),
                )
                conn.commit()
            return {"source": source, "rulers": rulers}

        return {"source": "none", "rulers": []}

    def compute_spatial_diff(
        self, polity_slug: str, jdn_a: int, jdn_b: int
    ) -> dict[str, Any]:
        """Compute topological gained, lost, and retained MultiPolygons across real Cliopatria territories."""
        by_slug = self.get_territories_by_slug()
        candidates = by_slug.get(polity_slug, [])

        terr_a = [
            shape(t["geometry"])
            for t in candidates
            if t["start_jdn"] <= jdn_a <= t["end_jdn"]
        ]
        terr_b = [
            shape(t["geometry"])
            for t in candidates
            if t["start_jdn"] <= jdn_b <= t["end_jdn"]
        ]

        geom_a = unary_union(terr_a) if terr_a else GeometryCollection()
        geom_b = unary_union(terr_b) if terr_b else GeometryCollection()

        gained = geom_b.difference(geom_a) if not geom_b.is_empty else GeometryCollection()
        lost = geom_a.difference(geom_b) if not geom_a.is_empty else GeometryCollection()
        retained = (
            geom_a.intersection(geom_b)
            if (not geom_a.is_empty and not geom_b.is_empty)
            else GeometryCollection()
        )

        gained_geojson = ensure_multipolygon_geojson(gained)
        lost_geojson = ensure_multipolygon_geojson(lost)
        retained_geojson = ensure_multipolygon_geojson(retained)

        area_a = compute_equal_area_sq_km(mapping(geom_a)) if not geom_a.is_empty else 0.0
        area_b = compute_equal_area_sq_km(mapping(geom_b)) if not geom_b.is_empty else 0.0
        gained_km2 = compute_equal_area_sq_km(gained_geojson) if gained_geojson else 0.0
        lost_km2 = compute_equal_area_sq_km(lost_geojson) if lost_geojson else 0.0
        retained_km2 = compute_equal_area_sq_km(retained_geojson) if retained_geojson else 0.0

        features = []
        if retained_geojson:
            features.append(
                {
                    "type": "Feature",
                    "properties": {"diff_type": "retained", "area_sq_km": retained_km2},
                    "geometry": retained_geojson,
                }
            )
        if gained_geojson:
            features.append(
                {
                    "type": "Feature",
                    "properties": {"diff_type": "gained", "area_sq_km": gained_km2},
                    "geometry": gained_geojson,
                }
            )
        if lost_geojson:
            features.append(
                {
                    "type": "Feature",
                    "properties": {"diff_type": "lost", "area_sq_km": lost_km2},
                    "geometry": lost_geojson,
                }
            )

        data = self.get_atlas_data()
        demos = [d for d in data["demographics"] if d["polity_slug"] == polity_slug]
        pop_a = next((d["population_est"] for d in demos if d["start_jdn"] <= jdn_a <= d["end_jdn"]), None)
        pop_b = next((d["population_est"] for d in demos if d["start_jdn"] <= jdn_b <= d["end_jdn"]), None)

        return {
            "polity_slug": polity_slug,
            "jdn_a": jdn_a,
            "jdn_b": jdn_b,
            "area_a_sq_km": area_a,
            "area_b_sq_km": area_b,
            "net_delta_sq_km": round(area_b - area_a, 1),
            "gained_sq_km": gained_km2,
            "lost_sq_km": lost_km2,
            "retained_sq_km": retained_km2,
            "population_a": pop_a,
            "population_b": pop_b,
            "diff_geojson": {"type": "FeatureCollection", "features": features},
        }

    def upsert_admin_territory(self, payload: dict[str, Any]) -> dict[str, Any]:
        overrides = self._load_overrides()

        geom_obj = shape(payload["geometry"])
        clean_geom = ensure_multipolygon_geojson(geom_obj)
        if not clean_geom:
            raise ValueError("Invalid Polygon/MultiPolygon geometry.")

        area_km2 = compute_equal_area_sq_km(clean_geom)
        rep_pt = shape(clean_geom).representative_point()

        data = self.get_atlas_data()
        existing_polity = next((p for p in data["polities"] if p["slug"] == payload["polity_slug"]), None)
        if not existing_polity:
            new_polity = {
                "slug": payload["polity_slug"],
                "name_uz": payload.get("name_uz") or payload["polity_slug"],
                "name_en": payload.get("name_en") or payload["polity_slug"],
                "entity_type": payload.get("entity_type", "empire"),
                "founded_jdn": payload["start_jdn"],
                "dissolved_jdn": payload["end_jdn"],
                "color_hex": payload.get("color_hex", "#2563eb"),
                "capital_uz": "",
                "capital_en": "",
                "wikidata_qid": "",
                "summary_uz": "Admin GIS Kurator paneli orqali kiritilgan davlat.",
                "summary_en": "Curated historical polity added via Admin GIS Editor.",
                "citation_codes": [payload["citation_short_code"]],
            }
            overrides["polities"] = [
                p for p in overrides["polities"] if p["slug"] != new_polity["slug"]
            ] + [new_polity]

        citation_entry = {
            "short_code": payload["citation_short_code"],
            "title": payload["citation_title"],
            "authors": "ChronoAtlas GIS Curators",
            "publication_year": 2026,
            "url_or_doi": "",
        }
        overrides["citations"] = [
            c for c in overrides["citations"] if c["short_code"] != citation_entry["short_code"]
        ] + [citation_entry]

        terr_id = payload.get("territory_id") or f"ovr-{uuid.uuid4().hex[:10]}"
        territory_record = {
            "id": terr_id,
            "polity_slug": payload["polity_slug"],
            "sovereign_slug": payload.get("sovereign_slug") or None,
            "start_jdn": payload["start_jdn"],
            "end_jdn": payload["end_jdn"],
            "date_precision": payload.get("date_precision", "year"),
            "border_type": payload.get("border_type", "fixed"),
            "area_sq_km": area_km2,
            "confidence": payload.get("confidence", "high"),
            "is_manual_override": True,
            "citation_code": payload["citation_short_code"],
            "label_point": [round(rep_pt.x, 3), round(rep_pt.y, 3)],
            "geometry": clean_geom,
        }
        overrides["territories"] = [
            t for t in overrides["territories"] if t["id"] != terr_id
        ] + [territory_record]

        OVERRIDES_PATH.write_text(
            json.dumps(overrides, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        self._atlas_cache = None
        return territory_record

    # ---------------- Workspace Bookmarks, Notes & Feedback ----------------

    def list_bookmarks(self, user_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC",
                (user_id,),
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "title": r["title"],
                    "primary_jdn": r["primary_jdn"],
                    "compare_jdn": r["compare_jdn"],
                    "compare_mode": r["compare_mode"],
                    "active_layers": json.loads(r["active_layers_json"]),
                    "camera_state": json.loads(r["camera_state_json"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]

    def create_bookmark(self, user_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        bm_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO bookmarks (id, user_id, title, primary_jdn, compare_jdn, compare_mode, active_layers_json, camera_state_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    bm_id,
                    user_id,
                    payload["title"],
                    payload["primary_jdn"],
                    payload.get("compare_jdn"),
                    payload.get("compare_mode", "none"),
                    json.dumps(payload.get("active_layers", ["polities"])),
                    json.dumps(payload["camera_state"]),
                    now,
                ),
            )
            conn.commit()
        return {"id": bm_id, **payload, "created_at": now}

    def delete_bookmark(self, user_id: str, bookmark_id: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "DELETE FROM bookmarks WHERE id = ? AND user_id = ?", (bookmark_id, user_id)
            )
            conn.commit()

    def list_notes(self, user_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM research_notes WHERE user_id = ? ORDER BY created_at DESC",
                (user_id,),
            ).fetchall()
            return [dict(r) for r in rows]

    def create_note(self, user_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        note_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO research_notes (id, user_id, title, body, target_jdn, lng, lat, polity_slug, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    note_id,
                    user_id,
                    payload["title"],
                    payload["body"],
                    payload["target_jdn"],
                    payload["lng"],
                    payload["lat"],
                    payload.get("polity_slug"),
                    now,
                ),
            )
            conn.commit()
        return {"id": note_id, "user_id": user_id, **payload, "created_at": now}

    def delete_note(self, user_id: str, note_id: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "DELETE FROM research_notes WHERE id = ? AND user_id = ?", (note_id, user_id)
            )
            conn.commit()

    def list_feedback(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM feedback_tickets ORDER BY created_at DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def create_feedback(self, user: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
        fb_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO feedback_tickets (id, user_id, user_email, target_jdn, polity_slug, lng, lat, issue_description, suggested_citation, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
                """,
                (
                    fb_id,
                    user["id"],
                    user["email"],
                    payload["target_jdn"],
                    payload.get("polity_slug"),
                    payload.get("lng"),
                    payload.get("lat"),
                    payload["issue_description"],
                    payload.get("suggested_citation", ""),
                    now,
                ),
            )
            conn.commit()
        return {
            "id": fb_id,
            "user_email": user["email"],
            "status": "open",
            **payload,
            "created_at": now,
        }

    def update_feedback_status(self, ticket_id: str, status_val: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE feedback_tickets SET status = ? WHERE id = ?", (status_val, ticket_id)
            )
            conn.commit()

    # ---------------- Quiz 1v1 High-Score Records ----------------

    def get_quiz_records(self, user_id: str) -> dict[str, dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT region_id, best_score, best_player_name, updated_at FROM quiz_records WHERE user_id = ?",
                (user_id,),
            ).fetchall()
            return {
                r["region_id"]: {
                    "best_score": r["best_score"],
                    "best_player_name": r["best_player_name"],
                    "updated_at": r["updated_at"],
                }
                for r in rows
            }

    def upsert_quiz_record(
        self, user_id: str, region_id: str, score: int, player_name: str
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT id, best_score, best_player_name, updated_at FROM quiz_records WHERE user_id = ? AND region_id = ?",
                (user_id, region_id),
            ).fetchone()
            if existing and existing["best_score"] >= score:
                return {
                    "region_id": region_id,
                    "best_score": existing["best_score"],
                    "best_player_name": existing["best_player_name"],
                    "updated_at": existing["updated_at"],
                    "is_new_record": False,
                }

            rec_id = existing["id"] if existing else str(uuid.uuid4())
            conn.execute(
                """
                INSERT INTO quiz_records (id, user_id, region_id, best_score, best_player_name, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, region_id) DO UPDATE SET
                    best_score = excluded.best_score,
                    best_player_name = excluded.best_player_name,
                    updated_at = excluded.updated_at
                """,
                (rec_id, user_id, region_id, score, player_name.strip(), now),
            )
            conn.commit()
        return {
            "region_id": region_id,
            "best_score": score,
            "best_player_name": player_name.strip(),
            "updated_at": now,
            "is_new_record": True,
        }

    # ---------------- Self-Paced Quiz Assignments ----------------

    @staticmethod
    def _parse_utc_iso(ts_val: str | None) -> datetime | None:
        if not ts_val:
            return None
        try:
            dt = datetime.fromisoformat(ts_val.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt
        except Exception:
            return None

    @staticmethod
    def _is_deadline_expired(deadline_at: str | None) -> bool:
        dt = PlatformStore._parse_utc_iso(deadline_at)
        if not dt:
            return False
        return datetime.now(timezone.utc) > dt

    def finalize_stale_attempts(
        self,
        assignment_id: str | None = None,
        inactivity_seconds: int = 900,
        force: bool = False,
        min_interval_seconds: float = 30.0,
    ) -> int:
        """Auto-finalize in_progress/paused attempts when closed, expired, or inactive >= 15 min."""
        if not force:
            cache_key = assignment_id or "__all__"
            now_mono = time.monotonic()
            with self._stale_sweep_lock:
                last_run = self._last_stale_sweep.get(cache_key, 0.0)
                if now_mono - last_run < min_interval_seconds:
                    return 0
                self._last_stale_sweep[cache_key] = now_mono

        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        updates: list[tuple[str, str, str]] = []

        with self._connect() as conn:
            sql = (
                "SELECT att.id, att.started_at, att.last_activity_at, "
                "a.is_closed, a.deadline_at "
                "FROM quiz_assignment_attempts att "
                "JOIN quiz_assignments a ON a.id = att.assignment_id "
                "WHERE att.status IN ('in_progress', 'paused')"
            )
            params: tuple[Any, ...] = ()
            if assignment_id:
                sql += " AND att.assignment_id = ?"
                params = (assignment_id,)
            rows = conn.execute(sql, params).fetchall()

            for r in rows:
                reason = ""
                if r["is_closed"]:
                    reason = "closed"
                elif self._is_deadline_expired(r["deadline_at"]):
                    reason = "expired"
                else:
                    last_dt = self._parse_utc_iso(r["last_activity_at"] or r["started_at"])
                    if last_dt and (now_dt - last_dt).total_seconds() >= inactivity_seconds:
                        reason = "abandoned"

                if reason:
                    updates.append((reason, now_iso, r["id"]))

            if updates:
                conn.executemany(
                    """
                    UPDATE quiz_assignment_attempts
                    SET status = 'completed',
                        completion_reason = ?,
                        paused_remaining_seconds = NULL,
                        paused_at = NULL,
                        completed_at = ?,
                        last_activity_at = COALESCE(last_activity_at, ?)
                    WHERE id = ? AND status IN ('in_progress', 'paused')
                    """,
                    [(reason, now_iso, now_iso, aid) for (reason, now_iso, aid) in updates],
                )
                conn.commit()
        return len(updates)

    def _serialize_assignment(self, row: sqlite3.Row, conn: sqlite3.Connection) -> dict[str, Any]:
        stats = conn.execute(
            """
            SELECT
                COUNT(*) AS attempt_count,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
                AVG(CASE WHEN status = 'completed' AND total_questions > 0
                    THEN (CAST(correct_count AS REAL) / total_questions) * 100.0
                    ELSE NULL END) AS avg_acc
            FROM quiz_assignment_attempts
            WHERE assignment_id = ?
            """,
            (row["id"],),
        ).fetchone()
        return {
            "id": row["id"],
            "code": row["code"],
            "creator_user_id": row["creator_user_id"],
            "title": row["title"],
            "region_id": row["region_id"],
            "subregion_id": row["subregion_id"],
            "answer_mode": row["answer_mode"],
            "question_count": row["question_count"],
            "time_limit": row["time_limit"],
            "max_attempts": row["max_attempts"],
            "deadline_at": row["deadline_at"],
            "is_closed": bool(row["is_closed"]),
            "is_expired": self._is_deadline_expired(row["deadline_at"]),
            "created_at": row["created_at"],
            "attempt_count": int(stats["attempt_count"] or 0),
            "completed_count": int(stats["completed_count"] or 0),
            "avg_accuracy": round(float(stats["avg_acc"]), 1) if stats["avg_acc"] is not None else 0.0,
        }

    def create_quiz_assignment(
        self,
        creator_user_id: str,
        title: str,
        region_id: str,
        subregion_id: str,
        answer_mode: str,
        question_count: int,
        time_limit: int,
        max_attempts: int,
        deadline_at: str | None,
    ) -> dict[str, Any]:
        import random

        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        aid = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        clean_deadline = deadline_at.strip() if deadline_at and deadline_at.strip() else None

        with self._connect() as conn:
            code = "".join(random.choice(alphabet) for _ in range(8))
            while conn.execute(
                "SELECT 1 FROM quiz_assignments WHERE code = ?", (code,)
            ).fetchone():
                code = "".join(random.choice(alphabet) for _ in range(8))

            conn.execute(
                """
                INSERT INTO quiz_assignments (
                    id, code, creator_user_id, title, region_id, subregion_id,
                    answer_mode, question_count, time_limit, max_attempts,
                    deadline_at, is_closed, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    aid,
                    code,
                    creator_user_id,
                    title.strip(),
                    region_id,
                    subregion_id,
                    answer_mode,
                    question_count,
                    time_limit,
                    max_attempts,
                    clean_deadline,
                    now,
                ),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM quiz_assignments WHERE id = ?", (aid,)
            ).fetchone()
            return self._serialize_assignment(row, conn)

    def list_quiz_assignments(self, user_id: str, is_admin: bool = False) -> list[dict[str, Any]]:
        self.finalize_stale_attempts(force=True)
        with self._connect() as conn:
            if is_admin:
                rows = conn.execute(
                    "SELECT * FROM quiz_assignments ORDER BY created_at DESC"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM quiz_assignments WHERE creator_user_id = ? ORDER BY created_at DESC",
                    (user_id,),
                ).fetchall()
            return [self._serialize_assignment(r, conn) for r in rows]

    def get_quiz_assignment_by_id(self, assignment_id: str) -> dict[str, Any] | None:
        self.finalize_stale_attempts(assignment_id=assignment_id)
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM quiz_assignments WHERE id = ?", (assignment_id,)
            ).fetchone()
            return self._serialize_assignment(row, conn) if row else None

    def get_quiz_assignment_by_code(self, code: str) -> dict[str, Any] | None:
        clean = code.strip().upper()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id FROM quiz_assignments WHERE code = ?", (clean,)
            ).fetchone()
            if not row:
                row = conn.execute(
                    "SELECT id FROM quiz_assignments WHERE UPPER(code) = ?", (clean,)
                ).fetchone()
            if not row:
                return None
            aid = row["id"]
        self.finalize_stale_attempts(assignment_id=aid)
        with self._connect() as conn:
            full = conn.execute(
                "SELECT * FROM quiz_assignments WHERE id = ?", (aid,)
            ).fetchone()
            return self._serialize_assignment(full, conn) if full else None

    def set_quiz_assignment_closed(
        self, assignment_id: str, is_closed: bool
    ) -> dict[str, Any] | None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE quiz_assignments SET is_closed = ? WHERE id = ?",
                (1 if is_closed else 0, assignment_id),
            )
            conn.commit()
        if is_closed:
            self.finalize_stale_attempts(assignment_id=assignment_id, force=True)
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM quiz_assignments WHERE id = ?", (assignment_id,)
            ).fetchone()
            return self._serialize_assignment(row, conn) if row else None

    def delete_quiz_assignment(self, assignment_id: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "DELETE FROM quiz_assignment_attempts WHERE assignment_id = ?",
                (assignment_id,),
            )
            conn.execute("DELETE FROM quiz_assignments WHERE id = ?", (assignment_id,))
            conn.commit()

    def list_assignment_attempts(
        self,
        assignment_id: str,
        completed_only: bool = False,
        include_answers: bool = False,
    ) -> list[dict[str, Any]]:
        self.finalize_stale_attempts(assignment_id=assignment_id, force=True)
        with self._connect() as conn:
            sql = (
                "SELECT id, assignment_id, student_name, student_class, student_key, "
                "answers_json, current_index, total_questions, score, correct_count, "
                "streak, best_streak, status, completion_reason, last_activity_at, "
                "started_at, completed_at "
                "FROM quiz_assignment_attempts WHERE assignment_id = ? "
            )
            if completed_only:
                sql += "AND status = 'completed' "
            sql += "ORDER BY score DESC, correct_count DESC, COALESCE(completed_at, started_at) ASC"
            rows = conn.execute(sql, (assignment_id,)).fetchall()
            out: list[dict[str, Any]] = []
            for idx, r in enumerate(rows):
                tq = r["total_questions"] or 0
                acc = round((r["correct_count"] / tq) * 100.0, 1) if tq else 0.0
                parsed_answers = json.loads(r["answers_json"] or "[]")
                row_dict: dict[str, Any] = {
                    "rank": idx + 1,
                    "attempt_id": r["id"],
                    "student_name": r["student_name"],
                    "student_class": r["student_class"],
                    "score": r["score"],
                    "correct_count": r["correct_count"],
                    "answered_count": len(parsed_answers),
                    "total_questions": tq,
                    "accuracy": acc,
                    "best_streak": r["best_streak"],
                    "status": r["status"],
                    "completion_reason": r["completion_reason"] or "",
                    "last_activity_at": r["last_activity_at"] or r["started_at"],
                    "started_at": r["started_at"],
                    "completed_at": r["completed_at"],
                }
                if include_answers:
                    row_dict["answers"] = parsed_answers
                out.append(row_dict)
            return out

    def count_student_completed_attempts(self, assignment_id: str, student_key: str) -> int:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM quiz_assignment_attempts "
                "WHERE assignment_id = ? AND student_key = ? AND status = 'completed'",
                (assignment_id, student_key),
            ).fetchone()
            return int(row["cnt"] or 0)

    def find_in_progress_attempt(self, assignment_id: str, student_key: str) -> dict[str, Any] | None:
        self.finalize_stale_attempts(assignment_id=assignment_id)
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM quiz_assignment_attempts "
                "WHERE assignment_id = ? AND student_key = ? AND status IN ('in_progress', 'paused') "
                "ORDER BY started_at DESC LIMIT 1",
                (assignment_id, student_key),
            ).fetchone()
            return dict(row) if row else None

    def get_assignment_attempt(self, attempt_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT assignment_id FROM quiz_assignment_attempts WHERE id = ?", (attempt_id,)
            ).fetchone()
            if not row:
                return None
            aid = row["assignment_id"]
        self.finalize_stale_attempts(assignment_id=aid)
        with self._connect() as conn:
            full = conn.execute(
                "SELECT * FROM quiz_assignment_attempts WHERE id = ?", (attempt_id,)
            ).fetchone()
            return dict(full) if full else None

    def create_assignment_attempt(
        self,
        assignment_id: str,
        student_name: str,
        student_class: str,
        student_key: str,
        questions: list[dict[str, Any]],
        started_ts: float,
    ) -> dict[str, Any]:
        att_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO quiz_assignment_attempts (
                    id, assignment_id, student_name, student_class, student_key,
                    questions_json, answers_json, current_index, total_questions,
                    score, correct_count, streak, best_streak, question_started_at,
                    paused_remaining_seconds, paused_at, last_activity_at,
                    completion_reason, status, started_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, '[]', 0, ?, 0, 0, 0, 0, ?, NULL, NULL, ?, '', 'in_progress', ?, NULL)
                """,
                (
                    att_id,
                    assignment_id,
                    student_name.strip(),
                    student_class.strip(),
                    student_key,
                    json.dumps(questions, ensure_ascii=False),
                    len(questions),
                    started_ts,
                    now,
                    now,
                ),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM quiz_assignment_attempts WHERE id = ?", (att_id,)
            ).fetchone()
            return dict(row)

    def update_assignment_attempt(
        self,
        attempt_id: str,
        answers: list[dict[str, Any]],
        current_index: int,
        score: int,
        correct_count: int,
        streak: int,
        best_streak: int,
        question_started_at: float,
        status_val: str,
        completed_at: str | None = None,
        completion_reason: str = "",
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE quiz_assignment_attempts
                SET answers_json = ?,
                    current_index = ?,
                    score = ?,
                    correct_count = ?,
                    streak = ?,
                    best_streak = ?,
                    question_started_at = ?,
                    paused_remaining_seconds = NULL,
                    paused_at = NULL,
                    last_activity_at = ?,
                    completion_reason = ?,
                    status = ?,
                    completed_at = ?
                WHERE id = ?
                """,
                (
                    json.dumps(answers, ensure_ascii=False),
                    current_index,
                    score,
                    correct_count,
                    streak,
                    best_streak,
                    question_started_at,
                    now,
                    completion_reason,
                    status_val,
                    completed_at,
                    attempt_id,
                ),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM quiz_assignment_attempts WHERE id = ?", (attempt_id,)
            ).fetchone()
            return dict(row)

    def pause_assignment_attempt(
        self, attempt_id: str, remaining_seconds: float | None
    ) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE quiz_assignment_attempts
                SET status = 'paused',
                    paused_remaining_seconds = COALESCE(?, paused_remaining_seconds),
                    paused_at = COALESCE(paused_at, ?),
                    last_activity_at = ?
                WHERE id = ? AND status IN ('in_progress', 'paused')
                """,
                (remaining_seconds, now, now, attempt_id),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM quiz_assignment_attempts WHERE id = ?", (attempt_id,)
            ).fetchone()
            return dict(row) if row else None

    def resume_assignment_attempt(
        self, attempt_id: str, new_question_started_at: float
    ) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE quiz_assignment_attempts
                SET status = 'in_progress',
                    paused_remaining_seconds = NULL,
                    paused_at = NULL,
                    question_started_at = ?,
                    last_activity_at = ?
                WHERE id = ? AND status = 'paused'
                """,
                (new_question_started_at, now, attempt_id),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM quiz_assignment_attempts WHERE id = ?", (attempt_id,)
            ).fetchone()
            return dict(row) if row else None

    def finish_assignment_attempt(
        self, attempt_id: str, reason: str
    ) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE quiz_assignment_attempts
                SET status = 'completed',
                    completion_reason = ?,
                    paused_remaining_seconds = NULL,
                    paused_at = NULL,
                    completed_at = COALESCE(completed_at, ?),
                    last_activity_at = ?
                WHERE id = ? AND status IN ('in_progress', 'paused')
                """,
                (reason, now, now, attempt_id),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM quiz_assignment_attempts WHERE id = ?", (attempt_id,)
            ).fetchone()
            return dict(row) if row else None

    def touch_assignment_attempt(self, attempt_id: str) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                "UPDATE quiz_assignment_attempts SET last_activity_at = ? "
                "WHERE id = ? AND status = 'in_progress'",
                (now, attempt_id),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM quiz_assignment_attempts WHERE id = ?", (attempt_id,)
            ).fetchone()
            return dict(row) if row else None

    def delete_assignment_attempt(self, assignment_id: str, attempt_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM quiz_assignment_attempts WHERE id = ? AND assignment_id = ?",
                (attempt_id, assignment_id),
            )
            conn.commit()
            return cur.rowcount > 0


    @staticmethod
    def _default_pro_access_config(now_dt: datetime | None = None) -> dict[str, Any]:
        base = now_dt or datetime.now(timezone.utc)
        return {
            "free_pro_enabled": True,
            "free_pro_until": (base + timedelta(days=3)).isoformat(),
            "promo_title_uz": "3 kunlik bepul Pro kirish ochiq!",
            "promo_title_en": "3-Day Free Pro Access Open!",
            "contact": {
                "telegram_handle": "@chronoatlas_admin",
                "telegram_url": "https://t.me/chronoatlas_admin",
                "phone": "+998 90 123 45 67",
                "email": "info@tarixiy-xarita.uz",
                "channel_handle": "@chronoatlas_uz",
                "channel_url": "https://t.me/chronoatlas_uz",
            },
        }

    @staticmethod
    def _normalize_tg_url(handle: str, explicit_url: str | None) -> str:
        raw_url = (explicit_url or "").strip()
        if raw_url:
            return raw_url
        clean = handle.strip().lstrip("@")
        return f"https://t.me/{clean}" if clean else "https://t.me/chronoatlas_admin"

    def get_pro_access_config(self) -> dict[str, Any]:
        now_mono = time.monotonic()
        cached = self._pro_access_cache
        if cached is not None and (now_mono - cached[0]) < 5.0:
            return cached[1]
        with self._connect() as conn:
            row = conn.execute(
                "SELECT value_json FROM platform_settings WHERE key = 'pro_access_config'"
            ).fetchone()
        if row:
            try:
                parsed = json.loads(row["value_json"])
                if isinstance(parsed, dict):
                    default_cfg = self._default_pro_access_config()
                    merged = {**default_cfg, **parsed}
                    merged["contact"] = {
                        **default_cfg["contact"],
                        **(parsed.get("contact") if isinstance(parsed.get("contact"), dict) else {}),
                    }
                    self._pro_access_cache = (now_mono, merged)
                    return merged
            except Exception:
                pass
        fallback = self._default_pro_access_config()
        self._pro_access_cache = (now_mono, fallback)
        return fallback

    def get_public_pro_access_status(self, include_contact: bool = False) -> dict[str, Any]:
        cfg = self.get_pro_access_config()
        now = datetime.now(timezone.utc)
        enabled = bool(cfg.get("free_pro_enabled", False))
        until_str = cfg.get("free_pro_until")
        until_dt = self._parse_utc_iso(until_str) if isinstance(until_str, str) else None
        remaining_seconds = 0
        if enabled and until_dt is not None:
            remaining_seconds = max(0, int((until_dt - now).total_seconds()))
        free_pro_active = bool(enabled and remaining_seconds > 0)
        return {
            "free_pro_enabled": enabled,
            "free_pro_active": free_pro_active,
            "free_pro_until": until_dt.isoformat() if until_dt is not None else until_str,
            "remaining_seconds": remaining_seconds if free_pro_active else 0,
            "server_now": now.isoformat(),
            "promo_title_uz": str(cfg.get("promo_title_uz") or "3 kunlik bepul Pro kirish ochiq!"),
            "promo_title_en": str(cfg.get("promo_title_en") or "3-Day Free Pro Access Open!"),
            "contact": cfg.get("contact") if (include_contact or not free_pro_active) else None,
        }

    def is_free_pro_active(self) -> bool:
        return bool(self.get_public_pro_access_status(include_contact=False)["free_pro_active"])

    def update_pro_access_config(self, updates: dict[str, Any]) -> dict[str, Any]:
        cfg = dict(self.get_pro_access_config())
        cfg["contact"] = dict(cfg.get("contact") or {})
        now = datetime.now(timezone.utc)

        grant_days = updates.get("grant_days")
        extend_hours = updates.get("extend_hours")
        if grant_days is not None and float(grant_days) > 0:
            cfg["free_pro_enabled"] = True
            cfg["free_pro_until"] = (now + timedelta(days=float(grant_days))).isoformat()
        elif extend_hours is not None and float(extend_hours) > 0:
            cur_dt = self._parse_utc_iso(cfg.get("free_pro_until"))
            base_dt = cur_dt if (cur_dt is not None and cur_dt > now) else now
            cfg["free_pro_enabled"] = True
            cfg["free_pro_until"] = (base_dt + timedelta(hours=float(extend_hours))).isoformat()
        else:
            if "free_pro_enabled" in updates and updates["free_pro_enabled"] is not None:
                cfg["free_pro_enabled"] = bool(updates["free_pro_enabled"])
            if "free_pro_until" in updates:
                raw_until = updates["free_pro_until"]
                if raw_until in (None, ""):
                    cfg["free_pro_until"] = None
                else:
                    parsed_dt = self._parse_utc_iso(str(raw_until))
                    if parsed_dt is None:
                        raise ValueError("Noto'g'ri sana formati (ISO-8601 kutiladi).")
                    cfg["free_pro_until"] = parsed_dt.isoformat()

        if updates.get("promo_title_uz"):
            cfg["promo_title_uz"] = str(updates["promo_title_uz"]).strip()
        if updates.get("promo_title_en"):
            cfg["promo_title_en"] = str(updates["promo_title_en"]).strip()

        raw_contact = updates.get("contact")
        if isinstance(raw_contact, dict):
            contact = dict(cfg["contact"])
            for k in ("telegram_handle", "telegram_url", "phone", "email", "channel_handle", "channel_url"):
                if k in raw_contact and raw_contact[k] is not None:
                    contact[k] = str(raw_contact[k]).strip()
            if "telegram_handle" in raw_contact and not (raw_contact.get("telegram_url") or "").strip():
                contact["telegram_url"] = self._normalize_tg_url(contact.get("telegram_handle", ""), None)
            if "channel_handle" in raw_contact and not (raw_contact.get("channel_url") or "").strip():
                contact["channel_url"] = self._normalize_tg_url(contact.get("channel_handle", ""), None)
            cfg["contact"] = contact

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO platform_settings (key, value_json, updated_at)
                VALUES ('pro_access_config', ?, ?)
                ON CONFLICT(key) DO UPDATE SET
                    value_json = excluded.value_json,
                    updated_at = excluded.updated_at
                """,
                (json.dumps(cfg, ensure_ascii=False), now.isoformat()),
            )
            conn.commit()
        self._pro_access_cache = None
        return self.get_public_pro_access_status(include_contact=True)


store = PlatformStore()
