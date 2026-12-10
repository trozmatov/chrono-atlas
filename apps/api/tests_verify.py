"""End-to-end verification tests for ChronoAtlas JDN engine, Closed Auth, Spatial Diff, and GIS APIs."""
from __future__ import annotations

import asyncio
from typing import Any

from app.core.jdn import HistoricalDate, date_to_jdn, jdn_to_date
from app.main import (
    admin_list_feedback,
    compute_territorial_diff,
    create_bookmark,
    get_atlas_bundle,
    get_polity_details,
    health_check,
    login,
    submit_feedback,
)
from app.schemas import BookmarkCreateRequest, FeedbackCreateRequest, LoginRequest


def verify_jdn_engine() -> None:
    sample_dates = [
        (-3000, 1, 1),
        (-1274, 5, 1),
        (-1, 12, 31),
        (1, 1, 1),
        (751, 7, 1),
        (1370, 4, 9),
        (1402, 7, 20),
        (1991, 8, 31),
        (2026, 12, 10),
    ]
    prev_jdn = -10**9
    for y, m, d in sample_dates:
        jdn = date_to_jdn(y, m, d)
        assert jdn > prev_jdn, f"JDN must strictly increase: {(y, m, d)} -> {jdn}"
        prev_jdn = jdn
        rt = jdn_to_date(jdn)
        assert (rt.year, rt.month, rt.day) == (y, m, d), f"Roundtrip mismatch for {(y, m, d)}: {rt}"

    # Ensure Dec 31, 1 BCE is immediately followed by Jan 1, 1 CE (1 day apart, no Year 0!)
    assert date_to_jdn(1, 1, 1) - date_to_jdn(-1, 12, 31) == 1
    assert HistoricalDate(-480, 1, 1).format_label("uz") == "mil. avv. 480-yil"


def verify_api_flows() -> None:
    health = health_check()
    assert health["status"] == "ok"

    # Login as Admin & Researcher
    admin_auth = login(LoginRequest(email="admin@chronoatlas.org", password="ChronoAdmin2026!"))
    res_auth = login(LoginRequest(email="researcher@chronoatlas.org", password="Research2026!"))
    assert admin_auth["user"]["role"] == "admin"
    assert res_auth["user"]["role"] == "researcher"

    bundle: dict[str, Any] = get_atlas_bundle(res_auth["user"])
    assert len(bundle["polities_meta"]) >= 1500
    assert len(bundle["territories"]["features"]) >= 1400

    # Inspector at Battle of Ankara (20 July 1402)
    jdn_1402 = date_to_jdn(1402, 7, 20)
    inspector = get_polity_details("timurid-empire", jdn=jdn_1402, _user=res_auth["user"])
    assert inspector["active_ruler"]["name_uz"] == "Amir Temur Ko'ragon"
    assert inspector["active_territory"]["area_sq_km"] > 4_000_000

    # Topological Spatial Diff: Timurid Empire 1378 vs 1402 (real Cliopatria polygons!)
    jdn_1378 = date_to_jdn(1378, 5, 1)
    diff = compute_territorial_diff(
        polity_slug="timurid-empire",
        jdn_a=jdn_1378,
        jdn_b=jdn_1402,
        _user=res_auth["user"],
    )
    assert diff["gained_sq_km"] > 3_500_000
    assert diff["retained_sq_km"] > 500_000
    assert len(diff["diff_geojson"]["features"]) >= 2

    # Workspace Bookmark & Feedback Ticket
    bm = create_bookmark(
        BookmarkCreateRequest(
            title="Test Timurid Diff 1370-1402",
            primary_jdn=jdn_1402,
            compare_jdn=jdn_1378,
            compare_mode="diff",
            active_layers=["polities", "trade"],
            camera_state={"lng": 66.9, "lat": 39.6, "zoom": 3.5},
        ),
        user=res_auth["user"],
    )
    assert bm["bookmark"]["title"] == "Test Timurid Diff 1370-1402"

    fb = submit_feedback(
        FeedbackCreateRequest(
            target_jdn=jdn_1402,
            polity_slug="timurid-empire",
            issue_description="Check western Anatolian frontier post-Ankara.",
            suggested_citation="Bregel 2003, Map 22",
        ),
        user=res_auth["user"],
    )
    assert fb["ticket"]["status"] == "open"
    admin_tickets = admin_list_feedback(_admin=admin_auth["user"])
    assert len(admin_tickets["tickets"]) >= 1


if __name__ == "__main__":
    verify_jdn_engine()
    verify_api_flows()
    print("ALL BACKEND & GIS TESTS PASSED!")
