"""Automated tests for ChronoAtlas Interactive Map Quiz (Catalog, 1v1 Records, Kahoot WebSockets & Anti-Cheat)."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services.quiz_engine import build_assignment_questions, load_quiz_catalog, quiz_manager
from app.services.spatial_store import store


def test_catalog_integrity() -> None:
    cat = load_quiz_catalog()
    regions = {r["id"]: r for r in cat["regions"]}
    assert len(regions) == 10, f"Expected 10 regions, got {len(regions)}"
    for expected in [
        "uzbekistan",
        "world",
        "asia",
        "europe",
        "africa",
        "north_america",
        "south_america",
        "oceania",
        "historical",
        "alliances",
    ]:
        assert expected in regions, f"Missing region {expected}"

    uzb_items = [x for x in cat["items"] if x["region"] == "uzbekistan"]
    assert len(uzb_items) == 14, f"Expected 14 UZB regions, got {len(uzb_items)}"
    for item in uzb_items:
        assert item["capital_uz"], f"Missing capital for {item['id']}"
        assert item["hint_uz"], f"Missing hint for {item['id']}"

    world_items = [
        x for x in cat["items"] if x["region"] not in ("uzbekistan", "historical", "alliances")
    ]
    assert len(world_items) >= 190, f"Expected >=190 countries, got {len(world_items)}"
    hist_items = [x for x in cat["items"] if x["region"] == "historical"]
    assert len(hist_items) >= 40, f"Expected >=40 historical items, got {len(hist_items)}"

    al_subregions = {s["id"]: s for s in regions["alliances"]["subregions"]}
    assert len(al_subregions) == 18, f"Expected 18 alliance subregions, got {len(al_subregions)}"
    for sub_id in (
        "mixed_riddles",
        "non_member_odd_one",
        "eu",
        "nato",
        "warsaw-pact",
        "ots",
        "sco",
        "brics",
    ):
        assert sub_id in al_subregions, f"Missing alliance subregion {sub_id}"

    riddle_items = [
        x for x in cat["items"] if x["region"] == "alliances" and x["subregion"] == "mixed_riddles"
    ]
    assert len(riddle_items) == 30, f"Expected 30 alliance riddles, got {len(riddle_items)}"
    assert len({x["id"] for x in riddle_items}) == 30, "All 30 alliance riddles must use unique ISOs"
    for rit in riddle_items:
        assert rit.get("reveal_name_uz"), f"Missing reveal_name_uz for riddle {rit['id']}"

    odd_items = [
        x
        for x in cat["items"]
        if x["region"] == "alliances" and x["subregion"] == "non_member_odd_one"
    ]
    assert len(odd_items) == 24, f"Expected 24 odd-one items, got {len(odd_items)}"
    assert len({x["id"] for x in odd_items}) == 24, "All 24 odd-one items must use unique ISOs"
    for oit in odd_items:
        dids = oit.get("distractor_ids") or []
        assert len(dids) >= 3, f"Need >=3 alliance member distractors for {oit['id']}"
        assert oit["id"] not in dids, f"Target {oit['id']} leaked into distractor_ids"


def test_quiz_records_and_websocket_lifecycle() -> None:
    client = TestClient(app)

    # 1. Authenticate as teacher/admin
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@chronoatlas.org", "password": "ChronoAdmin2026!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    auth_headers = {"Authorization": f"Bearer {token}"}

    # 2. 1v1 Records persistence (only higher score wins)
    r1 = client.post(
        "/api/quiz/records",
        headers=auth_headers,
        json={
            "region_id": "uzbekistan",
            "subregion_id": "all",
            "score": 800,
            "player_name": "Ali",
            "question_count": 10,
        },
    )
    assert r1.status_code == 200
    assert r1.json()["record"]["best_score"] == 800

    r2 = client.post(
        "/api/quiz/records",
        headers=auth_headers,
        json={
            "region_id": "uzbekistan",
            "subregion_id": "all",
            "score": 500,
            "player_name": "Vali",
            "question_count": 10,
        },
    )
    assert r2.status_code == 200
    assert r2.json()["record"]["best_score"] == 800
    assert r2.json()["record"]["is_new_record"] is False

    # 3. Create Kahoot room
    room_res = client.post(
        "/api/quiz/rooms",
        headers=auth_headers,
        json={
            "region_id": "uzbekistan",
            "subregion_id": "all",
            "question_count": 2,
            "time_limit": 20,
        },
    )
    assert room_res.status_code == 200
    room_data = room_res.json()
    pin = room_data["pin"]
    host_token = room_data["host_token"]

    # 4. Public room info check (NO JWT!)
    info_res = client.get(f"/api/quiz/rooms/{pin}/info")
    assert info_res.status_code == 200
    assert info_res.json()["region_name_uz"] == "O'zbekiston"

    # 5. Full WebSocket lifecycle: Host + 2 Public Players
    with client.websocket_connect(f"/ws/quiz/{pin}?role=host&token={host_token}") as ws_host:
        lobby_host = ws_host.receive_json()
        assert lobby_host["phase"] == "lobby"

        with client.websocket_connect(f"/ws/quiz/{pin}?role=player&name=Jasur") as ws_p1:
            joined_p1 = ws_p1.receive_json()
            assert joined_p1["type"] == "joined"
            p1_session = joined_p1["session_token"]
            _ = ws_p1.receive_json()  # lobby state
            _ = ws_host.receive_json()  # host player joined update

            with client.websocket_connect(f"/ws/quiz/{pin}?role=player&name=Malika") as ws_p2:
                joined_p2 = ws_p2.receive_json()
                assert joined_p2["type"] == "joined"
                _ = ws_p2.receive_json()
                host_lobby_2 = ws_host.receive_json()
                assert len(host_lobby_2["players"]) == 2

                # Start game!
                ws_host.send_json({"action": "start_game"})
                q_host = ws_host.receive_json()
                assert q_host["phase"] == "question"
                assert len(q_host["markers"]) == 4

                q_p1 = ws_p1.receive_json()
                q_p2 = ws_p2.receive_json()
                # Anti-cheat verification: player NEVER receives correct_letter, correct_item_id, question.id, or marker identity
                assert "correct_letter" not in q_p1
                assert "correct_item_id" not in q_p1
                assert "id" not in q_p1["question"]
                assert q_p1["question"]["name_uz"]
                assert q_p1["region"]["geojson_url"]
                assert q_p1["subregion"]["bbox"]
                assert len(q_p1["markers"]) == 4
                for m in q_p1["markers"]:
                    assert set(m.keys()) == {"letter", "lng", "lat"}
                assert q_p1["options"] == ["A", "B", "C", "D"]

                room_obj = quiz_manager.get_room(pin)
                assert room_obj is not None
                correct_letter = room_obj.questions[0].correct_letter
                wrong_letter = next(l for l in ["A", "B", "C", "D"] if l != correct_letter)

                # Player 1 answers right; Player 2 answers wrong -> auto-reveal triggers!
                ws_p1.send_json({"action": "submit_answer", "choice": correct_letter})
                _ = ws_p1.receive_json()  # confirmation
                _ = ws_host.receive_json()  # answered_count = 1

                ws_p2.send_json({"action": "submit_answer", "choice": wrong_letter})
                _ = ws_p2.receive_json()  # confirmation

                # Auto-reveal broadcast to host and both players
                rev_host = ws_host.receive_json()
                rev_p1 = ws_p1.receive_json()
                rev_p2 = ws_p2.receive_json()
                assert rev_host["phase"] == "reveal"
                assert rev_host["correct_letter"] == correct_letter
                assert rev_p1["is_correct"] is True
                assert rev_p1["gained"] >= 500
                assert rev_p1["correct_item_id"] == room_obj.questions[0].item["id"]
                assert len(rev_p1["markers"]) == 4
                assert rev_p2["is_correct"] is False
                assert rev_p2["gained"] == 0

                # Host advances -> Leaderboard -> Question 2 -> Host ends game early via end_game!
                ws_host.send_json({"action": "next_step"})
                lb_host = ws_host.receive_json()
                assert lb_host["phase"] == "leaderboard"
                _ = ws_p1.receive_json()
                _ = ws_p2.receive_json()

                # Test P1 reconnect with session_token preserves score!
                with client.websocket_connect(
                    f"/ws/quiz/{pin}?role=player&name=Jasur&session_token={p1_session}"
                ) as ws_p1_re:
                    re_joined = ws_p1_re.receive_json()
                    re_state = ws_p1_re.receive_json()
                    _ = ws_host.receive_json()  # host refreshed on player reconnect
                    assert re_joined["session_token"] == p1_session
                    assert re_state["score"] == rev_p1["score"]

                    # Question 2
                    ws_host.send_json({"action": "next_step"})
                    _ = ws_host.receive_json()  # q2 host
                    _ = ws_p1_re.receive_json()
                    _ = ws_p2.receive_json()

                    # Teacher ends match early mid-question -> Podium immediately for Host & Players
                    ws_host.send_json({"action": "end_game"})
                    podium_host = ws_host.receive_json()
                    podium_p1 = ws_p1_re.receive_json()
                    podium_p2 = ws_p2.receive_json()
                    assert podium_host["phase"] == "podium"
                    assert podium_host["leaderboard"][0]["name"] == "Jasur"
                    assert podium_p1["phase"] == "podium"
                    assert podium_p1["score"] == rev_p1["score"]
                    assert podium_p2["phase"] == "podium"

                    # Student sends live emoji reaction on Podium -> Host receives it; invalid emoji ignored cleanly
                    ws_p1_re.send_json({"action": "send_reaction", "emoji": "invalid"})
                    ws_p1_re.send_json({"action": "send_reaction", "emoji": "🔥"})
                    react_msg = ws_host.receive_json()
                    assert react_msg["type"] == "reaction"
                    assert react_msg["emoji"] == "🔥"
                    assert react_msg["sender"] == "Jasur"

    # 6. CSV Export check
    csv_res = client.get(f"/api/quiz/rooms/{pin}/export.csv?token={host_token}")
    assert csv_res.status_code == 200
    assert "Jasur" in csv_res.text
    assert "Malika" in csv_res.text


def test_http_fallback_and_mixed_room() -> None:
    """Verify mixed room where one student runs purely over HTTP fallback and one over WS."""
    client = TestClient(app)

    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@chronoatlas.org", "password": "ChronoAdmin2026!"},
    )
    assert login_res.status_code == 200
    auth_headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    room_res = client.post(
        "/api/quiz/rooms",
        headers=auth_headers,
        json={
            "region_id": "uzbekistan",
            "subregion_id": "all",
            "question_count": 2,
            "time_limit": 20,
        },
    )
    assert room_res.status_code == 200
    pin = room_res.json()["pin"]
    host_token = room_res.json()["host_token"]

    with client.websocket_connect(f"/ws/quiz/{pin}?role=host&token={host_token}") as ws_host:
        _ = ws_host.receive_json()  # initial lobby

        # Player 1 joins via HTTP fallback (WS blocked scenario)
        http_join = client.post(
            f"/api/quiz/rooms/{pin}/join",
            json={"name": "HTTP-Ali"},
        )
        assert http_join.status_code == 200
        http_data = http_join.json()
        assert http_data["type"] == "joined"
        http_token = http_data["session_token"]
        _ = ws_host.receive_json()  # host sees HTTP-Ali in lobby

        # Player 2 joins via WebSocket
        with client.websocket_connect(f"/ws/quiz/{pin}?role=player&name=WS-Vali") as ws_p2:
            _ = ws_p2.receive_json()
            _ = ws_p2.receive_json()
            _ = ws_host.receive_json()

            # Start game
            ws_host.send_json({"action": "start_game"})
            _ = ws_host.receive_json()
            _ = ws_p2.receive_json()

            # HTTP player polls state -> gets question + 4 markers WITHOUT answer keys
            poll_q = client.get(
                f"/api/quiz/rooms/{pin}/player-state",
                params={"session_token": http_token},
            )
            assert poll_q.status_code == 200
            pq = poll_q.json()
            assert pq["phase"] == "question"
            assert "correct_letter" not in pq
            assert "id" not in pq["question"]
            assert len(pq["markers"]) == 4
            for mk in pq["markers"]:
                assert set(mk.keys()) == {"letter", "lng", "lat"}

            room_obj = quiz_manager.get_room(pin)
            assert room_obj is not None
            correct_letter = room_obj.questions[0].correct_letter

            # HTTP player submits answer via POST + WS player submits -> auto-reveal triggers cleanly!
            ans_res = client.post(
                f"/api/quiz/rooms/{pin}/answer",
                json={"session_token": http_token, "choice": correct_letter},
            )
            assert ans_res.status_code == 200
            _ = ws_host.receive_json()  # host answered_count = 1

            ws_p2.send_json({"action": "submit_answer", "choice": correct_letter})
            _ = ws_p2.receive_json()
            rev_host = ws_host.receive_json()
            _ = ws_p2.receive_json()
            assert rev_host["phase"] == "reveal"

            # End game -> HTTP player sees podium and sends reaction via POST
            ws_host.send_json({"action": "end_game"})
            _ = ws_host.receive_json()
            _ = ws_p2.receive_json()

            poll_pod = client.get(
                f"/api/quiz/rooms/{pin}/player-state",
                params={"session_token": http_token},
            )
            assert poll_pod.status_code == 200
            assert poll_pod.json()["phase"] == "podium"
            assert poll_pod.json()["score"] >= 500

            react_http = client.post(
                f"/api/quiz/rooms/{pin}/reaction",
                json={"session_token": http_token, "emoji": "👏"},
            )
            assert react_http.status_code == 200
            host_react = ws_host.receive_json()
            assert host_react["type"] == "reaction"
            assert host_react["emoji"] == "👏"
            assert host_react["sender"] == "HTTP-Ali"


def test_distractor_variety() -> None:
    """Verify distractors rotate and vary across consecutive questions instead of repeating the same 3 extremes."""
    _reg, _sub, qs = build_assignment_questions("uzbekistan", "all", 10)
    assert len(qs) == 10
    all_wrong_ids: set[str] = set()
    sets_per_q: list[frozenset[str]] = []
    for q in qs:
        target_id = q["item"]["id"]
        wrong_ids = frozenset(m["item_id"] for m in q["markers"] if m["item_id"] != target_id)
        assert len(wrong_ids) == 3
        all_wrong_ids.update(wrong_ids)
        sets_per_q.append(wrong_ids)
    # Consecutive questions should vary wrong options cleanly across Uzbekistan
    assert len(all_wrong_ids) >= 6, f"Expected >=6 distinct distractor IDs, got {len(all_wrong_ids)}"
    assert len(set(sets_per_q)) >= 4, "Distractor sets are repeating too often!"


def test_assignments_lifecycle() -> None:
    """Verify Teacher Assignments CRUD, Public Student Markers & Map-Click Flows, Leaderboard & CSV."""
    client = TestClient(app)

    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@chronoatlas.org", "password": "ChronoAdmin2026!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    auth_headers = {"Authorization": f"Bearer {token}"}

    # 1. Teacher creates a markers assignment (max_attempts = 1)
    c1 = client.post(
        "/api/quiz/assignments",
        headers=auth_headers,
        json={
            "title": "8-A O'zbekiston Marker Test",
            "region_id": "uzbekistan",
            "subregion_id": "all",
            "answer_mode": "markers",
            "question_count": 2,
            "time_limit": 20,
            "max_attempts": 1,
        },
    )
    assert c1.status_code == 200
    a1 = c1.json()["assignment"]
    code1 = a1["code"]
    id1 = a1["id"]

    # 2. Public info (NO JWT!)
    pub1 = client.get(f"/api/quiz/public/assignments/{code1}")
    assert pub1.status_code == 200
    assert pub1.json()["title"] == "8-A O'zbekiston Marker Test"
    assert pub1.json()["answer_mode"] == "markers"

    # 3. Student starts assignment -> no answer key leaked
    st1 = client.post(
        f"/api/quiz/public/assignments/{code1}/start",
        json={"student_name": "Dilshod Alimov", "student_class": "8-A"},
    )
    assert st1.status_code == 200
    d1 = st1.json()
    att_id1 = d1["attempt_id"]
    assert d1["status"] == "in_progress"
    assert "correct_letter" not in d1["question"]
    assert "id" not in d1["question"]
    assert len(d1["question"]["markers"]) == 4

    att_row = store.get_assignment_attempt(att_id1)
    assert att_row is not None
    stored_qs = json.loads(att_row["questions_json"])

    # Answer both questions correctly
    for idx in range(2):
        ans_r = client.post(
            f"/api/quiz/public/assignments/{code1}/attempts/{att_id1}/answer",
            json={"choice": stored_qs[idx]["correct_letter"]},
        )
        assert ans_r.status_code == 200
        ans_body = ans_r.json()
        assert ans_body["feedback"]["is_correct"] is True

    assert ans_body["status"] == "completed"
    assert ans_body["score"] >= 1000
    assert ans_body["rank"] == 1
    assert len(ans_body["leaderboard"]) == 1

    # Second attempt blocked when max_attempts = 1
    st1_again = client.post(
        f"/api/quiz/public/assignments/{code1}/start",
        json={"student_name": "Dilshod Alimov", "student_class": "8-A"},
    )
    assert st1_again.status_code == 409

    # 4. Teacher creates a map_click assignment (unlimited attempts, no timer)
    c2 = client.post(
        "/api/quiz/assignments",
        headers=auth_headers,
        json={
            "title": "7-B Xaritadan bosish",
            "region_id": "uzbekistan",
            "subregion_id": "fergana",
            "answer_mode": "map_click",
            "question_count": 2,
            "time_limit": 0,
            "max_attempts": 0,
        },
    )
    assert c2.status_code == 200
    a2 = c2.json()["assignment"]
    code2 = a2["code"]
    id2 = a2["id"]

    st2 = client.post(
        f"/api/quiz/public/assignments/{code2}/start",
        json={"student_name": "Madina", "student_class": "7-B"},
    )
    assert st2.status_code == 200
    att_id2 = st2.json()["attempt_id"]
    assert "markers" not in st2.json()["question"]
    stored_qs2 = json.loads(store.get_assignment_attempt(att_id2)["questions_json"])

    for idx in range(2):
        ans_r = client.post(
            f"/api/quiz/public/assignments/{code2}/attempts/{att_id2}/answer",
            json={"picked_item_id": stored_qs2[idx]["item"]["id"]},
        )
        assert ans_r.status_code == 200
    assert ans_r.json()["status"] == "completed"
    assert ans_r.json()["score"] >= 200

    # 5. Teacher lists, checks report, downloads CSV, closes, and deletes
    lst = client.get("/api/quiz/assignments", headers=auth_headers)
    assert lst.status_code == 200
    ids = {x["id"] for x in lst.json()["assignments"]}
    assert id1 in ids and id2 in ids

    csv_r = client.get(f"/api/quiz/assignments/{id1}/export.csv?token={token}")
    assert csv_r.status_code == 200
    assert "Dilshod Alimov" in csv_r.text
    assert "8-A" in csv_r.text

    patch_r = client.patch(
        f"/api/quiz/assignments/{id2}",
        headers=auth_headers,
        json={"is_closed": True},
    )
    assert patch_r.status_code == 200
    assert patch_r.json()["assignment"]["is_closed"] is True

    closed_start = client.post(
        f"/api/quiz/public/assignments/{code2}/start",
        json={"student_name": "Sardor", "student_class": "7-B"},
    )
    assert closed_start.status_code == 403

    assert client.delete(f"/api/quiz/assignments/{id1}", headers=auth_headers).status_code == 200
    assert client.delete(f"/api/quiz/assignments/{id2}", headers=auth_headers).status_code == 200
    assert client.get(f"/api/quiz/public/assignments/{code1}").status_code == 404


def test_assignment_pause_early_finish_and_auto_abandon() -> None:
    """Verify Pause (anti-cheat cover), Resume, Early Finish, 15m Auto-Abandon, Teacher Force-Finish/Delete, and CSV."""
    client = TestClient(app)

    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@chronoatlas.org", "password": "ChronoAdmin2026!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    auth_headers = {"Authorization": f"Bearer {token}"}

    create_res = client.post(
        "/api/quiz/assignments",
        headers=auth_headers,
        json={
            "title": "Pauza va Yakunlash Test",
            "region_id": "uzbekistan",
            "subregion_id": "all",
            "answer_mode": "markers",
            "question_count": 4,
            "time_limit": 20,
            "max_attempts": 1,
        },
    )
    assert create_res.status_code == 200
    assign = create_res.json()["assignment"]
    code = assign["code"]
    aid = assign["id"]

    # Student 1: Pause -> Anti-cheat hides question -> Blocked /answer -> Resume -> Answer 1 -> Early Finish
    s1 = client.post(
        f"/api/quiz/public/assignments/{code}/start",
        json={"student_name": "Azizbek", "student_class": "9-A"},
    )
    assert s1.status_code == 200
    att1 = s1.json()["attempt_id"]
    stored_qs1 = json.loads(store.get_assignment_attempt(att1)["questions_json"])

    p1 = client.post(f"/api/quiz/public/assignments/{code}/attempts/{att1}/pause")
    assert p1.status_code == 200
    assert p1.json()["status"] == "paused"
    assert "question" not in p1.json()
    assert p1.json()["remaining_seconds"] > 0

    blocked_ans = client.post(
        f"/api/quiz/public/assignments/{code}/attempts/{att1}/answer",
        json={"choice": stored_qs1[0]["correct_letter"]},
    )
    assert blocked_ans.status_code == 409

    r1 = client.post(f"/api/quiz/public/assignments/{code}/attempts/{att1}/resume")
    assert r1.status_code == 200
    assert r1.json()["status"] == "in_progress"
    assert "question" in r1.json()
    assert r1.json()["question"]["index"] == 0

    a1 = client.post(
        f"/api/quiz/public/assignments/{code}/attempts/{att1}/answer",
        json={"choice": stored_qs1[0]["correct_letter"]},
    )
    assert a1.status_code == 200
    assert a1.json()["score"] >= 500

    fin1 = client.post(f"/api/quiz/public/assignments/{code}/attempts/{att1}/finish")
    assert fin1.status_code == 200
    fin1_body = fin1.json()
    assert fin1_body["status"] == "completed"
    assert fin1_body["completion_reason"] == "early_exit"
    assert fin1_body["answered_count"] == 1
    assert fin1_body["total_questions"] == 4
    assert fin1_body["score"] >= 500

    # Student 2: Simulate 16-minute inactivity -> Auto-finalized as 'abandoned'
    s2 = client.post(
        f"/api/quiz/public/assignments/{code}/start",
        json={"student_name": "Kamola", "student_class": "9-A"},
    )
    assert s2.status_code == 200
    att2 = s2.json()["attempt_id"]

    old_iso = (datetime.now(timezone.utc) - timedelta(minutes=16)).isoformat()
    with store._connect() as conn:
        conn.execute(
            "UPDATE quiz_assignment_attempts SET last_activity_at = ? WHERE id = ?",
            (old_iso, att2),
        )
        conn.commit()

    rep = client.get(f"/api/quiz/assignments/{aid}", headers=auth_headers)
    assert rep.status_code == 200
    rep_body = rep.json()
    rows_by_id = {x["attempt_id"]: x for x in rep_body["attempts"]}
    assert rows_by_id[att2]["status"] == "completed"
    assert rows_by_id[att2]["completion_reason"] == "abandoned"
    assert len(rows_by_id[att1]["answers"]) == 1
    assert rows_by_id[att1]["answers"][0]["is_correct"] is True
    qstats = rep_body.get("question_stats") or []
    assert len(qstats) == 1
    assert qstats[0]["target_id"] == stored_qs1[0]["item"]["id"]
    assert qstats[0]["correct_count"] == 1
    assert qstats[0]["accuracy"] == 100.0
    assert len(qstats[0]["responses"]) == 1
    assert qstats[0]["responses"][0]["student_name"] == "Azizbek"

    # Student 3: Teacher Force-Finish -> 'teacher_closed', then Teacher Delete
    s3 = client.post(
        f"/api/quiz/public/assignments/{code}/start",
        json={"student_name": "Bobur", "student_class": "9-A"},
    )
    assert s3.status_code == 200
    att3 = s3.json()["attempt_id"]

    t_fin = client.post(
        f"/api/quiz/assignments/{aid}/attempts/{att3}/finish",
        headers=auth_headers,
    )
    assert t_fin.status_code == 200

    rep2 = client.get(f"/api/quiz/assignments/{aid}", headers=auth_headers)
    rows2 = {x["attempt_id"]: x for x in rep2.json()["attempts"]}
    assert rows2[att3]["status"] == "completed"
    assert rows2[att3]["completion_reason"] == "teacher_closed"

    # CSV export includes 'Javob berilgan' and status labels
    csv_r = client.get(f"/api/quiz/assignments/{aid}/export.csv?token={token}")
    assert csv_r.status_code == 200
    assert "Javob berilgan" in csv_r.text
    assert "Muddatidan avval" in csv_r.text
    assert "Chiqib ketgan" in csv_r.text
    assert "1/4" in csv_r.text

    t_del = client.delete(
        f"/api/quiz/assignments/{aid}/attempts/{att3}",
        headers=auth_headers,
    )
    assert t_del.status_code == 200
    rep3 = client.get(f"/api/quiz/assignments/{aid}", headers=auth_headers)
    assert all(x["attempt_id"] != att3 for x in rep3.json()["attempts"])

    assert client.delete(f"/api/quiz/assignments/{aid}", headers=auth_headers).status_code == 200


def test_guest_demo_access_control() -> None:
    """Verify 3-day free Pro access AND strict guest/demo access control when closed."""
    client = TestClient(app)

    # 1. Default 3-day free Pro trial should be active, hiding contact info and unlocking Pro layers
    access_res = client.get("/api/platform/access")
    assert access_res.status_code == 200
    access_data = access_res.json()
    assert access_data["free_pro_active"] is True
    assert access_data["remaining_seconds"] > 200000
    assert access_data["contact"] is None

    trial_bundle = client.get("/api/atlas/bundle")
    assert trial_bundle.status_code == 200
    assert len(trial_bundle.json()["military_events"]["features"]) >= 160
    assert client.get("/api/atlas/epochs/epoch_0").status_code == 200

    # Login as admin and turn off free Pro trial to verify Freemium mode + contact reveal
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@chronoatlas.org", "password": "ChronoAdmin2026!"},
    )
    assert login_res.status_code == 200
    pro_headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}
    off_res = client.put(
        "/api/admin/platform/access",
        headers=pro_headers,
        json={
            "free_pro_enabled": False,
            "contact": {"telegram_handle": "@chronoatlas_test"},
        },
    )
    assert off_res.status_code == 200

    access_off = client.get("/api/platform/access").json()
    assert access_off["free_pro_active"] is False
    assert access_off["contact"]["telegram_handle"] == "@chronoatlas_test"

    guest_bundle = client.get("/api/atlas/bundle")
    assert guest_bundle.status_code == 200
    gb = guest_bundle.json()
    assert len(gb["military_events"]["features"]) == 0
    assert len(gb["trade_routes"]["features"]) == 0
    assert len(gb["cultural_layers"]["features"]) == 0
    assert len(gb["demographics_points"]["features"]) == 0
    assert gb["alliances"] == []
    assert gb["gdp_series"] == []

    pro_bundle = client.get("/api/atlas/bundle", headers=pro_headers)
    assert pro_bundle.status_code == 200
    pb = pro_bundle.json()
    mil_feats = pb["military_events"]["features"]
    assert len(mil_feats) >= 160
    pts_cnt = sum(1 for f in mil_feats if f["geometry"]["type"] == "Point")
    lines_cnt = sum(1 for f in mil_feats if f["geometry"]["type"] == "LineString")
    assert pts_cnt >= 140 and lines_cnt >= 20
    assert all(
        "focus_jdn" in f["properties"] and "event_year" in f["properties"]
        for f in mil_feats
    )
    assert len(pb["trade_routes"]["features"]) >= 12
    assert len(pb["demographics_points"]["features"]) >= 35
    cult_feats = pb["cultural_layers"]["features"]
    assert len(cult_feats) >= 22
    assert sum(1 for f in cult_feats if f["properties"]["category"] == "religion") >= 10
    assert sum(1 for f in cult_feats if f["properties"]["category"] == "language") >= 10
    for f in cult_feats:
        props = f["properties"]
        assert props.get("short_uz") and props.get("description_uz")
        assert props.get("label_lng") is not None and props.get("label_lat") is not None
        assert props.get("start_year") is not None and props.get("end_year") is not None
        geom = f["geometry"]
        rings = (
            [p[0] for p in geom["coordinates"]]
            if geom["type"] == "MultiPolygon"
            else [geom["coordinates"][0]]
        )
        assert max(len(r) for r in rings) >= 6

    alliances = pb["alliances"]
    assert len(alliances) >= 25
    by_id = {a["id"]: a for a in alliances}
    for req_id in ("eu", "nato", "warsaw-pact", "triple-entente", "ots", "sco", "brics"):
        assert req_id in by_id
        assert len(by_id[req_id]["milestones"]) >= 3
        assert len(by_id[req_id]["members"]) >= 4
    world_geo_path = Path(__file__).resolve().parents[1] / "web" / "public" / "quiz" / "world.geojson"
    world_isos = {
        f["properties"]["id"]
        for f in json.loads(world_geo_path.read_text(encoding="utf-8"))["features"]
    }
    for al in alliances:
        for mem in al["members"]:
            assert mem["iso"] in world_isos, f"Unknown ISO {mem['iso']} in {al['id']}"

    gdp_series = pb["gdp_series"]
    assert len(gdp_series) >= 50, f"Expected >=50 GDP countries, got {len(gdp_series)}"
    gdp_by_iso = {c["iso"]: c for c in gdp_series}
    for req_iso in ("UZB", "KAZ", "USA", "CHN", "DEU", "JPN", "IND", "RUS"):
        assert req_iso in gdp_by_iso, f"Missing {req_iso} in gdp_series"
    for country in gdp_series:
        assert country["iso"] in world_isos, f"Unknown GDP ISO {country['iso']}"
        pts = country["points"]
        assert len(pts) >= 10
        years = [p[0] for p in pts]
        assert years == sorted(years) and len(set(years)) == len(years), f"Unsorted years for {country['iso']}"
        assert all(p[1] > 0 and p[2] > 0 and p[3] > 0 for p in pts), f"Non-positive GDP row for {country['iso']}"

    assert client.get("/api/atlas/epochs/epoch_6").status_code == 200
    assert client.get("/api/atlas/epochs/epoch_7").status_code == 200
    assert client.get("/api/atlas/epochs/epoch_0").status_code == 403
    assert client.get("/api/atlas/epochs/epoch_9").status_code == 403
    assert client.get("/api/atlas/polities/timurid-empire/rulers").status_code == 200

    assert client.get("/api/workspace/notes").status_code == 401
    assert (
        client.post(
            "/api/quiz/rooms",
            json={"region_id": "uzbekistan", "subregion_id": "all", "question_count": 5, "time_limit": 20},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/quiz/assignments",
            json={
                "title": "Blocked",
                "region_id": "uzbekistan",
                "subregion_id": "all",
                "answer_mode": "markers",
                "question_count": 5,
                "time_limit": 20,
                "max_attempts": 1,
            },
        ).status_code
        == 401
    )


def test_alliances_quiz_modes() -> None:
    client = TestClient(app)
    cat_res = client.get("/api/quiz/catalog")
    assert cat_res.status_code == 200
    assert len(cat_res.json()["regions"]) == 10

    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@chronoatlas.org", "password": "ChronoAdmin2026!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # World room must NEVER pull alliance riddle items
    world_room = quiz_manager.create_room("world", "all", 40, 20)
    assert all(q.item["region"] != "alliances" for q in world_room.questions)

    # 1. Mixed riddles Kahoot room + reveal reveals country name instead of riddle text
    riddle_room_res = client.post(
        "/api/quiz/rooms",
        headers=headers,
        json={
            "region_id": "alliances",
            "subregion_id": "mixed_riddles",
            "question_count": 5,
            "time_limit": 20,
        },
    )
    assert riddle_room_res.status_code == 200
    riddle_room = quiz_manager.get_room(riddle_room_res.json()["pin"])
    assert riddle_room is not None
    assert len(riddle_room.questions) == 5
    for q in riddle_room.questions:
        assert len({m["item_id"] for m in q.markers}) == 4
    riddle_room.current_index = 0
    reveal_host = riddle_room._reveal_payload_host()
    q0 = riddle_room.questions[0]
    assert reveal_host["correct_name_uz"] == q0.item["reveal_name_uz"]
    assert reveal_host["correct_name_uz"] != q0.item["name_uz"]

    # 2. Specific alliance Kahoot room (EU) has 4 distinct markers per question
    eu_room_res = client.post(
        "/api/quiz/rooms",
        headers=headers,
        json={
            "region_id": "alliances",
            "subregion_id": "eu",
            "question_count": 5,
            "time_limit": 20,
        },
    )
    assert eu_room_res.status_code == 200
    eu_room = quiz_manager.get_room(eu_room_res.json()["pin"])
    assert eu_room is not None
    for q in eu_room.questions:
        assert len({m["item_id"] for m in q.markers}) == 4

    # 3. Assignment creation for OTS (Turkiy Davlatlar Tashkiloti)
    assign_res = client.post(
        "/api/quiz/assignments",
        headers=headers,
        json={
            "title": "TDT Test",
            "region_id": "alliances",
            "subregion_id": "ots",
            "answer_mode": "map_click",
            "question_count": 5,
            "time_limit": 20,
            "max_attempts": 1,
        },
    )
    assert assign_res.status_code == 200
    created_a = assign_res.json()["assignment"]
    _, _, qs = build_assignment_questions("alliances", "ots", 5)
    assert len(qs) == 5
    client.delete(f"/api/quiz/assignments/{created_a['id']}", headers=headers)

    # 4. Non-member odd-one Kahoot room (3 real alliance members + 1 non-member target)
    odd_room_res = client.post(
        "/api/quiz/rooms",
        headers=headers,
        json={
            "region_id": "alliances",
            "subregion_id": "non_member_odd_one",
            "question_count": 6,
            "time_limit": 20,
        },
    )
    assert odd_room_res.status_code == 200
    odd_room = quiz_manager.get_room(odd_room_res.json()["pin"])
    assert odd_room is not None
    assert len(odd_room.questions) == 6
    for q in odd_room.questions:
        assert len({m["item_id"] for m in q.markers}) == 4
        allowed_distractors = set(q.item["distractor_ids"])
        other_ids = {m["item_id"] for m in q.markers if m["item_id"] != q.item["id"]}
        assert len(other_ids) == 3
        assert other_ids.issubset(allowed_distractors)

    # 5. Non-member odd-one map_click Assignment emits candidate_ids without leaking answer
    odd_assign_res = client.post(
        "/api/quiz/assignments",
        headers=headers,
        json={
            "title": "Istisno Test",
            "region_id": "alliances",
            "subregion_id": "non_member_odd_one",
            "answer_mode": "map_click",
            "question_count": 5,
            "time_limit": 20,
            "max_attempts": 1,
        },
    )
    assert odd_assign_res.status_code == 200
    odd_assign = odd_assign_res.json()["assignment"]
    start_res = client.post(
        f"/api/quiz/public/assignments/{odd_assign['code']}/start",
        json={"student_name": "Aziza", "student_class": "10A"},
    )
    assert start_res.status_code == 200
    q_payload = start_res.json()["question"]
    assert "correct_item_id" not in q_payload
    assert len(q_payload.get("candidate_ids") or []) == 4
    client.delete(f"/api/quiz/assignments/{odd_assign['id']}", headers=headers)


def test_admin_user_management() -> None:
    client = TestClient(app)
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@chronoatlas.org", "password": "ChronoAdmin2026!"},
    )
    assert login_res.status_code == 200
    admin_data = login_res.json()
    headers = {"Authorization": f"Bearer {admin_data['access_token']}"}
    admin_id = admin_data["user"]["id"]

    # 1. List users + storage status metadata
    list_res = client.get("/api/admin/users", headers=headers)
    assert list_res.status_code == 200
    list_body = list_res.json()
    assert isinstance(list_body["storage"]["is_persistent"], bool)
    assert list_body["storage"]["data_dir"]

    # Ensure clean slate if leftover exists
    for existing in list_body["users"]:
        if existing["email"] == "temp_member@test.uz":
            client.delete(f"/api/admin/users/{existing['id']}", headers=headers)

    # 2. Create user
    create_res = client.post(
        "/api/admin/users",
        headers=headers,
        json={
            "email": "temp_member@test.uz",
            "full_name": "Temp Member",
            "institution": "Test Institute",
            "password": "OldPass123!",
            "role": "researcher",
            "preferred_lang": "uz",
        },
    )
    assert create_res.status_code == 200
    uid = create_res.json()["user"]["id"]

    # 3. Update role & password
    patch_res = client.patch(
        f"/api/admin/users/{uid}",
        headers=headers,
        json={"role": "curator", "password": "NewPass456!"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["user"]["role"] == "curator"

    new_login = client.post(
        "/api/auth/login",
        json={"email": "temp_member@test.uz", "password": "NewPass456!"},
    )
    assert new_login.status_code == 200
    assert new_login.json()["user"]["role"] == "curator"

    # 4. Self-delete & self-demote protection
    assert client.delete(f"/api/admin/users/{admin_id}", headers=headers).status_code == 400
    assert (
        client.patch(
            f"/api/admin/users/{admin_id}",
            headers=headers,
            json={"role": "researcher"},
        ).status_code
        == 400
    )

    # 5. Delete temp user & confirm login is rejected
    del_res = client.delete(f"/api/admin/users/{uid}", headers=headers)
    assert del_res.status_code == 200
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "temp_member@test.uz", "password": "NewPass456!"},
        ).status_code
        == 401
    )


if __name__ == "__main__":
    test_catalog_integrity()
    test_distractor_variety()
    test_quiz_records_and_websocket_lifecycle()
    test_http_fallback_and_mixed_room()
    test_assignments_lifecycle()
    test_assignment_pause_early_finish_and_auto_abandon()
    test_guest_demo_access_control()
    test_alliances_quiz_modes()
    test_admin_user_management()
    print("ALL QUIZ & WEBSOCKET TESTS PASSED!")
