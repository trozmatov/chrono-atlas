"""Real-time Kahoot-style Interactive Map Quiz Engine over FastAPI WebSockets."""
from __future__ import annotations

import asyncio
import csv
import io
import json
import math
import random
import secrets
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import anyio
from fastapi import WebSocket

CATALOG_PATH = Path(__file__).resolve().parents[1] / "static_data" / "quiz_catalog.json"
LETTERS = ["A", "B", "C", "D"]
ALLOWED_REACTIONS = {"👏", "🔥", "🎉", "👑", "💯"}


def load_quiz_catalog() -> dict[str, Any]:
    if not CATALOG_PATH.exists():
        return {"regions": [], "items": []}
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def _ang_dist(a: dict[str, Any], b: dict[str, Any]) -> float:
    return math.hypot(float(a["lng"]) - float(b["lng"]), float(a["lat"]) - float(b["lat"]))


def build_question_markers(
    target: dict[str, Any],
    pool: list[dict[str, Any]],
    recent_distractor_ids: set[str] | None = None,
) -> tuple[list[dict[str, Any]], str]:
    """Select 3 varied, well-separated distractors without repeating the same corner items."""
    candidates = [x for x in pool if x["id"] != target["id"]]
    chosen: list[dict[str, Any]] = [target]

    if candidates:
        lngs = [float(x["lng"]) for x in pool]
        lats = [float(x["lat"]) for x in pool]
        span = max(max(lngs) - min(lngs), max(lats) - min(lats), 1.0)
        min_sep = span * 0.14
    else:
        min_sep = 0.0

    recent = recent_distractor_ids or set()
    remaining = list(candidates)
    random.shuffle(remaining)

    while len(chosen) < 4 and remaining:
        well_separated = [
            cand
            for cand in remaining
            if min(_ang_dist(cand, c) for c in chosen) >= min_sep
        ]
        if not well_separated:
            well_separated = [
                cand
                for cand in remaining
                if min(_ang_dist(cand, c) for c in chosen) >= min_sep * 0.6
            ]
        if not well_separated:
            ranked = sorted(
                remaining,
                key=lambda cand: min(_ang_dist(cand, c) for c in chosen),
                reverse=True,
            )
            well_separated = ranked[: min(4, len(ranked))]

        fresh = [cand for cand in well_separated if cand["id"] not in recent]
        candidate_slice = fresh if fresh else well_separated
        picked = random.choice(candidate_slice)
        chosen.append(picked)
        remaining.remove(picked)

    letters_shuffled = list(LETTERS[: len(chosen)])
    random.shuffle(letters_shuffled)

    markers: list[dict[str, Any]] = []
    correct_letter = "A"
    for item, letter in zip(chosen, letters_shuffled):
        if item["id"] == target["id"]:
            correct_letter = letter
        markers.append(
            {
                "letter": letter,
                "item_id": item["id"],
                "name_uz": item["name_uz"],
                "lng": item["lng"],
                "lat": item["lat"],
            }
        )

    markers.sort(key=lambda m: m["letter"])
    return markers, correct_letter


