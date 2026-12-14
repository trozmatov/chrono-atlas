"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flag,
  Flame,
  Loader2,
  Lock,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from "lucide-react";
import { API_BASE } from "@/lib/api";
import {
  playCorrect,
  playTick,
  playVictory,
  playWrong,
  vibrateReveal,
  vibrateTap,
} from "@/lib/quizAudio";
import {
  OPTION_STYLE,
  type AssignmentAnswerFeedback,
  type AssignmentAttemptState,
  type AssignmentQuestionPayload,
  type PublicAssignmentInfo,
  type QuizOptionLetter,
} from "@/lib/quizTypes";
import { ConfettiOverlay } from "@/components/quiz/ConfettiOverlay";
import { QuizMapCanvas } from "@/components/quiz/QuizMapCanvas";

function formatDeadline(iso: string | null): string {
  if (!iso) return "Muddatsiz";
  try {
    return new Date(iso).toLocaleString("uz-UZ", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function StudentAssignmentPage() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code || "").toUpperCase();
  const storageKey = `chronoatlas_assignment_${code}`;

  const [info, setInfo] = useState<PublicAssignmentInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);

  const [studentName, setStudentName] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState<AssignmentAttemptState | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<AssignmentQuestionPayload | null>(null);
  const [feedback, setFeedback] = useState<AssignmentAnswerFeedback | null>(null);
  const [bufferedNext, setBufferedNext] = useState<AssignmentAttemptState | null>(null);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [pickedChoice, setPickedChoice] = useState<QuizOptionLetter | null>(null);
  const [pickedRegionName, setPickedRegionName] = useState<string | null>(null);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);

  const [localTimer, setLocalTimer] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [geojson, setGeojson] = useState<GeoJSON.FeatureCollection | null>(null);

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const geoCacheRef = useRef<Record<string, GeoJSON.FeatureCollection>>({});
  const timedOutSentRef = useRef(false);

  // Load assignment metadata & resume in-progress attempt if present
  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    setLoadingInfo(true);
    setLoadError(null);

    fetch(`${API_BASE}/quiz/public/assignments/${encodeURIComponent(code)}`)
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "Topshiriq topilmadi.");
        }
        return res.json() as Promise<PublicAssignmentInfo>;
      })
      .then(async (meta) => {
        if (cancelled) return;
        setInfo(meta);

        const savedAttemptId = window.localStorage.getItem(storageKey);
        if (savedAttemptId) {
          try {
            const attRes = await fetch(
              `${API_BASE}/quiz/public/assignments/${encodeURIComponent(
                code
              )}/attempts/${encodeURIComponent(savedAttemptId)}`
            );
            if (attRes.ok && !cancelled) {
              const st = (await attRes.json()) as AssignmentAttemptState;
              if (st.status === "in_progress" || st.status === "paused") {
                setAttempt(st);
                setActiveQuestion(st.question || null);
                setLocalTimer(st.remaining_seconds ?? st.assignment.time_limit ?? 0);
              } else {
                setAttempt(st);
                window.localStorage.removeItem(storageKey);
              }
            } else {
              window.localStorage.removeItem(storageKey);
            }
          } catch {
            // ignore resume errors
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Topshiriq yuklanmadi.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingInfo(false);
      });

    return () => {
      cancelled = true;
    };
  }, [code, storageKey]);

  // Preload region GeoJSON once assignment info is available
  const geoUrl = attempt?.assignment.geojson_url || info?.geojson_url;
  useEffect(() => {
    if (!geoUrl) return;
    const cached = geoCacheRef.current[geoUrl];
    if (cached) {
      setGeojson(cached);
      return;
    }
    let cancelled = false;
    const load = async (tries: number) => {
      try {
        const res = await fetch(geoUrl);
        if (!res.ok) throw new Error("geo");
        const fc = (await res.json()) as GeoJSON.FeatureCollection;
        if (cancelled) return;
        geoCacheRef.current[geoUrl] = fc;
        setGeojson(fc);
      } catch {
        if (!cancelled && tries < 3) {
          window.setTimeout(() => void load(tries + 1), 1200 * (tries + 1));
        }
      }
    };
    void load(0);
    return () => {
      cancelled = true;
    };
  }, [geoUrl]);

  // Per-question timer (only when time_limit > 0 and waiting for answer)
  const timeLimit = attempt?.assignment.time_limit || 0;
  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress" || timeLimit <= 0 || feedback || submittingAnswer) {
      return;
    }
    timedOutSentRef.current = false;
    const id = window.setInterval(() => {
      setLocalTimer((prev) => {
        if (prev <= 1) {
          if (!timedOutSentRef.current) {
            timedOutSentRef.current = true;
            void submitAnswer({ timedOut: true });
          }
          return 0;
        }
        if (prev <= 6) {
          playTick(soundRef.current);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt?.attempt_id, attempt?.status, activeQuestion?.index, timeLimit, Boolean(feedback), submittingAnswer]);

  // Tab-close protection & activity heartbeat while actively answering
  const isActivelyPlaying =
    Boolean(attempt) &&
    attempt?.status === "in_progress" &&
    bufferedNext?.status !== "completed";

  useEffect(() => {
    if (!isActivelyPlaying || !attempt) return;
    const attId = attempt.attempt_id;
    const baseUrl = `${API_BASE}/quiz/public/assignments/${encodeURIComponent(
      code
    )}/attempts/${encodeURIComponent(attId)}`;

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onPageHide = () => {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon(`${baseUrl}/pause`);
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onPageHide);

    const hbId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetch(`${baseUrl}/heartbeat`, { method: "POST" }).catch(() => {});
      }
    }, 60_000);

    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onPageHide);
      window.clearInterval(hbId);
    };
  }, [isActivelyPlaying, attempt?.attempt_id, code]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = studentName.trim();
    const cleanClass = studentClass.trim();
    if (!cleanName) return;

    setStarting(true);
    setStartError(null);
    try {
      const res = await fetch(
        `${API_BASE}/quiz/public/assignments/${encodeURIComponent(code)}/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            student_name: cleanName,
            student_class: cleanClass,
          }),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Topshiriqni boshlab bo'lmadi.");
      }
      const st = (await res.json()) as AssignmentAttemptState;
      window.localStorage.setItem(storageKey, st.attempt_id);
      setAttempt(st);
      setActiveQuestion(st.question || null);
      setFeedback(null);
      setBufferedNext(null);
      setPickedChoice(null);
      setPickedRegionName(null);
      setAnswerError(null);
      setConfirmFinishOpen(false);
      setLocalTimer(st.remaining_seconds ?? st.assignment.time_limit ?? 0);
    } catch (err: unknown) {
      setStartError(err instanceof Error ? err.message : "Xatolik yuz berdi.");
    } finally {
      setStarting(false);
    }
  };

  const submitAnswer = async (opts: {
    choice?: QuizOptionLetter;
    pickedItemId?: string;
    pickedItemName?: string;
    timedOut?: boolean;
  }) => {
    if (!attempt || feedback || submittingAnswer) return;
    if (!opts.timedOut) {
      vibrateTap();
    }
    setSubmittingAnswer(true);
    setAnswerError(null);
    if (opts.choice) setPickedChoice(opts.choice);
    if (opts.pickedItemName) setPickedRegionName(opts.pickedItemName);

    try {
      const res = await fetch(
        `${API_BASE}/quiz/public/assignments/${encodeURIComponent(
          code
        )}/attempts/${encodeURIComponent(attempt.attempt_id)}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            choice: opts.choice || null,
            picked_item_id: opts.pickedItemId || null,
            timed_out: Boolean(opts.timedOut),
          }),
        }
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `Javob saqlanmadi (${res.status})`);
      }
      const nextState = (await res.json()) as AssignmentAttemptState;

      if (nextState.feedback) {
        setFeedback(nextState.feedback);
        setBufferedNext(nextState);
        vibrateReveal(Boolean(nextState.feedback.is_correct));
        if (nextState.feedback.is_correct) {
          playCorrect(soundRef.current);
        } else {
          playWrong(soundRef.current);
        }
      } else {
        setAttempt(nextState);
        setActiveQuestion(nextState.question || null);
      }
    } catch (err: unknown) {
      setPickedChoice(null);
      setPickedRegionName(null);
      setAnswerError(
        err instanceof Error
          ? `${err.message}. Qayta urinib ko'ring.`
          : "Aloqa xatoligi. Qayta urinib ko'ring."
      );
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleNextQuestion = () => {
    if (!bufferedNext) return;
    vibrateTap();
    setAttempt(bufferedNext);
    setFeedback(null);
    setPickedChoice(null);
    setPickedRegionName(null);
    setAnswerError(null);
    if (bufferedNext.status === "completed") {
      window.localStorage.removeItem(storageKey);
      setActiveQuestion(null);
      playVictory(soundRef.current);
    } else {
      setActiveQuestion(bufferedNext.question || null);
      setLocalTimer(bufferedNext.remaining_seconds ?? bufferedNext.assignment.time_limit ?? 0);
    }
    setBufferedNext(null);
  };

  const handleRetryUnlimited = async () => {
    if (!attempt) return;
    window.localStorage.removeItem(storageKey);
    setStarting(true);
    try {
      const res = await fetch(
        `${API_BASE}/quiz/public/assignments/${encodeURIComponent(code)}/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            student_name: attempt.student_name,
            student_class: attempt.student_class,
          }),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Qayta boshlab bo'lmadi.");
      }
      const st = (await res.json()) as AssignmentAttemptState;
      window.localStorage.setItem(storageKey, st.attempt_id);
      setAttempt(st);
      setActiveQuestion(st.question || null);
      setFeedback(null);
      setBufferedNext(null);
      setPickedChoice(null);
      setPickedRegionName(null);
      setAnswerError(null);
      setConfirmFinishOpen(false);
      setLocalTimer(st.remaining_seconds ?? st.assignment.time_limit ?? 0);
    } catch (err: unknown) {
      setAttempt(null);
      setStartError(err instanceof Error ? err.message : "Xatolik");
    } finally {
      setStarting(false);
    }
  };

  const handlePause = async () => {
    if (!attempt || attempt.status !== "in_progress" || actionBusy) return;
    setActionBusy(true);
    setAnswerError(null);
    try {
      const res = await fetch(
        `${API_BASE}/quiz/public/assignments/${encodeURIComponent(
          code
        )}/attempts/${encodeURIComponent(attempt.attempt_id)}/pause`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Pauza qilib bo'lmadi");
      const st = (await res.json()) as AssignmentAttemptState;
      setAttempt(st);
      setActiveQuestion(st.question || null);
      if (typeof st.remaining_seconds === "number") {
        setLocalTimer(st.remaining_seconds);
      }
    } catch (err: unknown) {
      setAnswerError(err instanceof Error ? err.message : "Pauza xatoligi");
    } finally {
      setActionBusy(false);
    }
  };

  const handleResume = async () => {
    if (!attempt || actionBusy) return;
    setActionBusy(true);
    setAnswerError(null);
    try {
      const res = await fetch(
        `${API_BASE}/quiz/public/assignments/${encodeURIComponent(
          code
        )}/attempts/${encodeURIComponent(attempt.attempt_id)}/resume`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Davom ettirib bo'lmadi");
      const st = (await res.json()) as AssignmentAttemptState;
      setAttempt(st);
      if (st.status === "completed") {
        window.localStorage.removeItem(storageKey);
        setActiveQuestion(null);
      } else {
        setActiveQuestion(st.question || null);
        setLocalTimer(st.remaining_seconds ?? st.assignment.time_limit ?? 0);
      }
    } catch (err: unknown) {
      setAnswerError(err instanceof Error ? err.message : "Davom ettirish xatoligi");
    } finally {
      setActionBusy(false);
    }
  };

  const handleFinishEarly = async () => {
    if (!attempt || actionBusy) return;
    setActionBusy(true);
    setAnswerError(null);
    try {
      const res = await fetch(
        `${API_BASE}/quiz/public/assignments/${encodeURIComponent(
          code
        )}/attempts/${encodeURIComponent(attempt.attempt_id)}/finish`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Topshiriqni yakunlab bo'lmadi");
      const st = (await res.json()) as AssignmentAttemptState;
      window.localStorage.removeItem(storageKey);
      setFeedback(null);
      setBufferedNext(null);
      setPickedChoice(null);
      setPickedRegionName(null);
      setConfirmFinishOpen(false);
      setActiveQuestion(null);
      setAttempt(st);
      if (st.score > 0) {
        playVictory(soundRef.current);
      }
    } catch (err: unknown) {
      setAnswerError(err instanceof Error ? err.message : "Yakunlash xatoligi");
    } finally {
      setActionBusy(false);
    }
  };

  // ---------------- LOADING / NOT FOUND ----------------
  if (loadingInfo) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-300 flex items-center justify-center gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
        <span>Topshiriq yuklanmoqda...</span>
      </div>
    );
  }

  if (loadError || !info) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-4">
          <XCircle className="w-14 h-14 text-red-400 mx-auto" />
          <h1 className="text-2xl font-black">Topshiriq topilmadi</h1>
          <p className="text-sm text-slate-400">
            {loadError || "Havola noto'g'ri yoki topshiriq o'chirilgan."}
          </p>
        </div>
      </div>
    );
  }

  // ---------------- STUDENT ENTRY FORM ----------------
  if (!attempt) {
    const blocked = info.is_closed || info.is_expired;
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto">
              <ClipboardList className="w-8 h-8" />
            </div>
            <span className="inline-block px-3 py-0.5 rounded-full bg-slate-950 border border-slate-800 text-[11px] font-bold text-indigo-300">
              {info.region_name_uz} • {info.subregion_name_uz}
            </span>
            <h1 className="text-2xl font-black text-white leading-tight">{info.title}</h1>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-center">
              <div className="text-slate-400">Savollar</div>
              <div className="font-black text-white text-sm mt-0.5">{info.question_count} ta</div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-center">
              <div className="text-slate-400">Uslub</div>
              <div className="font-black text-emerald-300 text-sm mt-0.5">
                {info.answer_mode === "markers" ? "4 ta nuqta" : "Xaritadan bosish"}
              </div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-center">
              <div className="text-slate-400">Taymer</div>
              <div className="font-black text-amber-300 text-sm mt-0.5">
                {info.time_limit > 0 ? `${info.time_limit} soniya` : "Vaqtsiz"}
              </div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-center">
              <div className="text-slate-400">Urinish</div>
              <div className="font-black text-indigo-300 text-sm mt-0.5">
                {info.max_attempts === 0 ? "Cheksiz" : `${info.max_attempts} marta`}
              </div>
            </div>
          </div>

          <div className="text-center text-xs text-slate-400">
            Topshirish muddati: <strong className="text-slate-200">{formatDeadline(info.deadline_at)}</strong>
          </div>

          {blocked ? (
            <div className="p-4 rounded-2xl bg-red-950/60 border border-red-700/60 text-center space-y-2">
              <Lock className="w-8 h-8 text-red-400 mx-auto" />
              <div className="font-bold text-red-200 text-sm">
                {info.is_closed
                  ? "Ushbu topshiriq o'qituvchi tomonidan yopilgan."
                  : "Topshirish muddati tugagan."}
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleStart(e)} className="space-y-4">
              {startError && (
                <div className="p-3 rounded-xl bg-red-950/70 border border-red-600/60 text-xs text-red-200 text-center">
                  {startError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">
                  Ism va familiyangiz
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Masalan: Jasur Karimov"
                  className="w-full rounded-2xl bg-slate-950 border-2 border-slate-700 focus:border-emerald-500 py-3 px-4 text-base font-bold text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">
                  Sinfingiz / Guruhingiz
                </label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={studentClass}
                  onChange={(e) => setStudentClass(e.target.value)}
                  placeholder="Masalan: 8-A"
                  className="w-full rounded-2xl bg-slate-950 border-2 border-slate-700 focus:border-emerald-500 py-3 px-4 text-base font-bold text-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={starting}
                className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-lg shadow-xl shadow-emerald-600/25 transition"
              >
                {starting ? "Tayyorlanmoqda..." : "Topshiriqni boshlash →"}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ---------------- COMPLETION SUMMARY & CLASS LEADERBOARD ----------------
  if (attempt.status === "completed") {
    const celebrate = attempt.accuracy >= 70 || (attempt.rank ?? 99) <= 3;
    const lb = attempt.leaderboard || [];
    const reasonNote =
      attempt.completion_reason === "early_exit"
        ? "Muddatidan avval yakunlandi"
        : attempt.completion_reason === "abandoned"
        ? "15 daqiqa faolsizlik sababli avtomatik yakunlandi"
        : attempt.completion_reason === "expired"
        ? "Topshiriq muddati tugadi"
        : attempt.completion_reason === "closed"
        ? "Topshiriq o'qituvchi tomonidan yopildi"
        : attempt.completion_reason === "teacher_closed"
        ? "O'qituvchi tomonidan yakunlandi"
        : null;
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-5 relative overflow-hidden">
        <ConfettiOverlay active={celebrate} />

        <div className="relative z-10 w-full max-w-lg bg-slate-900/95 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 text-center">
          <div className="w-20 h-20 rounded-3xl bg-amber-500/20 border border-amber-400/60 flex items-center justify-center text-amber-300 mx-auto">
            {(attempt.rank ?? 99) <= 3 ? (
              <Trophy className="w-11 h-11" />
            ) : (
              <Award className="w-11 h-11" />
            )}
          </div>

          <div>
            <div className="text-xs uppercase tracking-widest text-emerald-400 font-bold">
              {attempt.assignment.title}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black mt-1">
              Topshiriq yakunlandi!
            </h1>
            {reasonNote && (
              <span className="inline-block mt-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-bold">
                {reasonNote}
              </span>
            )}
            <p className="text-sm font-bold text-slate-300 mt-1.5">
              {attempt.student_name} {attempt.student_class ? `(${attempt.student_class})` : ""}
            </p>
            {attempt.answered_count < attempt.total_questions && (
              <p className="text-xs text-slate-400 mt-0.5">
                Javob berilgan savollar: {attempt.answered_count} / {attempt.total_questions}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Umumiy ball</div>
              <div className="text-2xl font-black text-indigo-300 mt-0.5">{attempt.score}</div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Aniqlik</div>
              <div className="text-2xl font-black text-emerald-300 mt-0.5">
                {attempt.correct_count}/{attempt.total_questions}
              </div>
              <div className="text-[10px] text-slate-400">{attempt.accuracy}%</div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5">
              <div className="text-[11px] text-slate-400">Sinf o&apos;rni</div>
              <div className="text-2xl font-black text-amber-300 mt-0.5">
                {attempt.rank ?? 1}-o&apos;rin
              </div>
              <div className="text-[10px] text-slate-400">
                {attempt.total_completed ?? 1} o&apos;quvchidan
              </div>
            </div>
          </div>

          {/* Class Leaderboard Top 10 */}
          {lb.length > 0 && (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 text-left space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400 pb-1">
                Sinf reytingi (Top-{Math.min(10, lb.length)})
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {lb.map((row) => {
                  const isMe = row.attempt_id === attempt.attempt_id;
                  return (
                    <div
                      key={row.attempt_id}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                        isMe
                          ? "bg-indigo-600/25 border border-indigo-500/60 text-white"
                          : "bg-slate-900 border border-slate-800/80 text-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-slate-950 border border-slate-700 flex items-center justify-center font-black shrink-0">
                          {row.rank}
                        </span>
                        <span className="font-bold truncate">
                          {row.student_name}
                          {row.student_class ? ` (${row.student_class})` : ""}
                        </span>
                      </div>
                      <span className="font-black text-indigo-300 shrink-0">{row.score} ball</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {attempt.assignment.max_attempts === 0 && !info.is_closed && !info.is_expired && (
            <button
              type="button"
              disabled={starting}
              onClick={() => void handleRetryUnlimited()}
              className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Natijani yaxshilash uchun qayta topshirish</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const currentAnswered = bufferedNext
    ? bufferedNext.answered_count
    : attempt.answered_count;

  const confirmFinishModal = confirmFinishOpen ? (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-5">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-6 space-y-4 text-center shadow-2xl">
        <div className="w-12 h-12 rounded-2xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 mx-auto">
          <Flag className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-black text-white">
          Topshiriqni muddatidan avval yakunlaysizmi?
        </h3>
        <p className="text-xs text-slate-300 leading-relaxed">
          Siz hozirgacha <strong>{currentAnswered} / {attempt.total_questions}</strong> ta savolga javob berdingiz
          (<strong>{bufferedNext ? bufferedNext.score : attempt.score} ball</strong>).
          Qolgan savollar javobsiz (0 ball) sifatida saqlanadi.
        </p>
        {answerError && (
          <div className="p-2.5 rounded-xl bg-red-950/80 border border-red-600/60 text-xs text-red-200">
            {answerError}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => setConfirmFinishOpen(false)}
            className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
          >
            Davom etish
          </button>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleFinishEarly()}
            className="py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-xs font-black text-white transition"
          >
            {actionBusy ? "Saqlanmoqda..." : "Ha, yakunlash"}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // ---------------- PAUSED (ANTI-CHEAT COVER) ----------------
  if (attempt.status === "paused") {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-5 relative">
        <div className="w-full max-w-md bg-slate-900/95 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 mx-auto">
            <Pause className="w-8 h-8" />
          </div>
          <div>
            <div className="text-xs uppercase tracking-widest text-amber-300 font-bold">
              {attempt.assignment.title}
            </div>
            <h1 className="text-2xl font-black text-white mt-1">Topshiriq pauzada</h1>
            <p className="text-xs text-slate-400 mt-1">
              Halollikni saqlash uchun xarita va savol vaqtincha yopildi.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <div className="text-slate-400">Progress</div>
              <div className="font-black text-emerald-300 text-base mt-0.5">
                {attempt.answered_count} / {attempt.total_questions}
              </div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <div className="text-slate-400">Joriy ball</div>
              <div className="font-black text-indigo-300 text-base mt-0.5">
                {attempt.score} ball
              </div>
            </div>
          </div>

          {timeLimit > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950 border border-slate-800 text-xs font-bold text-amber-300">
              <Clock className="w-3.5 h-3.5" />
              <span>Saqlangan taymer: {attempt.remaining_seconds ?? localTimer}s</span>
            </div>
          )}

          <div className="p-3 rounded-2xl bg-amber-950/40 border border-amber-700/50 text-[11px] text-amber-200 leading-relaxed">
            15 daqiqa ichida qaytmasangiz, topshiriq hozirgi ballingiz bilan avtomatik yakunlanadi.
          </div>

          {answerError && (
            <div className="p-2.5 rounded-xl bg-red-950/80 border border-red-600/60 text-xs text-red-200">
              {answerError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleResume()}
              className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-base shadow-xl shadow-emerald-600/25 transition"
            >
              <Play className="w-5 h-5" />
              <span>{actionBusy ? "Yuklanmoqda..." : "Davom ettirish"}</span>
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmFinishOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-red-950/70 hover:bg-red-900 border border-red-700/60 text-red-200 font-bold text-xs transition"
            >
              <Flag className="w-4 h-4" />
              <span>Muddatidan avval yakunlash</span>
            </button>
          </div>
        </div>
        {confirmFinishModal}
      </div>
    );
  }

  // ---------------- ACTIVE QUESTION GAMEPLAY ----------------
  const isMarkersMode = attempt.assignment.answer_mode === "markers";
  const qIndex = activeQuestion?.index ?? attempt.current_index;
  const totalQ = attempt.total_questions;
  const regionId = attempt.assignment.region_id;
  const subregionId = attempt.assignment.subregion_id;
  const activeBbox: [number, number, number, number] =
    (regionId === "historical" || subregionId === "non_member_odd_one"
      ? activeQuestion?.bbox
      : undefined) ||
    attempt.assignment.bbox || [-180, -60, 180, 75];
  const options = activeQuestion?.options || ["A", "B", "C", "D"];
  const timerPct =
    timeLimit > 0 ? Math.max(0, Math.min(100, (localTimer / timeLimit) * 100)) : 100;
  const timerColor =
    localTimer <= 5
      ? "bg-red-600 animate-pulse"
      : localTimer <= 10
      ? "bg-amber-500"
      : "bg-violet-600";

  const isLastQuestion = bufferedNext?.status === "completed" || qIndex + 1 >= totalQ;

  return (
    <div className="h-[100dvh] w-screen bg-slate-950 text-white flex flex-col items-center overflow-hidden">
      <div
        className={`w-full h-full flex flex-col bg-slate-950 overflow-hidden ${
          isMarkersMode
            ? "max-w-[560px] sm:bg-slate-900/40 sm:border-x sm:border-slate-800/80"
            : "max-w-5xl sm:border-x sm:border-slate-800/80"
        }`}
      >
        {/* Top Progress Header */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3 pb-1.5 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs font-black text-emerald-300 shrink-0">
              {qIndex + 1} / {totalQ}
            </span>
            <span className="text-xs font-bold text-slate-300 truncate">
              {attempt.student_name}
              {attempt.student_class ? ` • ${attempt.student_class}` : ""}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(attempt.streak ?? 0) >= 2 && (
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300 text-xs font-black">
                <Flame className="w-3.5 h-3.5" /> {attempt.streak}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs font-black text-indigo-300">
              {bufferedNext ? bufferedNext.score : attempt.score} ball
            </span>
            {!feedback && bufferedNext?.status !== "completed" && (
              <button
                type="button"
                disabled={actionBusy || submittingAnswer}
                onClick={() => void handlePause()}
                title="Pauza qilish"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-200 disabled:opacity-50 transition"
              >
                <Pause className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pauza</span>
              </button>
            )}
            {bufferedNext?.status !== "completed" && (
              <button
                type="button"
                disabled={actionBusy || submittingAnswer}
                onClick={() => setConfirmFinishOpen(true)}
                title="Muddatidan avval yakunlash"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-950/70 hover:bg-red-900 border border-red-700/60 text-xs font-bold text-red-200 disabled:opacity-50 transition"
              >
                <Flag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Yakunlash</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>
          </div>
        </header>

        {/* Prompt OR Instant Reveal Banner */}
        <div className="shrink-0 px-4 pb-2 z-20">
          {!feedback ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-2 text-center shadow-lg">
              <div className="text-[10px] uppercase tracking-[0.18em] text-indigo-300 font-bold flex items-center justify-center gap-1.5">
                {!isMarkersMode && <MousePointerClick className="w-3.5 h-3.5 text-emerald-400" />}
                <span>
                  {isMarkersMode
                    ? "Xaritadan toping"
                    : activeQuestion?.candidate_ids?.length
                    ? "Ajratilgan 4 ta davlatdan a'zo BO'LMAGANINI bosing"
                    : "Xaritadan to'g'ri hudud ustiga bosing"}
                </span>
              </div>
              <div
                className={`${
                  (activeQuestion?.name_uz || "").length > 28
                    ? "text-sm sm:text-lg"
                    : "text-xl sm:text-2xl"
                } font-black text-white leading-tight mt-0.5`}
              >
                {activeQuestion?.name_uz}
              </div>
              {regionId === "uzbekistan" && activeQuestion?.capital_uz && (
                <div className="text-xs text-amber-300 font-semibold mt-0.5">
                  Markazi: {activeQuestion.capital_uz}
                  {activeQuestion.hint_uz ? ` • ${activeQuestion.hint_uz}` : ""}
                </div>
              )}
              {regionId === "alliances" && activeQuestion?.capital_uz && (
                <div className="text-xs text-sky-300 font-semibold mt-0.5">
                  {activeQuestion.capital_uz}
                </div>
              )}
            </div>
          ) : (
            <div
              className={`rounded-2xl px-4 py-2.5 border flex items-center justify-between gap-3 shadow-lg ${
                feedback.is_correct
                  ? "bg-emerald-950/95 border-emerald-500/60"
                  : "bg-red-950/95 border-red-500/60"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {feedback.is_correct ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-7 h-7 text-red-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-base font-black text-white leading-tight">
                    {feedback.is_correct
                      ? `To'g'ri! +${feedback.gained} ball`
                      : "Xato / Vaqt tugadi"}
                  </div>
                  <div className="text-xs text-slate-200 truncate">
                    {!feedback.is_correct && !isMarkersMode && pickedRegionName && (
                      <span>Siz bosdingiz: <strong>{pickedRegionName}</strong> • </span>
                    )}
                    To&apos;g&apos;ri javob: <strong>{feedback.correct_name_uz}</strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleNextQuestion}
                className="shrink-0 flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-slate-950 hover:bg-slate-100 font-black text-xs sm:text-sm shadow transition"
              >
                <span>{isLastQuestion ? "Natijani ko'rish" : "Keyingi savol"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Error Banner */}
        {answerError && (
          <div className="shrink-0 px-4 pb-1.5 z-20">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-red-950/90 border border-red-500/70 px-3.5 py-2 text-xs font-semibold text-red-100">
              <span>{answerError}</span>
              <button
                type="button"
                onClick={() => setAnswerError(null)}
                className="shrink-0 p-0.5 rounded hover:bg-red-800/60"
                aria-label="Yopish"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Interactive Map Card */}
        <div className="flex-1 min-h-[180px] px-4 py-1 flex flex-col">
          <div className="relative flex-1 w-full rounded-2xl overflow-hidden border-2 border-slate-700/80 shadow-xl bg-sky-100">
            <div className="absolute inset-0">
              <QuizMapCanvas
                instanceId="student-assignment-map"
                geojson={geojson}
                regionFilterId={regionId}
                subregionFilterId={subregionId}
                bbox={activeBbox}
                correctId={feedback ? feedback.correct_item_id : null}
                wrongId={
                  feedback && !feedback.is_correct && !isMarkersMode
                    ? feedback.picked_item_id || null
                    : null
                }
                candidateIds={!isMarkersMode ? activeQuestion?.candidate_ids || null : null}
                hoverable={!isMarkersMode && !feedback && !submittingAnswer}
                compactMarkers={isMarkersMode}
                showSmallTargets={!isMarkersMode}
                skipWorldBasemap={regionId === "uzbekistan"}
                markers={isMarkersMode ? activeQuestion?.markers || [] : []}
                revealedLetter={
                  isMarkersMode && feedback ? feedback.correct_letter || null : null
                }
                onPickMarker={
                  isMarkersMode && !feedback && !submittingAnswer
                    ? (letter) => void submitAnswer({ choice: letter })
                    : undefined
                }
                onPickFeature={
                  !isMarkersMode
                    ? (fid, fname) => {
                        if (!feedback && !submittingAnswer) {
                          void submitAnswer({ pickedItemId: fid, pickedItemName: fname });
                        }
                      }
                    : undefined
                }
              />
            </div>
            {!geojson && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 pointer-events-none">
                <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900/95 border border-slate-700 text-xs font-semibold text-slate-200">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>Xarita yuklanmoqda...</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2x2 Markers Buttons (when in markers mode) */}
        {isMarkersMode && (
          <div className="shrink-0 px-4 pt-2 pb-1 z-20">
            <div className="grid grid-cols-2 gap-2.5">
              {options.map((letter) => {
                const st = OPTION_STYLE[letter];
                const isSelected = pickedChoice === letter;
                const isAnswer = Boolean(feedback && feedback.correct_letter === letter);
                const isWrongPick = Boolean(
                  feedback && !feedback.is_correct && pickedChoice === letter
                );

                let stateClass = `${st.hover} active:translate-y-0.5 cursor-pointer`;
                if (feedback) {
                  if (isAnswer) stateClass = "ring-4 ring-emerald-300 brightness-110";
                  else if (isWrongPick) stateClass = "ring-2 ring-red-300 opacity-75";
                  else stateClass = "opacity-25";
                } else if (isSelected) {
                  stateClass = "ring-4 ring-white";
                }

                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={Boolean(feedback) || submittingAnswer}
                    onClick={() => void submitAnswer({ choice: letter })}
                    className={`relative h-[70px] sm:h-[78px] rounded-2xl border-b-[5px] ${st.bg} ${st.border} flex items-center justify-center text-white shadow-lg transition-all ${stateClass}`}
                  >
                    <span className="absolute top-2 left-2.5 text-sm sm:text-base opacity-95 leading-none">
                      {st.symbol}
                    </span>
                    {(isAnswer || (!feedback && isSelected)) && (
                      <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                      </span>
                    )}
                    {isWrongPick && (
                      <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-red-600 border-2 border-white flex items-center justify-center shadow">
                        <X className="w-3.5 h-3.5 text-white stroke-[3]" />
                      </span>
                    )}
                    <span className="text-2xl sm:text-3xl font-black">{letter}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Optional Countdown Progress Bar or Next Prompt Footer */}
        <footer className="shrink-0 px-3 sm:px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] z-20">
          {timeLimit > 0 && !feedback ? (
            <div className="h-7 w-full rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden relative flex items-center">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-linear ${timerColor}`}
                style={{ width: `${timerPct}%` }}
              />
              <div className="absolute inset-0 px-3 flex items-center justify-between text-xs font-black text-white drop-shadow">
                <span>Vaqt</span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{localTimer}s</span>
                </span>
              </div>
            </div>
          ) : (
            <div className="h-7 w-full rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-xs font-semibold text-slate-400">
              {feedback
                ? "Davom etish uchun «Keyingi savol» tugmasini bosing"
                : "Shoshmasdan xaritadan to'g'ri hududni toping"}
            </div>
          )}
        </footer>
      </div>
      {confirmFinishModal}
    </div>
  );
}
