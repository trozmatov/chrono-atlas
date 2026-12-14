"use client";

import React, { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  FastForward,
  Flame,
  Lock,
  LogOut,
  Music,
  Play,
  RotateCcw,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { API_BASE, getWsBaseUrl } from "@/lib/api";
import {
  playCorrect,
  playDrumroll,
  playPodiumStep,
  playTick,
  playVictory,
  startQuizMusic,
  stopQuizMusic,
} from "@/lib/quizAudio";
import {
  OPTION_STYLE,
  type KahootHostState,
  type QuizOptionLetter,
  type QuizRegionDef,
  type QuizSubregionDef,
} from "@/lib/quizTypes";
import { ConfettiOverlay } from "./ConfettiOverlay";
import { QuizMapCanvas } from "./QuizMapCanvas";

interface KahootHostProps {
  pin: string;
  hostToken: string;
  region: QuizRegionDef;
  subregion: QuizSubregionDef;
  geojson: GeoJSON.FeatureCollection;
  onNewGame: () => void;
  onBackToLobby: () => void;
}

const LETTERS: QuizOptionLetter[] = ["A", "B", "C", "D"];

export function KahootHost({
  pin,
  hostToken,
  region,
  subregion,
  geojson,
  onNewGame,
  onBackToLobby,
}: KahootHostProps) {
  const [state, setState] = useState<KahootHostState>({
    type: "state",
    phase: "lobby",
    pin,
    locked: false,
    players: [],
  });
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [localTimer, setLocalTimer] = useState(20);
  const [wsStatus, setWsStatus] = useState<"connecting" | "open" | "closed">("connecting");
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [podiumStage, setPodiumStage] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: string; sender: string; leftPct: number; durationMs: number }>
  >([]);
  const [reactionCount, setReactionCount] = useState(0);
  const podiumTimersRef = useRef<number[]>([]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(playUrl);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = playUrl;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const wsRef = useRef<WebSocket | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const lastPhaseRef = useRef<string>("lobby");

  const playUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/play?pin=${pin}`
      : `/play?pin=${pin}`;

  useEffect(() => {
    let unmounted = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;
    let pingId: number | null = null;

    const connectHost = () => {
      if (unmounted) return;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const wsUrl = `${getWsBaseUrl()}/ws/quiz/${pin}?role=host&token=${encodeURIComponent(
        hostToken
      )}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttempt = 0;
        setWsStatus("open");
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "state") {
            const next = msg as KahootHostState;
            setState(next);
            if (typeof next.remaining_seconds === "number") {
              setLocalTimer(next.remaining_seconds);
            }
            if (next.phase !== lastPhaseRef.current) {
              if (next.phase === "reveal") {
                playCorrect(soundRef.current);
              }
              lastPhaseRef.current = next.phase;
            }
          } else if (msg.type === "reaction" && msg.emoji) {
            const rid = String(msg.id || `${Date.now()}-${Math.random()}`);
            const durationMs = 2800 + Math.floor(Math.random() * 900);
            const item = {
              id: rid,
              emoji: String(msg.emoji),
              sender: String(msg.sender || ""),
              leftPct: 8 + Math.random() * 84,
              durationMs,
            };
            setFloatingReactions((prev) => [...prev.slice(-29), item]);
            setReactionCount((c) => c + 1);
            window.setTimeout(() => {
              setFloatingReactions((prev) => prev.filter((x) => x.id !== rid));
            }, durationMs + 120);
          }
        } catch {
          // ignore malformed message
        }
      };

      ws.onclose = (ev) => {
        if (pingId !== null) {
          window.clearInterval(pingId);
          pingId = null;
        }
        if (unmounted) return;
        setWsStatus("closed");
        if (ev.code === 4001 || ev.code === 4004) return;
        const delayMs = Math.min(4000, 1000 * Math.pow(2, reconnectAttempt));
        reconnectAttempt += 1;
        reconnectTimer = window.setTimeout(connectHost, delayMs);
      };

      if (pingId !== null) window.clearInterval(pingId);
      pingId = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ action: "ping" }));
        }
      }, 15000);
    };

    const handleWake = () => {
      if (document.visibilityState === "hidden" || unmounted) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reconnectAttempt = 0;
        connectHost();
      }
    };

    connectHost();
    document.addEventListener("visibilitychange", handleWake);
    window.addEventListener("online", handleWake);

    return () => {
      unmounted = true;
      document.removeEventListener("visibilitychange", handleWake);
      window.removeEventListener("online", handleWake);
      if (pingId !== null) window.clearInterval(pingId);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [pin, hostToken]);

  // Smooth local countdown ticking on Smartboard
  useEffect(() => {
    if (state.phase !== "question") return;
    const id = window.setInterval(() => {
      setLocalTimer((prev) => {
        if (prev <= 1) return 0;
        if (prev <= 6) playTick(soundRef.current);
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.phase, state.question_index]);

  // Background music for Smartboard Host: upbeat in Lobby & Question (fast in last 5s), pauses for Reveal/Podium SFX
  const isUrgentMusic = state.phase === "question" && localTimer <= 5;
  useEffect(() => {
    if (!soundEnabled || !musicEnabled) {
      stopQuizMusic();
      return;
    }
    if (state.phase === "lobby") {
      startQuizMusic("lobby");
    } else if (state.phase === "question") {
      startQuizMusic(isUrgentMusic ? "urgent" : "quiz");
    } else {
      stopQuizMusic();
    }
  }, [state.phase, soundEnabled, musicEnabled, isUrgentMusic]);

  useEffect(() => {
    return () => stopQuizMusic();
  }, []);

  // Dramatic step-by-step Podium reveal choreography
  useEffect(() => {
    podiumTimersRef.current.forEach((id) => window.clearTimeout(id));
    podiumTimersRef.current = [];

    if (state.phase !== "podium") {
      setPodiumStage(0);
      setFloatingReactions([]);
      setReactionCount(0);
      return;
    }

    const totalRanked = (state.leaderboard || []).length;
    const schedule = (ms: number, fn: () => void) => {
      const id = window.setTimeout(fn, ms);
      podiumTimersRef.current.push(id);
    };

    if (totalRanked >= 3) {
      playDrumroll(soundRef.current, 1.0);
      schedule(1100, () => {
        setPodiumStage(1);
        playPodiumStep(3, soundRef.current);
      });
      schedule(1450, () => playDrumroll(soundRef.current, 0.95));
      schedule(2450, () => {
        setPodiumStage(2);
        playPodiumStep(2, soundRef.current);
      });
      schedule(2850, () => playDrumroll(soundRef.current, 1.2));
      schedule(4150, () => {
        setPodiumStage(3);
        playVictory(soundRef.current);
      });
      schedule(4900, () => setPodiumStage(4));
    } else if (totalRanked === 2) {
      playDrumroll(soundRef.current, 1.0);
      schedule(1100, () => {
        setPodiumStage(2);
        playPodiumStep(2, soundRef.current);
      });
      schedule(1500, () => playDrumroll(soundRef.current, 1.1));
      schedule(2650, () => {
        setPodiumStage(3);
        playVictory(soundRef.current);
      });
      schedule(3400, () => setPodiumStage(4));
    } else {
      playDrumroll(soundRef.current, 1.05);
      schedule(1150, () => {
        setPodiumStage(3);
        playVictory(soundRef.current);
      });
      schedule(1900, () => setPodiumStage(4));
    }

    return () => {
      podiumTimersRef.current.forEach((id) => window.clearTimeout(id));
      podiumTimersRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  const skipPodiumReveal = () => {
    podiumTimersRef.current.forEach((id) => window.clearTimeout(id));
    podiumTimersRef.current = [];
    if (podiumStage < 3) {
      playVictory(soundRef.current);
    }
    setPodiumStage(4);
  };

  const sendAction = (action: string, extra: Record<string, unknown> = {}) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action, ...extra }));
    }
  };

  const activeBbox = state.question?.bbox || subregion.bbox;

  const renderReconnectBanner = () =>
    wsStatus !== "open" ? (
      <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-amber-600/95 border border-amber-300 text-xs font-bold text-white shadow-xl animate-pulse">
        {wsStatus === "connecting"
          ? "Serverga ulanmoqda..."
          : "Aloqa uzildi — qayta ulanmoqda..."}
      </div>
    ) : null;

  const renderConfirmEndModal = () =>
    confirmEndOpen ? (
      <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 text-center shadow-2xl">
          <h3 className="text-lg font-bold text-white">O&apos;yinni yakunlaysizmi?</h3>
          <p className="text-xs text-slate-400">
            Joriy ballar saqlanadi va barcha o&apos;quvchilarga yakuniy podium ko&apos;rsatiladi.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setConfirmEndOpen(false)}
              className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200"
            >
              Davom etish
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmEndOpen(false);
                sendAction("end_game");
              }}
              className="py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-bold text-white"
            >
              Ha, yakunlash
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmEndOpen(false);
              onBackToLobby();
            }}
            className="text-xs text-slate-400 hover:text-slate-200 underline pt-1"
          >
            Natijasiz bosh sahifaga chiqish
          </button>
        </div>
      </div>
    ) : null;

  // ---------------- LOBBY PHASE ----------------
  if (state.phase === "lobby") {
    const players = state.players || [];
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        {renderReconnectBanner()}
        <header className="h-16 px-6 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider text-indigo-400 font-bold">
              Onlayn Viktorina (Kahoot Rejimi)
            </div>
            <div className="text-lg font-black">
              {region.name_uz} • <span className="text-slate-400 font-semibold">{subregion.name_uz}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => sendAction("toggle_lock")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-bold transition ${
                state.locked
                  ? "bg-amber-600/20 border-amber-500 text-amber-300"
                  : "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
              }`}
            >
              {state.locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              <span>{state.locked ? "Lobbi qulflangan" : "Lobbini qulflash"}</span>
            </button>

            <button
              type="button"
              onClick={() => setMusicEnabled((m) => !m)}
              title={musicEnabled ? "Fon musiqasini o'chirish" : "Fon musiqasini yoqish"}
              className={`p-2.5 rounded-xl border transition ${
                musicEnabled && soundEnabled
                  ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-300 hover:bg-indigo-600/35"
                  : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-500"
              }`}
            >
              <Music className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="p-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200"
            >
              {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
            </button>

            <button
              type="button"
              onClick={onBackToLobby}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-bold text-slate-200"
            >
              <LogOut className="w-4 h-4" />
              <span>Chiqish</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Join PIN & QR Code */}
          <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-3xl p-7 text-center space-y-5 shadow-2xl">
            <div className="text-xs uppercase tracking-widest text-slate-400 font-bold">
              O&apos;quvchilar telefonida qo&apos;shilish uchun
            </div>

            <div className="bg-slate-950 border-2 border-indigo-500/60 rounded-2xl py-4 px-5">
              <div className="text-xs text-indigo-300 font-semibold mb-1">O&apos;YIN PIN-KODI</div>
              <div className="text-5xl sm:text-6xl font-black tracking-[0.18em] text-white font-mono">
                {pin}
              </div>
            </div>

            <div className="inline-block p-4 bg-white rounded-2xl shadow-lg">
              <QRCodeSVG value={playUrl} size={196} level="M" />
            </div>

            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-1.5 pl-3">
              <span className="text-xs text-slate-300 font-mono truncate flex-1 text-left">
                {playUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyLink}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  copiedLink
                    ? "bg-emerald-600 text-white"
                    : "bg-indigo-600 hover:bg-indigo-500 text-white"
                }`}
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Nusxalandi</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Nusxalash</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              disabled={players.length === 0 || wsStatus !== "open"}
              onClick={() => sendAction("start_game")}
              className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-black text-xl flex items-center justify-center gap-2.5 shadow-xl shadow-emerald-600/25 transition"
            >
              <Play className="w-6 h-6 fill-current" />
              <span>Boshlash ({players.length} o&apos;quvchi)</span>
            </button>
          </div>

          {/* Right: Live Connected Students */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-6 min-h-[420px] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <Users className="w-6 h-6 text-indigo-400" />
                <h2 className="text-xl font-black">Qo&apos;shilgan o&apos;quvchilar</h2>
              </div>
              <span className="px-3.5 py-1 rounded-full bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 font-bold text-sm">
                {players.length} ishtirokchi
              </span>
            </div>

            {players.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-400 space-y-2 py-12">
                <Users className="w-12 h-12 text-slate-700" />
                <p className="text-base font-semibold text-slate-300">
                  O&apos;quvchilar kutilmoqda...
                </p>
                <p className="text-xs max-w-sm">
                  O&apos;quvchilar QR-kodni skanerlab yoki /play sahifasida PIN-kod va ismini kiritib qo&apos;shiladi.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3 content-start">
                {players.map((pl) => (
                  <div
                    key={pl.player_id}
                    className={`flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border text-base font-bold transition ${
                      pl.connected
                        ? "bg-slate-800 border-slate-700 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-500"
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        pl.connected ? "bg-emerald-400" : "bg-slate-600"
                      }`}
                    />
                    <span>{pl.name}</span>
                    <button
                      type="button"
                      onClick={() => sendAction("kick_player", { player_id: pl.player_id })}
                      title="Chiqarib yuborish"
                      className="p-0.5 rounded-full text-slate-400 hover:text-red-400 hover:bg-slate-900"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ---------------- PODIUM PHASE ----------------
  if (state.phase === "podium") {
    const lb = state.leaderboard || [];
    const top1 = lb[0];
    const top2 = lb[1];
    const top3 = lb[2];
    const show3rd = podiumStage >= 1 && Boolean(top3);
    const show2nd = podiumStage >= 2 && Boolean(top2);
    const show1st = podiumStage >= 3;
    const showRest = podiumStage >= 4;
    const exportHref = `${API_BASE}/quiz/rooms/${pin}/export.csv?token=${encodeURIComponent(
      hostToken
    )}`;

    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <ConfettiOverlay active={show1st} />

        {/* Live Student Floating Emoji Reactions Layer */}
        <div className="fixed inset-0 z-30 pointer-events-none overflow-hidden">
          {floatingReactions.map((r) => (
            <div
              key={r.id}
              style={{
                left: `${r.leftPct}%`,
                bottom: "36px",
                animation: `podiumFloatReaction ${r.durationMs}ms cubic-bezier(0.22, 0.8, 0.36, 1) forwards`,
              }}
              className="absolute -translate-x-1/2 flex flex-col items-center gap-1 will-change-transform"
            >
              <span className="text-4xl sm:text-5xl drop-shadow-[0_6px_14px_rgba(0,0,0,0.6)]">
                {r.emoji}
              </span>
              {r.sender && (
                <span className="px-2 py-0.5 rounded-full bg-slate-900/90 border border-slate-700 text-[11px] font-bold text-slate-200 whitespace-nowrap shadow">
                  {r.sender}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Top-Right Controls: Skip Reveal + Sound */}
        <div className="fixed top-4 right-4 z-40 flex items-center gap-2">
          {!showRest && (
            <button
              type="button"
              onClick={skipPodiumReveal}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-100 shadow-lg transition"
            >
              <FastForward className="w-4 h-4 text-amber-300" />
              <span>Hammasini ochish</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="p-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 shadow-lg"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
          </button>
        </div>

        <div className="relative z-10 max-w-4xl w-full space-y-7 text-center">
          <div>
            <span className="text-xs uppercase tracking-widest px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold">
              {region.name_uz} • Yakuniy Natijalar
            </span>
            <h1 className="text-4xl sm:text-5xl font-black mt-3 tracking-tight">
              {show1st ? "G'oliblar Podiumi!" : "G'oliblar e'lon qilinmoqda..."}
            </h1>
            <div className="mt-2 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-slate-900/90 border border-slate-800 text-xs text-slate-300">
              <span>O&apos;quvchilar telefonidan reaksiya yuborishi mumkin 👏 🔥 🎉</span>
              {reactionCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-black">
                  {reactionCount} ta olqish!
                </span>
              )}
            </div>
          </div>

          {/* 2nd - 1st - 3rd Podium */}
          <div className="grid grid-cols-3 gap-4 items-end max-w-3xl mx-auto pt-4 min-h-[280px]">
            {/* 2nd Place */}
            {show2nd ? (
              <div
                style={{ animation: "podiumRise 650ms cubic-bezier(0.22, 1, 0.36, 1) forwards" }}
                className="bg-gradient-to-b from-slate-700/35 to-slate-900 border-2 border-slate-400/80 rounded-t-3xl p-5 flex flex-col items-center justify-end min-h-[205px] shadow-xl"
              >
                <div className="text-3xl mb-1">🥈</div>
                <div className="text-2xl font-black text-slate-200 mb-0.5">2</div>
                <div className="text-lg font-bold text-white truncate max-w-full">
                  {top2 ? top2.name : "—"}
                </div>
                <div className="text-2xl font-black text-slate-200 mt-1">
                  {top2 ? top2.score : 0}
                </div>
                <div className="text-xs text-slate-400">
                  {top2 ? `${top2.correct_count} to'g'ri` : ""}
                </div>
              </div>
            ) : (
              <div className="min-h-[205px] rounded-t-3xl border border-dashed border-slate-800/70 bg-slate-900/20 flex items-center justify-center text-slate-700 font-black text-3xl">
                2
              </div>
            )}

            {/* 1st Place */}
            {show1st ? (
              <div
                style={{ animation: "podiumRise 750ms cubic-bezier(0.22, 1, 0.36, 1) forwards" }}
                className="bg-gradient-to-b from-amber-500/35 via-amber-500/15 to-slate-900 border-2 border-amber-400 rounded-t-3xl p-6 flex flex-col items-center justify-end min-h-[268px] shadow-2xl shadow-amber-500/30 ring-2 ring-amber-300/30"
              >
                <Crown className="w-11 h-11 text-amber-300 mb-1 animate-bounce drop-shadow-[0_0_12px_rgba(251,191,36,0.8)]" />
                <div className="text-4xl font-black text-amber-300 mb-0.5">1</div>
                <div className="text-2xl font-black text-white truncate max-w-full">
                  {top1 ? top1.name : "—"}
                </div>
                <div className="text-3xl font-black text-amber-300 mt-1">
                  {top1 ? top1.score : 0}
                </div>
                <div className="text-xs text-amber-200/90 font-semibold">
                  {top1 ? `${top1.correct_count} to'g'ri` : ""}
                </div>
              </div>
            ) : (
              <div className="min-h-[268px] rounded-t-3xl border border-dashed border-amber-500/30 bg-slate-900/30 flex flex-col items-center justify-center gap-2 text-amber-500/40">
                <Crown className="w-9 h-9 animate-pulse" />
                <span className="font-black text-3xl">?</span>
              </div>
            )}

            {/* 3rd Place */}
            {show3rd ? (
              <div
                style={{ animation: "podiumRise 600ms cubic-bezier(0.22, 1, 0.36, 1) forwards" }}
                className="bg-gradient-to-b from-amber-700/30 to-slate-900 border-2 border-amber-600/80 rounded-t-3xl p-5 flex flex-col items-center justify-end min-h-[170px] shadow-lg"
              >
                <div className="text-2xl mb-1">🥉</div>
                <div className="text-2xl font-black text-amber-500 mb-0.5">3</div>
                <div className="text-lg font-bold text-white truncate max-w-full">
                  {top3 ? top3.name : "—"}
                </div>
                <div className="text-xl font-black text-amber-400 mt-1">
                  {top3 ? top3.score : 0}
                </div>
                <div className="text-xs text-slate-400">
                  {top3 ? `${top3.correct_count} to'g'ri` : ""}
                </div>
              </div>
            ) : (
              <div className="min-h-[170px] rounded-t-3xl border border-dashed border-slate-800/70 bg-slate-900/20 flex items-center justify-center text-slate-700 font-black text-3xl">
                3
              </div>
            )}
          </div>

          {/* Remaining Top Players + Action Buttons (appear once reveal completes) */}
          <div
            className={`space-y-6 transition-all duration-500 ${
              showRest ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"
            }`}
          >
            {lb.length > 3 && (
              <div className="max-w-xl mx-auto bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-2 text-left">
                {lb.slice(3, 8).map((r) => (
                  <div
                    key={r.player_id}
                    className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-950 text-sm"
                  >
                    <span className="font-bold text-slate-200">
                      {r.rank}. {r.name}
                    </span>
                    <span className="font-black text-indigo-300">{r.score} ball</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <a
                href={exportHref}
                className="flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition"
              >
                <Download className="w-4 h-4" />
                <span>Natijalarni CSV yuklab olish</span>
              </a>

              <button
                type="button"
                onClick={onNewGame}
                className="flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Yangi o&apos;yin</span>
              </button>

              <button
                type="button"
                onClick={onBackToLobby}
                className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-sm transition"
              >
                Bosh sahifaga qaytish
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- LEADERBOARD PHASE ----------------
  if (state.phase === "leaderboard") {
    const lb = state.leaderboard || [];
    const isLast = (state.question_index ?? 0) + 1 >= (state.total_questions ?? 1);
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        <header className="h-16 px-6 border-b border-slate-800 bg-slate-900 flex items-center justify-between">
          <div className="font-bold text-lg">
            Reyting jadvali • Savol {(state.question_index ?? 0) + 1} / {state.total_questions}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => sendAction("next_step")}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm"
            >
              <span>{isLast ? "Podiumni ko'rish" : "Keyingi savol"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmEndOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-950/70 hover:bg-red-900 border border-red-700/60 text-sm font-bold text-red-200"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Yakunlash</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-3xl w-full mx-auto p-6 space-y-3">
          {lb.slice(0, 10).map((r) => (
            <div
              key={r.player_id}
              className={`flex items-center justify-between px-5 py-3.5 rounded-2xl border ${
                r.rank === 1
                  ? "bg-amber-500/15 border-amber-400/70"
                  : r.rank === 2
                  ? "bg-slate-800/90 border-slate-500/60"
                  : r.rank === 3
                  ? "bg-amber-900/20 border-amber-700/60"
                  : "bg-slate-900 border-slate-800"
              }`}
            >
              <div className="flex items-center gap-4">
                <span className="w-8 h-8 rounded-full bg-slate-950 border border-slate-700 flex items-center justify-center font-black text-base">
                  {r.rank}
                </span>
                <span className="text-xl font-bold text-white">{r.name}</span>
                {r.streak >= 2 && (
                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/50 text-orange-300 text-xs font-bold">
                    <Flame className="w-3.5 h-3.5" />
                    {r.streak} seriya
                  </span>
                )}
              </div>
              <div className="text-2xl font-black text-indigo-300">{r.score}</div>
            </div>
          ))}
        </main>
        {renderConfirmEndModal()}
      </div>
    );
  }

  // ---------------- QUESTION & REVEAL PHASES ----------------
  const isReveal = state.phase === "reveal";
  const dist = state.distribution || {};
  const maxVotes = Math.max(1, ...LETTERS.map((l) => dist[l] || 0));
  const correctStyle = state.correct_letter ? OPTION_STYLE[state.correct_letter] : null;
  const activeCapital = isReveal ? state.capital_uz : state.question?.capital_uz;

  return (
    <div className="h-screen w-screen bg-slate-950 text-white flex flex-col overflow-hidden">
      {renderReconnectBanner()}
      {/* Top Question Banner (Centered) */}
      <header className="min-h-[88px] py-2.5 shrink-0 bg-slate-900 border-b border-slate-800 px-5 grid grid-cols-[1fr_auto_1fr] items-center gap-4 z-20">
        {/* Left: Question counter & region */}
        <div className="flex items-center gap-3 justify-self-start">
          <div className="px-3.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-bold text-slate-200 shrink-0">
            Savol {(state.question_index ?? 0) + 1} / {state.total_questions}
          </div>
          <div className="hidden xl:block text-left">
            <div className="text-xs font-bold text-slate-200 leading-tight">{region.name_uz}</div>
            <div className="text-[11px] text-slate-400 leading-tight">{subregion.name_uz}</div>
          </div>
        </div>

        {/* Center: Prominent Target Prompt Card */}
        <div className="justify-self-center text-center">
          <div
            className={`rounded-2xl px-7 py-2 shadow-xl border-2 transition-colors ${
              isReveal
                ? "bg-emerald-950/90 border-emerald-400/60"
                : "bg-slate-950 border-indigo-500/50"
            }`}
          >
            <div
              className={`text-[11px] uppercase tracking-[0.18em] font-bold ${
                isReveal ? "text-emerald-300" : "text-indigo-300"
              }`}
            >
              {isReveal ? "To'g'ri javob" : "Xaritadan toping"}
            </div>

            <div
              className={`${
                ((isReveal ? state.correct_name_uz : state.question?.name_uz) || "").length > 28
                  ? "text-base sm:text-xl lg:text-2xl max-w-xl"
                  : "text-2xl sm:text-3xl lg:text-4xl"
              } font-black text-white leading-tight tracking-tight flex items-center justify-center gap-2.5 mt-0.5`}
            >
              {isReveal && state.correct_letter && correctStyle && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-sm sm:text-base font-black text-white shadow"
                  style={{ backgroundColor: correctStyle.hex }}
                >
                  <span>{state.correct_letter}</span>
                  <span>{correctStyle.symbol}</span>
                </span>
              )}
              <span>{isReveal ? state.correct_name_uz : state.question?.name_uz}</span>
            </div>

            {region.id === "uzbekistan" && activeCapital && (
              <div className="text-xs sm:text-sm text-amber-300 font-semibold mt-0.5">
                Markazi: {activeCapital}
              </div>
            )}
            {region.id === "alliances" && activeCapital && (
              <div className="text-xs sm:text-sm text-sky-300 font-semibold mt-0.5">
                {activeCapital}
              </div>
            )}
          </div>
        </div>

        {/* Right: Answered count, Timer, Advance & Sound */}
        <div className="flex items-center gap-2.5 justify-self-end">
          {!isReveal ? (
            <>
              <div className="hidden md:block px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-bold text-indigo-300 whitespace-nowrap">
                {state.answered_count ?? 0} / {state.total_players ?? 0} javob berdi
              </div>
              <div
                className={`flex items-center gap-2 px-4 py-2 rounded-xl border font-black text-2xl min-w-[88px] justify-center ${
                  localTimer <= 5
                    ? "bg-red-600/25 border-red-500 text-red-300 animate-pulse"
                    : "bg-slate-950 border-slate-700 text-amber-300"
                }`}
              >
                <Clock className="w-5 h-5" />
                <span>{localTimer}s</span>
              </div>
              <button
                type="button"
                onClick={() => sendAction("next_step")}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-sm font-bold text-white whitespace-nowrap"
              >
                Vaqtni tugatish
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => sendAction("next_step")}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-base font-black text-white shadow-lg whitespace-nowrap"
            >
              <span>Reytingni ko&apos;rsatish</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setMusicEnabled((m) => !m)}
            title={musicEnabled ? "Fon musiqasini o'chirish" : "Fon musiqasini yoqish"}
            className={`p-2.5 rounded-xl border shrink-0 transition ${
              musicEnabled && soundEnabled
                ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-300 hover:bg-indigo-600/35"
                : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-500"
            }`}
          >
            <Music className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="p-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-500" />}
          </button>

          <button
            type="button"
            onClick={() => setConfirmEndOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-red-950/70 hover:bg-red-900 border border-red-700/60 text-xs font-bold text-red-200 shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Yakunlash</span>
          </button>
        </div>
      </header>

      {/* Map + Optional Reveal Distribution Chart */}
      <div className="flex-1 relative min-h-0">
        <QuizMapCanvas
          instanceId="kahoot-host-map"
          geojson={geojson}
          regionFilterId={region.id}
          subregionFilterId={subregion.id}
          bbox={
            region.id === "historical" || subregion.id === "non_member_odd_one"
              ? activeBbox
              : subregion.bbox
          }
          correctId={isReveal ? state.correct_item_id || null : null}
          hoverable={false}
          showSmallTargets={false}
          markers={state.markers || []}
          revealedLetter={isReveal ? state.correct_letter || null : null}
        />

        {/* Reveal Bar Chart Overlay */}
        {isReveal && (
          <div className="absolute bottom-5 left-5 z-20 bg-slate-950/95 backdrop-blur-md border border-slate-700 rounded-2xl p-4 w-80 shadow-2xl space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Javoblar taqsimoti ({state.total_players ?? 0} o&apos;quvchi)
            </div>
            {LETTERS.map((letter) => {
              const st = OPTION_STYLE[letter];
              const count = dist[letter] || 0;
              const pct = Math.round((count / maxVotes) * 100);
              const isWinner = letter === state.correct_letter;
              return (
                <div key={letter} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <span
                        className="inline-flex items-center justify-center w-6 h-6 rounded text-white text-xs"
                        style={{ backgroundColor: st.hex }}
                      >
                        {st.symbol}
                      </span>
                      <span>Variant {letter}</span>
                      {isWinner && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    </span>
                    <span className="text-white">{count} ta</span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(count > 0 ? 10 : 0, pct)}%`,
                        backgroundColor: isWinner ? "#22c55e" : st.hex,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {renderConfirmEndModal()}
    </div>
  );
}
