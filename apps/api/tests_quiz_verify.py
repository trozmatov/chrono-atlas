"""Automated tests for ChronoAtlas Interactive Map Quiz (Catalog, 1v1 Records, Kahoot WebSockets & Anti-Cheat)."""
from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services.quiz_engine import load_quiz_catalog, quiz_manager


def test_catalog_integrity() -> None:
    cat = load_quiz_catalog()
    regions = {r["id"]: r for r in cat["regions"]}
    assert len(regions) == 9, f"Expected 9 regions, got {len(regions)}"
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
    ]:
        assert expected in regions, f"Missing region {expected}"

    uzb_items = [x for x in cat["items"] if x["region"] == "uzbekistan"]
    assert len(uzb_items) == 14, f"Expected 14 UZB regions, got {len(uzb_items)}"
    for item in uzb_items:
        assert item["capital_uz"], f"Missing capital for {item['id']}"
        assert item["hint_uz"], f"Missing hint for {item['id']}"

    world_items = [x for x in cat["items"] if x["region"] not in ("uzbekistan", "historical")]
    assert len(world_items) >= 190, f"Expected >=190 countries, got {len(world_items)}"
    hist_items = [x for x in cat["items"] if x["region"] == "historical"]
    assert len(hist_items) >= 40, f"Expected >=40 historical items, got {len(hist_items)}"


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


if __name__ == "__main__":
    test_catalog_integrity()
    test_quiz_records_and_websocket_lifecycle()
    test_http_fallback_and_mixed_room()
    print("ALL QUIZ & WEBSOCKET TESTS PASSED!")
