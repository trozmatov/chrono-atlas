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
  Map as MapIcon,
  RefreshCw,
  Trophy,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import { API_BASE, getWsBaseUrl } from "@/lib/api";
import { vibrateReveal, vibrateTap } from "@/lib/quizAudio";
import {
  OPTION_STYLE,
  type KahootPlayerState,
  type QuizOptionLetter,
} from "@/lib/quizTypes";
import { QuizMapCanvas } from "@/components/quiz/QuizMapCanvas";
import { ConfettiOverlay } from "@/components/quiz/ConfettiOverlay";

const STORAGE_KEY = "chronoatlas_play_session";
const REACTIONS = ["👏", "🔥", "🎉", "👑", "💯"] as const;

type ConnMode = "ws" | "http" | "reconnecting" | "offline";

interface StoredPlaySession {
  pin: string;
  name: string;
  session_token: string;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(id);
  }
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
  const [geoFailed, setGeoFailed] = useState(false);
  const [sentReactionCount, setSentReactionCount] = useState(0);
  const [recentEmoji, setRecentEmoji] = useState<string | null>(null);
  const [connMode, setConnMode] = useState<ConnMode>("offline");
  const [hideMap, setHideMap] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<QuizOptionLetter | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const geojsonCacheRef = useRef<Record<string, GeoJSON.FeatureCollection>>({});
  const lastReactionRef = useRef(0);
  const sessionRef = useRef<StoredPlaySession | null>(null);
  sessionRef.current = connectedSession;
  const connModeRef = useRef<ConnMode>(connMode);
  connModeRef.current = connMode;
  const manualCloseRef = useRef(false);
  const unmountedRef = useRef(false);
  const wsFailCountRef = useRef(0);
  const lastPongRef = useRef(Date.now());
  const pingTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const handshakeTimerRef = useRef<number | null>(null);
  const answerSafetyTimerRef = useRef<number | null>(null);
  const lastVibratedRevealRef = useRef<string | null>(null);

  const clearWsTimers = () => {
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (handshakeTimerRef.current !== null) {
      window.clearTimeout(handshakeTimerRef.current);
      handshakeTimerRef.current = null;
    }
  };

  const applyPlayerState = (next: KahootPlayerState) => {
    setPlayerState(next);
    if (typeof next.remaining_seconds === "number") {
      setLocalTimer(next.remaining_seconds);
    }
    if (next.submitted_choice || next.phase !== "question") {
      setPendingChoice(null);
    }
  };

  const handleRoomClosedOrMissing = (message: string) => {
    manualCloseRef.current = true;
    clearWsTimers();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    window.localStorage.removeItem(STORAGE_KEY);
    setConnectedSession(null);
    setPlayerState(null);
    setConnMode("offline");
    setJoining(false);
    setError(message);
  };

  const handleKicked = () => {
    manualCloseRef.current = true;
    clearWsTimers();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    window.localStorage.removeItem(STORAGE_KEY);
    setKickedMsg(true);
    setConnectedSession(null);
    setPlayerState(null);
    setConnMode("offline");
    setJoining(false);
  };

  const joinViaHttp = async (
    pin: string,
    name: string,
    existingToken = ""
  ): Promise<boolean> => {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/quiz/rooms/${encodeURIComponent(pin)}/join`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, session_token: existingToken }),
        },
        8000
      );
      if (res.status === 404) {
        handleRoomClosedOrMissing("O'yin xonasi topilmadi yoki yopilgan.");
        return false;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (err.detail === "kicked") {
          handleKicked();
          return false;
        }
        throw new Error(err.detail || "Qo'shilib bo'lmadi.");
      }
      const data = await res.json();
      const sess: StoredPlaySession = {
        pin: data.pin,
        name: data.name,
        session_token: data.session_token,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sess));
      setConnectedSession(sess);
      if (data.state) {
        applyPlayerState(data.state as KahootPlayerState);
      }
      setConnMode("http");
      setJoining(false);
      setError(null);
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Tarmoqqa ulanib bo'lmadi.");
      setJoining(false);
      return false;
    }
  };

  const connectWebSocket = (
    pin: string,
    name: string,
    existingToken = "",
    allowHttpFallbackOnInitial = false
  ) => {
    clearWsTimers();
    if (wsRef.current) {
      manualCloseRef.current = true;
      wsRef.current.close();
      wsRef.current = null;
    }
    manualCloseRef.current = false;

    const params = new URLSearchParams({
      role: "player",
      name,
      session_token: existingToken,
    });
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${getWsBaseUrl()}/ws/quiz/${pin}?${params.toString()}`);
    } catch {
      if (existingToken || allowHttpFallbackOnInitial) {
        void joinViaHttp(pin, name, existingToken);
      } else {
        setError("WebSocket ulanishi bloklangan.");
        setJoining(false);
      }
      return;
    }
    wsRef.current = ws;

    let opened = false;
    let rejected = false;

    // 5s handshake safety timeout so slow / WS-blocked mobile networks fall back smoothly
    handshakeTimerRef.current = window.setTimeout(() => {
      if (opened || rejected || unmountedRef.current) return;
      wsFailCountRef.current += 1;
      manualCloseRef.current = true;
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (allowHttpFallbackOnInitial) {
        void joinViaHttp(pin, name, existingToken);
      } else if (wsFailCountRef.current >= 2 && existingToken) {
        setConnMode("http");
      } else {
        setConnMode("reconnecting");
        reconnectTimerRef.current = window.setTimeout(() => {
          const cur = sessionRef.current;
          connectWebSocket(cur?.pin || pin, cur?.name || name, cur?.session_token || existingToken);
        }, 1200);
      }
    }, 5000);

    ws.onopen = () => {
      opened = true;
      if (handshakeTimerRef.current !== null) {
        window.clearTimeout(handshakeTimerRef.current);
        handshakeTimerRef.current = null;
      }
      wsFailCountRef.current = 0;
      lastPongRef.current = Date.now();
      setConnMode("ws");
      setError(null);

      // Keepalive heartbeat every 15s + zombie socket check (>25s silence)
      pingTimerRef.current = window.setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (Date.now() - lastPongRef.current > 25000) {
          ws.close();
          return;
        }
        try {
          ws.send(JSON.stringify({ action: "ping" }));
        } catch {
          ws.close();
        }
      }, 15000);
    };

    ws.onmessage = (evt) => {
      lastPongRef.current = Date.now();
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === "pong") return;
        if (msg.type === "error") {
          rejected = true;
          setError(msg.detail || "Ulanishda xatolik");
          setJoining(false);
          ws.close();
          return;
        }
        if (msg.type === "kicked") {
          rejected = true;
          handleKicked();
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
          applyPlayerState(msg as KahootPlayerState);
        }
      } catch {
        // ignore parse errors
      }
    };

    ws.onclose = (ev) => {
      if (pingTimerRef.current !== null) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (handshakeTimerRef.current !== null) {
        window.clearTimeout(handshakeTimerRef.current);
        handshakeTimerRef.current = null;
      }
      if (manualCloseRef.current || rejected || unmountedRef.current) return;

      if (ev.code === 4003) {
        handleKicked();
        return;
      }
      if (ev.code === 4004) {
        handleRoomClosedOrMissing("O'yin yakunlangan yoki xona yopilgan.");
        return;
      }
      if (ev.code === 4002) {
        setError("Bu xona o'qituvchi tomonidan qulflangan.");
        setJoining(false);
        return;
      }

      wsFailCountRef.current += 1;
      const saved = sessionRef.current;

      // If WS fails on initial join, drop cleanly to HTTP fallback
      if (!saved && allowHttpFallbackOnInitial) {
        void joinViaHttp(pin, name, existingToken);
        return;
      }

      // After 2 failed WS attempts while in game, automatically switch to HTTP Polling fallback
      if (wsFailCountRef.current >= 2 && saved?.session_token) {
        setConnMode("http");
        return;
      }

      if (saved) {
        setConnMode("reconnecting");
        const delayMs = Math.min(4000, 1000 * Math.pow(2, Math.max(0, wsFailCountRef.current - 1)));
        reconnectTimerRef.current = window.setTimeout(() => {
          if (unmountedRef.current || connModeRef.current === "http") return;
          connectWebSocket(saved.pin, saved.name, saved.session_token);
        }, delayMs);
      } else {
        setJoining(false);
        setError("Server bilan aloqa o'rnatilmadi. Qayta urinib ko'ring.");
      }
    };
  };

  // Seamless auto-reconnect if student refreshes mobile browser during an active game
  useEffect(() => {
    unmountedRef.current = false;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const saved = JSON.parse(raw) as StoredPlaySession;
        if (initialPin && saved.pin !== initialPin) {
          window.localStorage.removeItem(STORAGE_KEY);
        } else {
          fetchWithTimeout(`${API_BASE}/quiz/rooms/${saved.pin}/info`, {}, 7000)
            .then((r) => {
              if (!r.ok) throw new Error("closed");
              connectWebSocket(saved.pin, saved.name, saved.session_token, true);
            })
            .catch(() => {
              window.localStorage.removeItem(STORAGE_KEY);
            });
        }
      } catch {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }

    // Immediate recovery when student unlocks screen or regains network
    const handleWake = () => {
      if (document.visibilityState === "hidden") return;
      const cur = sessionRef.current;
      if (!cur) return;
      if (connModeRef.current !== "http") {
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          wsFailCountRef.current = 0;
          connectWebSocket(cur.pin, cur.name, cur.session_token);
        }
      }
    };

    document.addEventListener("visibilitychange", handleWake);
    window.addEventListener("online", handleWake);

    return () => {
      unmountedRef.current = true;
      manualCloseRef.current = true;
      document.removeEventListener("visibilitychange", handleWake);
      window.removeEventListener("online", handleWake);
      clearWsTimers();
      if (answerSafetyTimerRef.current !== null) {
        window.clearTimeout(answerSafetyTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // HTTP Fallback Polling loop (runs whenever WebSocket is blocked or dropped repeatedly)
  useEffect(() => {
    if (connMode !== "http" || !connectedSession?.session_token) return;
    let cancelled = false;

    const pollState = async () => {
      try {
        const res = await fetchWithTimeout(
          `${API_BASE}/quiz/rooms/${encodeURIComponent(
            connectedSession.pin
          )}/player-state?session_token=${encodeURIComponent(
            connectedSession.session_token
          )}`,
          {},
          6000
        );
        if (cancelled) return;
        if (res.status === 403) {
          handleKicked();
          return;
        }
        if (res.status === 404) {
          handleRoomClosedOrMissing("O'yin yakunlangan yoki xona yopilgan.");
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (data.type === "kicked") {
            handleKicked();
            return;
          }
          if (data.type === "state") {
            applyPlayerState(data as KahootPlayerState);
          }
        }
      } catch {
        // transient poll timeout; next tick will retry
      }
    };

    void pollState();
    const id = window.setInterval(() => void pollState(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connMode, connectedSession?.pin, connectedSession?.session_token]);

  // Countdown bar during question
  useEffect(() => {
    if (playerState?.phase !== "question") return;
    const id = window.setInterval(() => {
      setLocalTimer((p) => (p > 0 ? p - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [playerState?.phase, playerState?.question_index]);

  // Clear optimistic pending choice whenever question changes
  useEffect(() => {
    setPendingChoice(null);
    if (answerSafetyTimerRef.current !== null) {
      window.clearTimeout(answerSafetyTimerRef.current);
      answerSafetyTimerRef.current = null;
    }
  }, [playerState?.question_index, playerState?.phase]);

  // Vibrate once per reveal transition on phones (safe against 1.5s HTTP polling duplicates)
  useEffect(() => {
    if (!playerState || playerState.phase === "lobby") {
      lastVibratedRevealRef.current = null;
      return;
    }
    if (playerState.phase === "reveal") {
      const key = String(playerState.question_index ?? -1);
      if (lastVibratedRevealRef.current !== key) {
        lastVibratedRevealRef.current = key;
        vibrateReveal(Boolean(playerState.is_correct));
      }
    }
  }, [playerState?.phase, playerState?.question_index, playerState?.is_correct]);

  // Preload region GeoJSON with 3 retries & timeout so slow mobile connections don't freeze
  const activeGeojsonUrl = playerState?.region?.geojson_url;
  useEffect(() => {
    if (!activeGeojsonUrl) return;
    const cached = geojsonCacheRef.current[activeGeojsonUrl];
    if (cached) {
      setGeojson(cached);
      setGeoFailed(false);
      return;
    }
    let cancelled = false;
    setGeoFailed(false);

    const loadWithRetry = async (attempt: number) => {
      try {
        const res = await fetchWithTimeout(activeGeojsonUrl, {}, 8000);
        if (!res.ok) throw new Error("geojson");
        const data = (await res.json()) as GeoJSON.FeatureCollection;
        if (cancelled) return;
        geojsonCacheRef.current[activeGeojsonUrl] = data;
        setGeojson(data);
        setGeoFailed(false);
      } catch {
        if (cancelled) return;
        if (attempt < 3) {
          const backoff = attempt === 0 ? 1000 : attempt === 1 ? 2500 : 4000;
          window.setTimeout(() => {
            if (!cancelled) void loadWithRetry(attempt + 1);
          }, backoff);
        } else {
          setGeoFailed(true);
        }
      }
    };

    void loadWithRetry(0);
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
    wsFailCountRef.current = 0;

    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/quiz/rooms/${encodeURIComponent(cleanPin)}/info`,
        {},
        10000
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Bunday PIN-kodli o'yin topilmadi.");
      }
      const info = await res.json();
      if (info.locked) {
        throw new Error("Bu xona o'qituvchi tomonidan qulflangan.");
      }
      connectWebSocket(cleanPin, cleanName, "", true);
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.name === "AbortError"
          ? "Server javob bermadi (vaqt tugadi). Internetni tekshirib qayta urining."
          : err instanceof Error
          ? err.message
          : "Qo'shilib bo'lmadi."
      );
      setJoining(false);
    }
  };

  const submitAnswerViaHttp = async (choice: QuizOptionLetter) => {
    const sess = sessionRef.current;
    if (!sess) return;
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/quiz/rooms/${encodeURIComponent(sess.pin)}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_token: sess.session_token, choice }),
        },
        7000
      );
      if (res.ok) {
        const next = (await res.json()) as KahootPlayerState;
        if (next.type === "state") {
          applyPlayerState(next);
        }
      }
    } catch {
      // will sync on next poll or WS message
    }
  };

  const submitChoice = (choice: QuizOptionLetter) => {
    if (pendingChoice || playerState?.submitted_choice) return;
    vibrateTap();
    setPendingChoice(choice);

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && connMode !== "http") {
      try {
        ws.send(JSON.stringify({ action: "submit_answer", choice }));
        if (answerSafetyTimerRef.current !== null) {
          window.clearTimeout(answerSafetyTimerRef.current);
        }
        // Safety fallback: if WS didn't confirm within 2.2s, deliver via HTTP POST
        answerSafetyTimerRef.current = window.setTimeout(() => {
          void submitAnswerViaHttp(choice);
        }, 2200);
        return;
      } catch {
        // fall through to HTTP immediately
      }
    }
    void submitAnswerViaHttp(choice);
  };

  const leaveGame = () => {
    manualCloseRef.current = true;
    clearWsTimers();
    window.localStorage.removeItem(STORAGE_KEY);
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnectedSession(null);
    setPlayerState(null);
    setConnMode("offline");
    setSentReactionCount(0);
    setPendingChoice(null);
  };

  const forceReconnect = () => {
    const cur = sessionRef.current;
    if (!cur) return;
    wsFailCountRef.current = 0;
    setConnMode("reconnecting");
    connectWebSocket(cur.pin, cur.name, cur.session_token, true);
  };

  const sendReaction = (emoji: string) => {
    const now = Date.now();
    if (now - lastReactionRef.current < 400) return;
    lastReactionRef.current = now;
    vibrateTap();
    setSentReactionCount((c) => c + 1);
    setRecentEmoji(emoji);
    window.setTimeout(() => {
      setRecentEmoji((cur) => (cur === emoji ? null : cur));
    }, 280);

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && connMode !== "http") {
      try {
        ws.send(JSON.stringify({ action: "send_reaction", emoji }));
        return;
      } catch {
        // fall through to HTTP
      }
    }
    const sess = sessionRef.current;
    if (sess) {
      void fetchWithTimeout(
        `${API_BASE}/quiz/rooms/${encodeURIComponent(sess.pin)}/reaction`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_token: sess.session_token, emoji }),
        },
        5000
      ).catch(() => {});
    }
  };

  // ---------------- JOIN SCREEN ----------------
  if (!connectedSession || !playerState) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-5">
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
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-5">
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
    const submitted = playerState.submitted_choice || pendingChoice;
    const options = playerState.options || ["A", "B", "C", "D"];
    const regionId = playerState.region?.id || "world";
    const subregionId = playerState.subregion?.id || "all";
    const activeBbox: [number, number, number, number] =
      (regionId === "historical" || subregionId === "non_member_odd_one"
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
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 pt-2.5 sm:pt-3 pb-1.5 z-20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={leaveGame}
                title="O'yindan chiqish"
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Chiqish</span>
              </button>
              <span className="text-xs font-black text-slate-300">
                {(playerState.question_index ?? 0) + 1} / {playerState.total_questions}
              </span>
            </div>

            <div className="px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-[11px] font-bold text-indigo-300 truncate max-w-[140px]">
              {playerState.region?.name_uz || playerState.region_name_uz || "Viktorina"}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHideMap((h) => !h)}
                title={hideMap ? "Xaritani ko'rsatish" : "Yengil rejim (xaritasiz)"}
                className={`p-1.5 rounded-lg border text-xs transition ${
                  hideMap
                    ? "bg-amber-500/20 border-amber-500/50 text-amber-300"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
              </button>

              {(playerState.streak ?? 0) >= 2 && connMode === "ws" ? (
                <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300 text-xs font-black">
                  <Flame className="w-3.5 h-3.5" />
                  <span>{playerState.streak}</span>
                </div>
              ) : connMode === "reconnecting" ? (
                <button
                  type="button"
                  onClick={forceReconnect}
                  className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-[10px] font-bold text-amber-300"
                >
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Ulanmoqda</span>
                </button>
              ) : connMode === "http" ? (
                <button
                  type="button"
                  onClick={forceReconnect}
                  title="HTTP zaxira aloqasi faol (WS qayta urinish)"
                  className="flex items-center gap-1 px-2 py-1 rounded-full bg-sky-500/20 border border-sky-500/40 text-[10px] font-bold text-sky-300"
                >
                  <Wifi className="w-3 h-3" />
                  <span>Zaxira</span>
                </button>
              ) : connMode === "offline" ? (
                <button
                  type="button"
                  onClick={forceReconnect}
                  className="flex items-center gap-1 px-2 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-[10px] font-bold text-red-300"
                >
                  <WifiOff className="w-3 h-3" />
                  <span>Uzildi</span>
                </button>
              ) : (
                <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Jonli</span>
                </div>
              )}
            </div>
          </div>

          {/* 2. Centered Question Header or Reveal Result Banner */}
          <div className="shrink-0 px-3 sm:px-4 pb-2 z-20">
            {!isReveal ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-2 text-center shadow-lg">
                <div className="text-[10px] uppercase tracking-[0.18em] text-indigo-300 font-bold">
                  Xaritadan toping
                </div>
                <div
                  className={`${
                    (playerState.question?.name_uz || "").length > 28
                      ? "text-sm sm:text-lg"
                      : "text-xl sm:text-2xl"
                  } font-black text-white leading-tight mt-0.5`}
                >
                  {playerState.question?.name_uz}
                </div>
                {regionId === "uzbekistan" && playerState.question?.capital_uz && (
                  <div className="text-xs text-amber-300 font-semibold mt-0.5">
                    Markazi: {playerState.question.capital_uz}
                  </div>
                )}
                {regionId === "alliances" && playerState.question?.capital_uz && (
                  <div className="text-xs text-sky-300 font-semibold mt-0.5">
                    {playerState.question.capital_uz}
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

          {/* 3. Framed Interactive Map Card (or Lightweight Smartboard Mode) */}
          <div className="flex-1 min-h-[150px] px-3 sm:px-4 py-1 flex flex-col">
            {hideMap ? (
              <div className="flex-1 w-full rounded-2xl border-2 border-dashed border-slate-800 bg-slate-900/60 flex flex-col items-center justify-center p-4 text-center gap-2">
                <MapIcon className="w-8 h-8 text-indigo-400/70" />
                <div className="text-sm font-bold text-slate-200">Yengil rejim yoqilgan</div>
                <div className="text-xs text-slate-400 max-w-xs">
                  Katta doskadagi xaritaga qarab mos variantni ({options.join(", ")}) tanlang.
                </div>
                <button
                  type="button"
                  onClick={() => setHideMap(false)}
                  className="mt-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-indigo-300"
                >
                  Xaritani ko&apos;rsatish
                </button>
              </div>
            ) : (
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
                  showSmallTargets={false}
                  skipWorldBasemap={regionId === "uzbekistan"}
                  markers={playerState.markers || []}
                  revealedLetter={isReveal ? playerState.correct_letter || null : null}
                />
                {!geojson && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 p-4 text-center">
                    <div className="flex flex-col items-center gap-2 px-4 py-3 rounded-xl bg-slate-900/95 border border-slate-700 text-xs font-semibold text-slate-200">
                      {geoFailed ? (
                        <>
                          <span>Xarita yuklanmadi — doskaga qarab javob bering</span>
                          <button
                            type="button"
                            onClick={() => setHideMap(true)}
                            className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-bold"
                          >
                            Yengil rejimga o&apos;tish
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                          <span>Xarita yuklanmoqda...</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. Signature Kahoot 2x2 Answer Tiles (Persistent across submit & reveal) */}
          <div className="shrink-0 px-3 sm:px-4 pt-2 pb-2 z-20">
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
                    className={`relative h-[64px] sm:h-[82px] rounded-2xl border-b-[5px] ${st.bg} ${st.border} flex items-center justify-center text-white shadow-lg transition-all ${tileStateClass}`}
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
          <div className="shrink-0 px-3 sm:px-4 pb-2 z-20">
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
          <footer className="shrink-0 bg-slate-900 border-t border-slate-800 px-3 sm:px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-3 z-20">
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
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-5">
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
    <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-5 relative overflow-hidden">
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
        <div className="min-h-[100dvh] bg-slate-950 text-slate-400 flex items-center justify-center">
          Yuklanmoqda...
        </div>
      }
    >
      <StudentPlayInner />
    </Suspense>
  );
}