def _build_question_set(
    catalog: dict[str, Any],
    region_id: str,
    subregion_id: str,
    question_count: int,
) -> tuple[dict[str, Any], dict[str, Any], list[QuizQuestion]]:
    region = next((r for r in catalog["regions"] if r["id"] == region_id), None)
    if not region:
        raise ValueError(f"Hudud topilmadi: {region_id}")

    subregion = next(
        (s for s in region.get("subregions", []) if s["id"] == subregion_id),
        region.get("subregions", [{"id": "all", "name_uz": "Barchasi", "bbox": region["bbox"]}])[0],
    )

    all_items = catalog["items"]
    if region_id == "world":
        pool = [it for it in all_items if it["region"] not in ("uzbekistan", "historical")]
    elif subregion_id == "all":
        pool = [it for it in all_items if it["region"] == region_id]
    else:
        pool = [
            it
            for it in all_items
            if it["region"] == region_id and it["subregion"] == subregion_id
        ]

    if not pool:
        raise ValueError("Tanlangan hududda savollar topilmadi.")

    distractor_pool = (
        [it for it in all_items if it["region"] not in ("uzbekistan", "historical")]
        if region_id == "world"
        else [it for it in all_items if it["region"] == region_id]
    )

    shuffled = list(pool)
    random.shuffle(shuffled)
    if question_count > 0:
        shuffled = shuffled[: min(question_count, len(shuffled))]

    questions: list[QuizQuestion] = []
    recent_distractors: set[str] = set()
    for idx, item in enumerate(shuffled):
        markers, correct_letter = build_question_markers(
            item, distractor_pool, recent_distractors
        )
        # Rotate sliding window so distractors keep changing across consecutive questions
        prev_distractors = {m["item_id"] for m in markers if m["item_id"] != item["id"]}
        recent_distractors = prev_distractors
        questions.append(
            QuizQuestion(
                index=idx,
                item=item,
                markers=markers,
                correct_letter=correct_letter,
            )
        )

    return region, subregion, questions


@dataclass
class PlayerSession:
    player_id: str
    session_token: str
    name: str
    score: int = 0
    streak: int = 0
    correct_count: int = 0
    connected: bool = True
    kicked: bool = False
    ws: WebSocket | None = None
    last_reaction_at: float = 0.0
    last_http_seen_at: float = 0.0
    # Per-round state keyed by question_index
    answers: dict[int, dict[str, Any]] = field(default_factory=dict)


@dataclass
class QuizQuestion:
    index: int
    item: dict[str, Any]
    markers: list[dict[str, Any]]
    correct_letter: str


