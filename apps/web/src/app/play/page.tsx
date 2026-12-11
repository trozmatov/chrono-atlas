"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  Loader2,
  Trophy,
  XCircle,
} from "lucide-react";
import { API_BASE, getWsBaseUrl } from "@/lib/api";
import {
  OPTION_STYLE,
  type KahootPlayerState,
  type QuizOptionLetter,
} from "@/lib/quizTypes";
import { QuizMapCanvas } from "@/components/quiz/QuizMapCanvas";

const STORAGE_KEY = "chronoatlas_play_session";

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

  const wsRef = useRef<WebSocket | null>(null);
  const geojsonCacheRef = useRef<Record<string, GeoJSON.FeatureCollection>>({});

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

  // ---------------- QUESTION & REVEAL PHASES (INTERACTIVE MAP + 4 BUTTONS) ----------------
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

    return (
      <div className="h-[100dvh] w-screen bg-slate-950 text-white flex flex-col overflow-hidden">
        {/* Top Prompt / Result Banner */}
        {!isReveal ? (
          <header className="shrink-0 bg-slate-900 border-b border-slate-800 px-3.5 py-2.5 space-y-2 z-20">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2.5 py-0.5 rounded-lg bg-slate-950 border border-slate-700 font-bold text-indigo-300 shrink-0">
                  Savol {(playerState.question_index ?? 0) + 1}/{playerState.total_questions}
                </span>
                <span className="text-slate-300 font-semibold truncate">{connectedSession.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-black text-white">{playerState.score ?? 0} ball</span>
                <div
                  className={`flex items-center gap-1 px-2.5 py-0.5 rounded-lg font-black text-sm ${
                    localTimer <= 5
                      ? "bg-red-600 text-white animate-pulse"
                      : "bg-slate-950 border border-slate-700 text-amber-300"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{localTimer}s</span>
                </div>
              </div>
            </div>

            <div className="bg-slate-950 border border-indigo-500/40 rounded-xl px-3 py-1.5 text-center">
              <div className="text-[10px] uppercase tracking-widest text-indigo-300 font-bold">
                Xaritadan toping
              </div>
              <div className="text-lg sm:text-xl font-black text-white leading-tight">
                {playerState.question?.name_uz}
              </div>
              {regionId === "uzbekistan" && playerState.question?.capital_uz && (
                <div className="text-[11px] text-amber-300 font-medium">
                  Markazi: {playerState.question.capital_uz}
                </div>
              )}
            </div>
          </header>
        ) : (
          <header
            className={`shrink-0 border-b px-3.5 py-2.5 z-20 ${
              isCorrect
                ? "bg-emerald-950 border-emerald-700/70"
                : "bg-red-950 border-red-700/70"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isCorrect ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-7 h-7 text-red-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-black leading-tight truncate">
                    {isCorrect ? `To'g'ri! +${playerState.gained ?? 0} ball` : "Xato / Vaqt tugadi"}
                  </div>
                  <div className="text-xs text-slate-200 flex items-center gap-1.5 flex-wrap">
                    <span>To&apos;g&apos;ri javob:</span>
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

              <div className="text-right shrink-0">
                <div className="text-sm font-black text-indigo-200">
                  {playerState.score ?? 0} ball
                </div>
                <div className="flex items-center justify-end gap-1.5 text-[11px] font-bold text-slate-300">
                  <span>
                    {playerState.rank ?? 1}/{playerState.total_players ?? 1}-o&apos;rin
                  </span>
                  {(playerState.streak ?? 0) >= 2 && (
                    <span className="inline-flex items-center gap-0.5 text-orange-300">
                      <Flame className="w-3 h-3" /> {playerState.streak}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </header>
        )}

        {/* Middle Interactive Map */}
        <div className="flex-1 relative min-h-0">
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

        {/* Bottom 2x2 Thumb Buttons or Status Strip */}
        <div className="shrink-0 bg-slate-900 border-t border-slate-800 p-2.5 sm:p-3 z-20">
          {!isReveal ? (
            submitted ? (
              <div className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-2xl bg-slate-950 border border-slate-800 text-center">
                <Loader2 className="w-5 h-5 text-indigo-400 animate-spin shrink-0" />
                <div className="text-sm font-bold text-white">
                  Javob yuborildi ({submitted}) — qolganlar kutilmoqda...
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {options.map((letter) => {
                  const st = OPTION_STYLE[letter];
                  return (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => submitChoice(letter)}
                      className={`${st.bg} ${st.hover} border-b-4 ${st.border} active:translate-y-0.5 rounded-2xl py-3 sm:py-4 flex items-center justify-center gap-2.5 text-white shadow-lg transition`}
                    >
                      <span className="text-2xl sm:text-3xl leading-none">{st.symbol}</span>
                      <span className="text-xl sm:text-2xl font-black">{letter}</span>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div className="text-center text-xs font-semibold text-slate-300 py-1.5">
              Katta ekranga qarang — keyingi bosqichni kuting...
            </div>
          )}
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
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-6">
      <div className="w-20 h-20 rounded-3xl bg-amber-500/20 border border-amber-400 flex items-center justify-center text-amber-400">
        {rank <= 3 ? <Trophy className="w-11 h-11" /> : <Award className="w-11 h-11" />}
      </div>
      <div>
        <div className="text-xs uppercase tracking-widest text-indigo-400 font-bold">
          O&apos;yin yakunlandi!
        </div>
        <h1 className="text-4xl font-black mt-1">{rank}-o&apos;rin!</h1>
        <p className="text-lg font-bold text-slate-300 mt-1">{connectedSession.name}</p>
      </div>

      <div className="w-full max-w-xs bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-2">
        <div className="text-4xl font-black text-indigo-300">{playerState.score ?? 0}</div>
        <div className="text-xs text-slate-400">
          {playerState.correct_count ?? 0} / {playerState.total_questions ?? 0} ta to&apos;g&apos;ri javob
        </div>
      </div>

      <button
        type="button"
        onClick={leaveGame}
        className="px-6 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-base"
      >
        Yangi o&apos;yinga qo&apos;shilish
      </button>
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
