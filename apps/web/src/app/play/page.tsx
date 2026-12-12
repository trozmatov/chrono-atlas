"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  Loader2,
  LogOut,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { API_BASE, getWsBaseUrl } from "@/lib/api";
import {
  OPTION_STYLE,
  type KahootPlayerState,
  type QuizOptionLetter,
} from "@/lib/quizTypes";
import { QuizMapCanvas } from "@/components/quiz/QuizMapCanvas";
import { ConfettiOverlay } from "@/components/quiz/ConfettiOverlay";

const STORAGE_KEY = "chronoatlas_play_session";
const REACTIONS = ["👏", "🔥", "🎉", "👑", "💯"] as const;

interface StoredPlaySession {
  pin: string;
  name: string;
  session_token: string;
}

function StudentPlayInner() {
  const searchParams = useSearchParams();
  const initialPin = searchParams.get("pin") || "";

  const [pinInput, setPinInput] = useState(initialPin);
  const [nameInput, setNameInput] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kickedMsg, setKickedMsg] = useState(false);

  const [connectedSession, setConnectedSession] = useState<StoredPlaySession | null>(null);
  const [playerState, setPlayerState] = useState<KahootPlayerState | null>(null);
  const [localTimer, setLocalTimer] = useState(20);
  const [geojson, setGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [sentReactionCount, setSentReactionCount] = useState(0);
  const [recentEmoji, setRecentEmoji] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const geojsonCacheRef = useRef<Record<string, GeoJSON.FeatureCollection>>({});
  const lastReactionRef = useRef(0);

  const connectWebSocket = (pin: string, name: string, existingToken = "") => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const params = new URLSearchParams({
      role: "player",
      name,
      session_token: existingToken,
    });
    const ws = new WebSocket(`${getWsBaseUrl()}/ws/quiz/${pin}?${params.toString()}`);
    wsRef.current = ws;

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === "error") {
          setError(msg.detail || "Ulanishda xatolik");
          setJoining(false);
          ws.close();
          return;
        }
        if (msg.type === "kicked") {
          window.localStorage.removeItem(STORAGE_KEY);
          setKickedMsg(true);
          setConnectedSession(null);
          setPlayerState(null);
          ws.close();
          return;
        }
        if (msg.type === "joined") {
          const sess: StoredPlaySession = {
            pin: msg.pin,
            name: msg.name,
            session_token: msg.session_token,
          };
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sess));
          setConnectedSession(sess);
          setJoining(false);
          setError(null);
          return;
        }
        if (msg.type === "state") {
          const next = msg as KahootPlayerState;
          setPlayerState(next);
          if (typeof next.remaining_seconds === "number") {
            setLocalTimer(next.remaining_seconds);
          }
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onclose = (ev) => {
      // Auto-reconnect on transient mobile drop if not kicked / rejected
      if (ev.code === 1006 || ev.code === 1001) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          try {
            const saved = JSON.parse(raw) as StoredPlaySession;
            window.setTimeout(() => {
              connectWebSocket(saved.pin, saved.name, saved.session_token);
            }, 1500);
          } catch {
            // ignore
          }
        }
      }
    };
  };

  // Attempt seamless auto-reconnect if student refreshes mobile browser during an active game
  useEffect(() => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as StoredPlaySession;
      if (initialPin && saved.pin !== initialPin) {
        window.localStorage.removeItem(STORAGE_KEY);
        return;
      }
      fetch(`${API_BASE}/quiz/rooms/${saved.pin}/info`)
        .then((r) => {
          if (!r.ok) throw new Error("closed");
          connectWebSocket(saved.pin, saved.name, saved.session_token);
        })
        .catch(() => {
          window.localStorage.removeItem(STORAGE_KEY);
        });
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown bar during question
  useEffect(() => {
    if (playerState?.phase !== "question") return;
    const id = window.setInterval(() => {
      setLocalTimer((p) => (p > 0 ? p - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [playerState?.phase, playerState?.question_index]);

  // Preload region GeoJSON while in lobby / question so map renders immediately on mobile
  const activeGeojsonUrl = playerState?.region?.geojson_url;
  useEffect(() => {
    if (!activeGeojsonUrl) return;
    const cached = geojsonCacheRef.current[activeGeojsonUrl];
    if (cached) {
      setGeojson(cached);
      return;
    }
    let cancelled = false;
    fetch(activeGeojsonUrl)
      .then((res) => {
        if (!res.ok) throw new Error("geojson");
        return res.json() as Promise<GeoJSON.FeatureCollection>;
      })
      .then((data) => {
        if (cancelled) return;
        geojsonCacheRef.current[activeGeojsonUrl] = data;
        setGeojson(data);
      })
      .catch(() => {
        // ignore transient network failure
      });
    return () => {
      cancelled = true;
    };
  }, [activeGeojsonUrl]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pinInput.trim();
    const cleanName = nameInput.trim();
    if (!cleanPin || !cleanName) return;

    setJoining(true);
    setError(null);
    setKickedMsg(false);

    try {
      const res = await fetch(`${API_BASE}/quiz/rooms/${encodeURIComponent(cleanPin)}/info`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Bunday PIN-kodli o'yin topilmadi.");
      }
      const info = await res.json();
      if (info.locked) {
        throw new Error("Bu xona o'qituvchi tomonidan qulflangan.");
      }
      connectWebSocket(cleanPin, cleanName);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Qo'shilib bo'lmadi.");
      setJoining(false);
    }
  };

  const submitChoice = (choice: QuizOptionLetter) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ action: "submit_answer", choice }));
  };

  const leaveGame = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    if (wsRef.current) wsRef.current.close();
    setConnectedSession(null);
    setPlayerState(null);
    setSentReactionCount(0);
  };

  const sendReaction = (emoji: string) => {
    const now = Date.now();
    if (now - lastReactionRef.current < 400) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    lastReactionRef.current = now;
    ws.send(JSON.stringify({ action: "send_reaction", emoji }));
    setSentReactionCount((c) => c + 1);
    setRecentEmoji(emoji);
    window.setTimeout(() => {
      setRecentEmoji((cur) => (cur === emoji ? null : cur));
    }, 280);
  };

  // ---------------- JOIN SCREEN ----------------
  if (!connectedSession || !playerState) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 mx-auto">
              <Gamepad2 className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-black">Xarita Viktorinasi</h1>
            <p className="text-xs text-slate-400">
              Doskadagi PIN-kodni va ismingizni kiriting
            </p>
          </div>

          {kickedMsg && (
            <div className="p-3 rounded-xl bg-amber-950/70 border border-amber-600/60 text-xs text-amber-200 text-center">
              O&apos;qituvchi sizni xonadan chiqardi.
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-950/70 border border-red-600/60 text-xs text-red-200 text-center">
              {error}
            </div>
          )}

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1">PIN-kod</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full text-center text-2xl font-black tracking-[0.25em] rounded-2xl bg-slate-950 border-2 border-slate-700 focus:border-indigo-500 py-3 text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1">Ismingiz</label>
              <input
                type="text"
                maxLength={30}
                required
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Masalan: Jasur"
                className="w-full text-center text-lg font-bold rounded-2xl bg-slate-950 border-2 border-slate-700 focus:border-indigo-500 py-3 px-4 text-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={joining}
              className="w-full py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-black text-lg shadow-xl shadow-indigo-600/25 transition"
            >
              {joining ? "Ulanmoqda..." : "Qo'shilish"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ---------------- WAITING LOBBY ----------------
  if (playerState.phase === "lobby") {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-5">
        <div className="w-20 h-20 rounded-full bg-emerald-600/20 border-2 border-emerald-400 flex items-center justify-center text-emerald-400 animate-pulse">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <div>
          <span className="text-xs uppercase tracking-widest text-indigo-400 font-bold">
            PIN: {connectedSession.pin}
          </span>
          <h1 className="text-3xl font-black mt-1">Siz o&apos;yindasiz!</h1>
          <p className="text-xl font-bold text-emerald-300 mt-2">{connectedSession.name}</p>
        </div>
        <p className="text-sm text-slate-400 max-w-xs">
          O&apos;qituvchi katta ekranda o&apos;yinni boshlashini kuting...
        </p>
        <button
          type="button"
          onClick={leaveGame}
          className="text-xs text-slate-500 underline pt-4"
        >
          Chiqish
        </button>
      </div>
    );
  }

  // ---------------- QUESTION & REVEAL PHASES (KAHOOT MOBILE UX + RESPONSIVE MAP) ----------------
  if (playerState.phase === "question" || playerState.phase === "reveal") {
    const isReveal = playerState.phase === "reveal";
    const isCorrect = Boolean(playerState.is_correct);
    const submitted = playerState.submitted_choice;
    const options = playerState.options || ["A", "B", "C", "D"];
    const regionId = playerState.region?.id || "world";
    const subregionId = playerState.subregion?.id || "all";
    const activeBbox: [number, number, number, number] =
      (regionId === "historical"
        ? isReveal
          ? playerState.bbox
          : playerState.question?.bbox
        : undefined) ||
      playerState.subregion?.bbox || [-180, -60, 180, 75];
    const correctStyle = playerState.correct_letter
      ? OPTION_STYLE[playerState.correct_letter]
      : null;

    const totalLimit = Math.max(1, playerState.time_limit ?? 20);
    const timerPct = Math.max(0, Math.min(100, (localTimer / totalLimit) * 100));
    const timerBarColor =
      localTimer <= 5
        ? "bg-red-600 animate-pulse"
        : localTimer <= 10
        ? "bg-amber-500"
        : "bg-violet-600";

    return (
      <div className="h-[100dvh] w-screen bg-slate-950 text-white flex flex-col items-center overflow-hidden">
        <div className="w-full max-w-[540px] h-full flex flex-col bg-slate-950 sm:bg-slate-900/40 sm:border-x sm:border-slate-800/80 overflow-hidden">
          {/* 1. Top Navigation Bar */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-1.5 z-20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={leaveGame}
                title="O'yindan chiqish"
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Chiqish</span>
              </button>
              <span className="text-xs font-black text-slate-300">
                {(playerState.question_index ?? 0) + 1} / {playerState.total_questions}
              </span>
            </div>

            <div className="px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] font-bold text-indigo-300 truncate max-w-[180px]">
              {playerState.region?.name_uz || playerState.region_name_uz || "Viktorina"}
            </div>

            {(playerState.streak ?? 0) >= 2 ? (
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300 text-xs font-black">
                <Flame className="w-3.5 h-3.5" />
                <span>{playerState.streak}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Jonli</span>
              </div>
            )}
          </div>

          {/* 2. Centered Question Header or Reveal Result Banner */}
          <div className="shrink-0 px-4 pb-2 z-20">
            {!isReveal ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-2 text-center shadow-lg">
                <div className="text-[10px] uppercase tracking-[0.18em] text-indigo-300 font-bold">
                  Xaritadan toping
                </div>
                <div className="text-xl sm:text-2xl font-black text-white leading-tight mt-0.5">
                  {playerState.question?.name_uz}
                </div>
                {regionId === "uzbekistan" && playerState.question?.capital_uz && (
                  <div className="text-xs text-amber-300 font-semibold mt-0.5">
                    Markazi: {playerState.question.capital_uz}
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`rounded-2xl px-4 py-2.5 border flex items-center justify-between gap-2 shadow-lg ${
                  isCorrect
                    ? "bg-emerald-950/95 border-emerald-500/60"
                    : "bg-red-950/95 border-red-500/60"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isCorrect ? (
                    <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-7 h-7 text-red-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-base font-black text-white leading-tight">
                      {isCorrect ? `Ajoyib! +${playerState.gained ?? 0} ball` : "Xato / Vaqt tugadi"}
                    </div>
                    <div className="text-xs text-slate-200 flex items-center gap-1.5 flex-wrap mt-0.5">
                      <span>To&apos;g&apos;ri:</span>
                      {playerState.correct_letter && correctStyle && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-black text-white"
                          style={{ backgroundColor: correctStyle.hex }}
                        >
                          {playerState.correct_letter} {correctStyle.symbol}
                        </span>
                      )}
                      <strong>{playerState.correct_name_uz}</strong>
                    </div>
                  </div>
                </div>

                <span className="shrink-0 px-2.5 py-1 rounded-xl bg-slate-950/70 border border-slate-700/80 text-xs font-black text-slate-200">
                  {playerState.rank ?? 1}/{playerState.total_players ?? 1}-o&apos;rin
                </span>
              </div>
            )}
          </div>

          {/* 3. Framed Interactive Map Card */}
          <div className="flex-1 min-h-[180px] px-4 py-1 flex flex-col">
            <div className="relative flex-1 w-full rounded-2xl overflow-hidden border-2 border-slate-700/80 shadow-xl bg-sky-100">
              <QuizMapCanvas
                instanceId="student-play-map"
                geojson={geojson}
                regionFilterId={regionId}
                subregionFilterId={subregionId}
                bbox={activeBbox}
                correctId={isReveal ? playerState.correct_item_id || null : null}
                hoverable={false}
                compactMarkers={true}
                markers={playerState.markers || []}
                revealedLetter={isReveal ? playerState.correct_letter || null : null}
              />
              {!geojson && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/50 pointer-events-none">
                  <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900/95 border border-slate-700 text-xs font-semibold text-slate-200">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                    <span>Xarita yuklanmoqda...</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. Signature Kahoot 2x2 Answer Tiles (Persistent across submit & reveal) */}
          <div className="shrink-0 px-4 pt-2 pb-2 z-20">
            <div className="grid grid-cols-2 gap-2.5">
              {options.map((letter) => {
                const st = OPTION_STYLE[letter];
                const isSelected = submitted === letter;
                const isAnswer = isReveal && playerState.correct_letter === letter;
                const isWrongPick =
                  isReveal && playerState.your_choice === letter && !isCorrect;

                let tileStateClass = "";
                if (!isReveal) {
                  if (submitted) {
                    tileStateClass = isSelected
                      ? "ring-4 ring-white shadow-xl"
                      : "opacity-35 cursor-not-allowed";
                  } else {
                    tileStateClass = `${st.hover} active:translate-y-0.5 active:border-b-2 cursor-pointer`;
                  }
                } else {
                  if (isAnswer) {
                    tileStateClass = "ring-4 ring-emerald-300 brightness-110 shadow-xl";
                  } else if (isWrongPick) {
                    tileStateClass = "ring-2 ring-red-300 opacity-75";
                  } else {
                    tileStateClass = "opacity-25";
                  }
                }

                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={isReveal || Boolean(submitted)}
                    onClick={() => submitChoice(letter)}
                    className={`relative h-[72px] sm:h-[82px] rounded-2xl border-b-[5px] ${st.bg} ${st.border} flex items-center justify-center text-white shadow-lg transition-all ${tileStateClass}`}
                  >
                    {/* Top-left Kahoot shape icon */}
                    <span className="absolute top-2 left-2.5 text-sm sm:text-base opacity-95 leading-none">
                      {st.symbol}
                    </span>

                    {/* Floating badge on selected / revealed tile */}
                    {((!isReveal && isSelected) || isAnswer) && (
                      <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center shadow-md">
                        <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                      </span>
                    )}
                    {isWrongPick && (
                      <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-red-600 border-2 border-white flex items-center justify-center shadow-md">
                        <X className="w-3.5 h-3.5 text-white stroke-[3]" />
                      </span>
                    )}

                    <span className="text-2xl sm:text-3xl font-black tracking-tight">
                      {letter}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Full-Width Animated Kahoot Countdown Bar */}
          <div className="shrink-0 px-4 pb-2 z-20">
            {!isReveal ? (
              <div className="h-7 w-full rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden relative flex items-center">
                <div
                  className={`h-full rounded-full transition-all duration-1000 ease-linear ${timerBarColor}`}
                  style={{ width: `${timerPct}%` }}
                />
                <div className="absolute inset-0 px-3 flex items-center justify-between text-xs font-black text-white drop-shadow">
                  <span className="truncate">
                    {submitted ? `Javob yuborildi (${submitted}) — kutilmoqda...` : "Vaqt"}
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{localTimer}s</span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="h-7 w-full rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-xs font-bold text-slate-300">
                Katta ekranga qarang — keyingi bosqichni kuting...
              </div>
            )}
          </div>

          {/* 6. Bottom Player Status Footer (Name + Dark Score Pill) */}
          <footer className="shrink-0 bg-slate-900 border-t border-slate-800 px-4 py-2.5 flex items-center justify-between gap-3 z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-indigo-600/30 border border-indigo-400/50 flex items-center justify-center text-xs font-black text-indigo-200 shrink-0 uppercase">
                {connectedSession.name.charAt(0)}
              </div>
              <span className="font-black text-base text-white truncate">
                {connectedSession.name}
              </span>
            </div>

            <div className="bg-slate-950 border border-slate-700 rounded-xl px-4 py-1.5 font-black text-base text-white shrink-0">
              {playerState.score ?? 0} ball
            </div>
          </footer>
        </div>
      </div>
    );
  }

  // ---------------- LEADERBOARD PHASE ----------------
  if (playerState.phase === "leaderboard") {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-5">
        <div className="w-full max-w-xs bg-slate-900/90 border border-slate-700 rounded-3xl p-5 space-y-3">
          <div className="text-sm text-slate-400">{connectedSession.name}</div>
          <div className="text-4xl font-black text-indigo-300">{playerState.score ?? 0} ball</div>
          <div className="flex items-center justify-center gap-3 text-sm font-bold">
            <span className="px-3 py-1 rounded-full bg-slate-800">
              O&apos;rningiz: {playerState.rank ?? 1} / {playerState.total_players ?? 1}
            </span>
            {(playerState.streak ?? 0) >= 2 && (
              <span className="flex items-center gap-1 px-3 py-1 rounded-full bg-orange-500/20 text-orange-300">
                <Flame className="w-4 h-4" /> {playerState.streak}
              </span>
            )}
          </div>
        </div>

        <p className="text-xs opacity-70">Katta ekranga qarang — keyingi savolni kuting...</p>
      </div>
    );
  }

  // ---------------- FINAL PODIUM RANK SCREEN ----------------
  const rank = playerState.rank ?? 1;
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-5 relative overflow-hidden">
      <ConfettiOverlay active={rank <= 3} />

      <div className="relative z-10 w-full max-w-sm flex flex-col items-center space-y-5">
        <div
          className={`w-20 h-20 rounded-3xl border flex items-center justify-center ${
            rank === 1
              ? "bg-amber-500/25 border-amber-400 text-amber-300 shadow-lg shadow-amber-500/20"
              : rank <= 3
              ? "bg-indigo-500/20 border-indigo-400 text-indigo-300"
              : "bg-slate-800 border-slate-700 text-slate-300"
          }`}
        >
          {rank <= 3 ? <Trophy className="w-11 h-11" /> : <Award className="w-11 h-11" />}
        </div>

        <div>
          <div className="text-xs uppercase tracking-widest text-indigo-400 font-bold">
            O&apos;yin yakunlandi!
          </div>
          <h1 className="text-4xl font-black mt-1">
            {rank === 1 ? "🥇 1-o'rin!" : rank === 2 ? "🥈 2-o'rin!" : rank === 3 ? "🥉 3-o'rin!" : `${rank}-o'rin!`}
          </h1>
          <p className="text-lg font-bold text-slate-300 mt-1">{connectedSession.name}</p>
        </div>

        <div className="w-full bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-1.5 shadow-xl">
          <div className="text-4xl font-black text-indigo-300">{playerState.score ?? 0}</div>
          <div className="text-xs text-slate-400">
            {playerState.correct_count ?? 0} / {playerState.total_questions ?? 0} ta to&apos;g&apos;ri javob
          </div>
        </div>

        {/* Live Emoji Reactions to Smartboard */}
        <div className="w-full bg-slate-900/90 border border-slate-800 rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-300">Katta ekranga olqish yuboring!</span>
            {sentReactionCount > 0 && (
              <span className="text-amber-300 font-black">{sentReactionCount} ta</span>
            )}
          </div>
          <div className="grid grid-cols-5 gap-2">
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => sendReaction(emoji)}
                className={`h-12 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-90 border border-slate-700 text-2xl flex items-center justify-center transition ${
                  recentEmoji === emoji ? "scale-110 ring-2 ring-amber-400 bg-slate-700" : ""
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={leaveGame}
          className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-base transition"
        >
          Yangi o&apos;yinga qo&apos;shilish
        </button>
      </div>
    </div>
  );
}

export default function StudentPlayPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center">
          Yuklanmoqda...
        </div>
      }
    >
      <StudentPlayInner />
    </Suspense>
  );
}