class QuizRoom:
    def __init__(
        self,
        pin: str,
        host_token: str,
        region: dict[str, Any],
        subregion: dict[str, Any],
        questions: list[QuizQuestion],
        time_limit: int,
    ) -> None:
        self.pin = pin
        self.host_token = host_token
        self.region = region
        self.subregion = subregion
        self.questions = questions
        self.time_limit = time_limit

        self.phase: str = "lobby"  # lobby | question | reveal | leaderboard | podium
        self.locked: bool = False
        self.current_index: int = -1
        self.question_started_at: float = 0.0
        self.timer_task: asyncio.Task[Any] | None = None

        self.host_ws: WebSocket | None = None
        self.players: dict[str, PlayerSession] = {}  # keyed by session_token
        self.created_at: float = time.monotonic()

    @property
    def active_players(self) -> list[PlayerSession]:
        return [p for p in self.players.values() if not p.kicked]

    def is_player_online(self, player: PlayerSession) -> bool:
        if player.kicked:
            return False
        if player.connected:
            return True
        return (time.monotonic() - player.last_http_seen_at) < 12.0

    def join_or_resume_player(
        self,
        name: str,
        session_token: str = "",
        ws: WebSocket | None = None,
    ) -> tuple[PlayerSession | None, str | None, int]:
        clean_name = name.strip()[:32]
        existing = self.players.get(session_token) if session_token else None
        if existing:
            if existing.kicked:
                return None, "kicked", 4003
            if ws is not None:
                existing.ws = ws
                existing.connected = True
            else:
                existing.last_http_seen_at = time.monotonic()
            return existing, None, 0

        if self.locked:
            return None, "Xona o'qituvchi tomonidan qulflangan.", 4002
        if not clean_name:
            return None, "Ismingizni kiriting.", 4000

        existing_names = {p.name.lower() for p in self.active_players}
        final_name = clean_name
        suffix = 2
        while final_name.lower() in existing_names:
            final_name = f"{clean_name[:28]} ({suffix})"
            suffix += 1

        new_session = str(uuid.uuid4())
        player = PlayerSession(
            player_id=uuid.uuid4().hex[:10],
            session_token=new_session,
            name=final_name,
            ws=ws,
            connected=ws is not None,
            last_http_seen_at=0.0 if ws is not None else time.monotonic(),
        )
        self.players[new_session] = player
        return player, None, 0

    def current_question(self) -> QuizQuestion | None:
        if 0 <= self.current_index < len(self.questions):
            return self.questions[self.current_index]
        return None

    def ranking(self) -> list[dict[str, Any]]:
        ordered = sorted(
            self.active_players,
            key=lambda p: (-p.score, -p.correct_count, p.name.lower()),
        )
        return [
            {
                "rank": idx + 1,
                "player_id": p.player_id,
                "name": p.name,
                "score": p.score,
                "streak": p.streak,
                "correct_count": p.correct_count,
                "connected": self.is_player_online(p),
            }
            for idx, p in enumerate(ordered)
        ]

    def _lobby_payload(self) -> dict[str, Any]:
        return {
            "type": "state",
            "phase": "lobby",
            "pin": self.pin,
            "locked": self.locked,
            "region": {
                "id": self.region["id"],
                "name_uz": self.region["name_uz"],
                "geojson_url": self.region["geojson_url"],
            },
            "subregion": self.subregion,
            "question_count": len(self.questions),
            "time_limit": self.time_limit,
            "players": [
                {
                    "player_id": p.player_id,
                    "name": p.name,
                    "connected": self.is_player_online(p),
                }
                for p in self.active_players
            ],
        }

    def _question_payload_host(self) -> dict[str, Any]:
        q = self.current_question()
        assert q is not None
        elapsed = time.monotonic() - self.question_started_at
        remaining = max(0, math.ceil(self.time_limit - elapsed))
        answered_count = sum(
            1 for p in self.active_players if q.index in p.answers
        )
        return {
            "type": "state",
            "phase": "question",
            "pin": self.pin,
            "question_index": q.index,
            "total_questions": len(self.questions),
            "time_limit": self.time_limit,
            "remaining_seconds": remaining,
            "answered_count": answered_count,
            "total_players": len(self.active_players),
            "question": {
                "id": q.item["id"],
                "name_uz": q.item["name_uz"],
                "capital_uz": q.item.get("capital_uz", ""),
                "hint_uz": q.item.get("hint_uz", ""),
                "bbox": q.item.get("bbox"),
            },
            "markers": [
                {"letter": m["letter"], "lng": m["lng"], "lat": m["lat"]}
                for m in q.markers
            ],
        }

    def _question_payload_player(self, player: PlayerSession) -> dict[str, Any]:
        """Anti-cheat payload: NEVER includes correct_letter, coordinates answer key, question.id, or marker item_id/name_uz."""
        q = self.current_question()
        assert q is not None
        elapsed = time.monotonic() - self.question_started_at
        remaining = max(0, math.ceil(self.time_limit - elapsed))
        ans = player.answers.get(q.index)
        return {
            "type": "state",
            "phase": "question",
            "pin": self.pin,
            "region": {
                "id": self.region["id"],
                "name_uz": self.region["name_uz"],
                "geojson_url": self.region["geojson_url"],
            },
            "subregion": self.subregion,
            "question_index": q.index,
            "total_questions": len(self.questions),
            "time_limit": self.time_limit,
            "remaining_seconds": remaining,
            "question": {
                "name_uz": q.item["name_uz"],
                "capital_uz": q.item.get("capital_uz", ""),
                "hint_uz": q.item.get("hint_uz", ""),
                "bbox": q.item.get("bbox"),
            },
            "markers": [
                {"letter": m["letter"], "lng": m["lng"], "lat": m["lat"]}
                for m in q.markers
            ],
            "options": [m["letter"] for m in q.markers],
            "submitted_choice": ans["choice"] if ans else None,
            "score": player.score,
            "streak": player.streak,
        }

    def _reveal_payload_host(self) -> dict[str, Any]:
        q = self.current_question()
        assert q is not None
        counts = {m["letter"]: 0 for m in q.markers}
        for p in self.active_players:
            ans = p.answers.get(q.index)
            if ans and ans["choice"] in counts:
                counts[ans["choice"]] += 1

        return {
            "type": "state",
            "phase": "reveal",
            "pin": self.pin,
            "question_index": q.index,
            "total_questions": len(self.questions),
            "correct_letter": q.correct_letter,
            "correct_item_id": q.item["id"],
            "correct_name_uz": q.item["name_uz"],
            "capital_uz": q.item.get("capital_uz", ""),
            "distribution": counts,
            "markers": q.markers,
            "total_players": len(self.active_players),
        }

    def _reveal_payload_player(self, player: PlayerSession) -> dict[str, Any]:
        q = self.current_question()
        assert q is not None
        ans = player.answers.get(q.index)
        rank_map = {r["player_id"]: r["rank"] for r in self.ranking()}
        return {
            "type": "state",
            "phase": "reveal",
            "pin": self.pin,
            "region": {
                "id": self.region["id"],
                "name_uz": self.region["name_uz"],
                "geojson_url": self.region["geojson_url"],
            },
            "subregion": self.subregion,
            "question_index": q.index,
            "total_questions": len(self.questions),
            "correct_letter": q.correct_letter,
            "correct_item_id": q.item["id"],
            "correct_name_uz": q.item["name_uz"],
            "capital_uz": q.item.get("capital_uz", ""),
            "bbox": q.item.get("bbox"),
            "markers": [
                {"letter": m["letter"], "lng": m["lng"], "lat": m["lat"]}
                for m in q.markers
            ],
            "your_choice": ans["choice"] if ans else None,
            "is_correct": ans["is_correct"] if ans else False,
            "gained": ans["gained"] if ans else 0,
            "score": player.score,
            "streak": player.streak,
            "rank": rank_map.get(player.player_id, 1),
            "total_players": len(self.active_players),
        }

    def _leaderboard_or_podium_payload(self, is_podium: bool) -> dict[str, Any]:
        ranks = self.ranking()
        return {
            "type": "state",
            "phase": "podium" if is_podium else "leaderboard",
            "pin": self.pin,
            "question_index": self.current_index,
            "total_questions": len(self.questions),
            "leaderboard": ranks[:10],
            "total_players": len(self.active_players),
        }

    def _player_personal_rank_payload(self, player: PlayerSession, is_podium: bool) -> dict[str, Any]:
        ranks = self.ranking()
        my_rank = next((r["rank"] for r in ranks if r["player_id"] == player.player_id), 1)
        return {
            "type": "state",
            "phase": "podium" if is_podium else "leaderboard",
            "pin": self.pin,
            "question_index": self.current_index,
            "total_questions": len(self.questions),
            "score": player.score,
            "streak": player.streak,
            "correct_count": player.correct_count,
            "rank": my_rank,
            "total_players": len(self.active_players),
            "top3": ranks[:3],
        }

    def get_player_state_payload(self, player: PlayerSession) -> dict[str, Any]:
        if player.kicked:
            return {"type": "kicked"}
        if self.phase == "lobby":
            return {
                "type": "state",
                "phase": "lobby",
                "pin": self.pin,
                "player_id": player.player_id,
                "name": player.name,
                "region_name_uz": self.region["name_uz"],
                "region": {
                    "id": self.region["id"],
                    "name_uz": self.region["name_uz"],
                    "geojson_url": self.region["geojson_url"],
                },
                "subregion": self.subregion,
                "score": player.score,
            }
        if self.phase == "question":
            return self._question_payload_player(player)
        if self.phase == "reveal":
            return self._reveal_payload_player(player)
        if self.phase == "leaderboard":
            return self._player_personal_rank_payload(player, False)
        return self._player_personal_rank_payload(player, True)

    async def _send_safe(self, ws: WebSocket | None, payload: dict[str, Any]) -> bool:
        if ws is None:
            return False
        try:
            with anyio.move_on_after(3.0) as scope:
                await ws.send_json(payload)
            return not scope.cancelled_caught
        except Exception:
            return False

    async def send_state_to_host(self) -> None:
        if self.phase == "lobby":
            await self._send_safe(self.host_ws, self._lobby_payload())
        elif self.phase == "question":
            await self._send_safe(self.host_ws, self._question_payload_host())
        elif self.phase == "reveal":
            await self._send_safe(self.host_ws, self._reveal_payload_host())
        elif self.phase == "leaderboard":
            await self._send_safe(self.host_ws, self._leaderboard_or_podium_payload(False))
        elif self.phase == "podium":
            await self._send_safe(self.host_ws, self._leaderboard_or_podium_payload(True))

    async def send_state_to_player(self, player: PlayerSession) -> None:
        if player.ws is None:
            return
        payload = self.get_player_state_payload(player)
        ok = await self._send_safe(player.ws, payload)
        if not ok:
            player.ws = None
            player.connected = False

    async def broadcast_all(self) -> None:
        async with anyio.create_task_group() as tg:
            tg.start_soon(self.send_state_to_host)
            for p in self.active_players:
                tg.start_soon(self.send_state_to_player, p)

    def _cancel_timer(self) -> None:
        if self.timer_task and not self.timer_task.done():
            self.timer_task.cancel()
        self.timer_task = None

    async def start_question(self, index: int) -> None:
        self._cancel_timer()
        self.current_index = index
        self.phase = "question"
        self.question_started_at = time.monotonic()
        await self.broadcast_all()
        self.timer_task = asyncio.create_task(self._question_countdown_loop(index))

    async def _question_countdown_loop(self, q_idx: int) -> None:
        try:
            await asyncio.sleep(self.time_limit)
            if self.phase == "question" and self.current_index == q_idx:
                await self.reveal_current()
        except asyncio.CancelledError:
            return

    async def reveal_current(self) -> None:
        self._cancel_timer()
        if self.phase != "question":
            return
        q = self.current_question()
        if q is not None:
            # Reset streak for anyone who did not answer in time
            for p in self.active_players:
                if q.index not in p.answers:
                    p.streak = 0
        self.phase = "reveal"
        await self.broadcast_all()

    async def submit_answer(self, player: PlayerSession, choice: str) -> None:
        if self.phase != "question" or player.kicked:
            return
        q = self.current_question()
        if q is None or q.index in player.answers:
            return
        valid_letters = {m["letter"] for m in q.markers}
        if choice not in valid_letters:
            return

        elapsed = time.monotonic() - self.question_started_at
        remaining = max(0.0, self.time_limit - elapsed)
        is_correct = choice == q.correct_letter

        if is_correct:
            speed_score = round(500 + 500 * min(1.0, remaining / max(1, self.time_limit)))
            player.streak += 1
            streak_bonus = min(300, (player.streak - 1) * 100)
            gained = speed_score + streak_bonus
            player.score += gained
            player.correct_count += 1
        else:
            player.streak = 0
            gained = 0

        player.answers[q.index] = {
            "choice": choice,
            "is_correct": is_correct,
            "gained": gained,
        }

        await self.send_state_to_player(player)

        # Check if all online active players (WS or HTTP fallback) have answered -> reveal immediately
        online_active = [p for p in self.active_players if self.is_player_online(p)]
        if online_active and all(q.index in p.answers for p in online_active):
            await self.reveal_current()
        else:
            await self.send_state_to_host()

    async def next_step(self) -> None:
        if self.phase == "lobby":
            await self.start_question(0)
        elif self.phase == "question":
            await self.reveal_current()
        elif self.phase == "reveal":
            if self.current_index + 1 >= len(self.questions):
                self.phase = "podium"
            else:
                self.phase = "leaderboard"
            await self.broadcast_all()
        elif self.phase == "leaderboard":
            next_idx = self.current_index + 1
            if next_idx < len(self.questions):
                await self.start_question(next_idx)
            else:
                self.phase = "podium"
                await self.broadcast_all()

    async def end_game(self) -> None:
        self._cancel_timer()
        self.phase = "podium"
        await self.broadcast_all()

    async def send_reaction(self, player: PlayerSession, emoji: str) -> None:
        if self.phase != "podium" or player.kicked:
            return
        if emoji not in ALLOWED_REACTIONS:
            return
        now = time.monotonic()
        if now - player.last_reaction_at < 0.4:
            return
        player.last_reaction_at = now
        await self._send_safe(
            self.host_ws,
            {
                "type": "reaction",
                "id": uuid.uuid4().hex[:8],
                "emoji": emoji,
                "sender": player.name,
            },
        )

    async def kick_player(self, player_id: str) -> None:
        for p in self.players.values():
            if p.player_id == player_id:
                p.kicked = True
                p.connected = False
                await self._send_safe(p.ws, {"type": "kicked"})
                if p.ws:
                    try:
                        await p.ws.close(code=4003)
                    except Exception:
                        pass
                p.ws = None
                break
        await self.send_state_to_host()

    async def toggle_lock(self) -> None:
        self.locked = not self.locked
        await self.send_state_to_host()

    def export_csv(self) -> str:
        buf = io.StringIO()
        writer = csv.writer(buf)
        total_q = len(self.questions)
        writer.writerow(["O'rin", "Ism", "Umumiy ball", "To'g'ri javoblar", "Jami savollar", "Aniqlik (%)"])
        for row in self.ranking():
            acc = round((row["correct_count"] / total_q) * 100, 1) if total_q else 0.0
            writer.writerow([
                row["rank"],
                row["name"],
                row["score"],
                row["correct_count"],
                total_q,
                acc,
            ])
        return "\ufeff" + buf.getvalue()


class QuizRoomManager:
    def __init__(self) -> None:
        self.rooms: dict[str, QuizRoom] = {}
        self._catalog: dict[str, Any] | None = None

    def get_catalog(self) -> dict[str, Any]:
        if self._catalog is None:
            self._catalog = load_quiz_catalog()
        return self._catalog

    def _prune_old_rooms(self) -> None:
        cutoff = time.monotonic() - 6 * 3600
        stale = [pin for pin, r in self.rooms.items() if r.created_at < cutoff]
        for pin in stale:
            self.rooms[pin]._cancel_timer()
            del self.rooms[pin]

    def create_room(
        self,
        region_id: str,
        subregion_id: str = "all",
        question_count: int = 10,
        time_limit: int = 20,
    ) -> QuizRoom:
        self._prune_old_rooms()
        catalog = self.get_catalog()
        region, subregion, questions = _build_question_set(
            catalog, region_id, subregion_id, question_count
        )

        pin = "".join(str(random.randint(0, 9)) for _ in range(6))
        while pin in self.rooms or pin.startswith("0"):
            pin = "".join(str(random.randint(1, 9)) if i == 0 else str(random.randint(0, 9)) for i in range(6))

        host_token = secrets.token_urlsafe(24)
        room = QuizRoom(
            pin=pin,
            host_token=host_token,
            region=region,
            subregion=subregion,
            questions=questions,
            time_limit=time_limit,
        )
        self.rooms[pin] = room
        return room

    def get_room(self, pin: str) -> QuizRoom | None:
        return self.rooms.get(pin.strip())


quiz_manager = QuizRoomManager()


def build_assignment_questions(
    region_id: str, subregion_id: str = "all", question_count: int = 10
) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, Any]]]:
    """Generate freshly shuffled questions & randomized distractors per student attempt."""
    catalog = quiz_manager.get_catalog()
    region, subregion, questions = _build_question_set(
        catalog, region_id, subregion_id, question_count
    )
    serialized = [
        {
            "index": q.index,
            "item": q.item,
            "markers": q.markers,
            "correct_letter": q.correct_letter,
        }
        for q in questions
    ]
    return region, subregion, serialized
