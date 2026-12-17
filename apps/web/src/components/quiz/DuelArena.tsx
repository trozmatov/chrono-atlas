"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Crown,
  LogOut,
  Music,
  RotateCcw,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { useProAccess } from "@/hooks/useProAccess";
import { apiFetch } from "@/lib/api";
import {
  playCorrect,
  playTick,
  playVictory,
  playWrong,
  startQuizMusic,
  stopQuizMusic,
  vibrateReveal,
} from "@/lib/quizAudio";
import type { QuizItemMeta, QuizRegionDef, QuizSubregionDef } from "@/lib/quizTypes";
import { ConfettiOverlay } from "./ConfettiOverlay";
import { QuizMapCanvas } from "./QuizMapCanvas";

interface DuelArenaProps {
  token: string | null;
  region: QuizRegionDef;
  subregion: QuizSubregionDef;
  questions: QuizItemMeta[];
  geojson: GeoJSON.FeatureCollection;
  player1Name: string;
  player2Name: string;
  onRecordSaved: (regionId: string, bestScore: number, bestPlayerName: string) => void;
  onReplay: () => void;
  onBackToLobby: () => void;
}

interface PlayerRoundFeedback {
  pickedId: string;
  pickedName: string;
  isCorrect: boolean;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function DuelArena({
  token,
  region,
  subregion,
  questions,
  geojson,
  player1Name,
  player2Name,
  onRecordSaved,
  onReplay,
  onBackToLobby,
}: DuelArenaProps) {
  const { freeProActive } = useProAccess();
  const canSaveRecord = Boolean(token || freeProActive);
  const p1Questions = useMemo(() => shuffleArray(questions), [questions]);
  const p2Questions = useMemo(() => {
    const s = shuffleArray(questions);
    // Avoid identical first question when pool >= 2
    if (s.length > 1 && s[0].id === p1Questions[0].id) {
      [s[0], s[1]] = [s[1], s[0]];
    }
    return s;
  }, [questions, p1Questions]);

  const candidateMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const q of questions) {
      if (q.distractor_ids && q.distractor_ids.length >= 3) {
        const picked = shuffleArray(q.distractor_ids).slice(0, 3);
        map.set(q.id, shuffleArray([q.id, ...picked]));
      }
    }
    return map;
  }, [questions]);

  const totalRounds = questions.length;
  const [roundIdx, setRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(20);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [finished, setFinished] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);

  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [p1Feedback, setP1Feedback] = useState<PlayerRoundFeedback | null>(null);
  const [p2Feedback, setP2Feedback] = useState<PlayerRoundFeedback | null>(null);
  const [roundTimedOut, setRoundTimedOut] = useState(false);

  const autoAdvanceTimerRef = useRef<number | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const p1Target = p1Questions[roundIdx];
  const p2Target = p2Questions[roundIdx];
  const roundSettled = (Boolean(p1Feedback) && Boolean(p2Feedback)) || roundTimedOut;
  const isUrgentMusic = !roundSettled && timeLeft <= 5;

  // Background music during active 1v1 Duel rounds (with urgent final-5s groove)
  useEffect(() => {
    if (!finished && soundEnabled && musicEnabled) {
      startQuizMusic(isUrgentMusic ? "urgent" : "quiz");
    } else {
      stopQuizMusic();
    }
  }, [finished, soundEnabled, musicEnabled, isUrgentMusic]);

  useEffect(() => {
    return () => stopQuizMusic();
  }, []);

  const advanceRound = () => {
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (roundIdx + 1 >= totalRounds) {
      finishMatch();
      return;
    }
    setRoundIdx((r) => r + 1);
    setTimeLeft(20);
    setP1Feedback(null);
    setP2Feedback(null);
    setRoundTimedOut(false);
  };

  const finishMatch = () => {
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setFinished(true);
    playVictory(soundRef.current);
  };

  // Persist highest score once match finishes
  useEffect(() => {
    if (!finished) return;
    const topScore = Math.max(p1Score, p2Score);
    const topName =
      p1Score === p2Score
        ? `${player1Name} / ${player2Name}`
        : p1Score > p2Score
        ? player1Name
        : player2Name;

    if (topScore > 0 && canSaveRecord) {
      apiFetch<{
        record: {
          region_id: string;
          best_score: number;
          best_player_name: string;
          is_new_record: boolean;
        };
      }>("/quiz/records", token, {
        method: "POST",
        body: JSON.stringify({
          region_id: region.id,
          subregion_id: subregion.id,
          score: topScore,
          player_name: topName,
          question_count: totalRounds,
        }),
      })
        .then((res) => {
          setIsNewRecord(Boolean(res.record.is_new_record));
          onRecordSaved(
            res.record.region_id,
            res.record.best_score,
            res.record.best_player_name
          );
        })
        .catch(() => {
          // ignore save error silently
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  // Countdown timer per round
  useEffect(() => {
    if (finished || roundSettled) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setRoundTimedOut(true);
          return 0;
        }
        if (prev <= 6) {
          playTick(soundRef.current);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [finished, roundSettled, roundIdx]);

  // Auto-advance 2.5 seconds after both players answer or timeout
  useEffect(() => {
    if (finished || !roundSettled) return;
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      advanceRound();
    }, 2500);
    return () => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundSettled, finished, roundIdx]);

  const handlePlayerPick = (playerNum: 1 | 2, pickedId: string, pickedName: string) => {
    if (finished || roundTimedOut) return;
    if (playerNum === 1) {
      if (p1Feedback) return;
      const isCorrect = pickedId === p1Target.id;
      vibrateReveal(isCorrect);
      if (isCorrect) {
        setP1Score((s) => s + 100);
        playCorrect(soundRef.current);
      } else {
        playWrong(soundRef.current);
      }
      setP1Feedback({ pickedId, pickedName, isCorrect });
    } else {
      if (p2Feedback) return;
      const isCorrect = pickedId === p2Target.id;
      vibrateReveal(isCorrect);
      if (isCorrect) {
        setP2Score((s) => s + 100);
        playCorrect(soundRef.current);
      } else {
        playWrong(soundRef.current);
      }
      setP2Feedback({ pickedId, pickedName, isCorrect });
    }
  };

  if (finished) {
    const isTie = p1Score === p2Score;
    const winnerName = p1Score > p2Score ? player1Name : player2Name;
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
        <ConfettiOverlay active={true} />
        <div className="relative z-10 max-w-xl w-full bg-slate-900/95 border border-slate-700 rounded-3xl p-8 text-center shadow-2xl space-y-6">
          <div className="w-20 h-20 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto text-amber-400">
            <Crown className="w-11 h-11" />
          </div>

          <div>
            <p className="text-sm uppercase tracking-widest text-blue-400 font-bold mb-1">
              {region.name_uz} • {subregion.name_uz}
            </p>
            <h1 className="text-4xl font-black text-white">
              {isTie ? "Durang!" : `G'olib: ${winnerName}!`}
            </h1>
            {isNewRecord && (
              <span className="inline-block mt-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
                ★ Yangi Rekord O&apos;rnatildi!
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div
              className={`p-5 rounded-2xl border ${
                p1Score >= p2Score
                  ? "bg-blue-600/20 border-blue-400"
                  : "bg-slate-950 border-slate-800"
              }`}
            >
              <div className="text-sm text-slate-300 font-semibold">{player1Name}</div>
              <div className="text-4xl font-black text-blue-400 mt-1">{p1Score}</div>
              <div className="text-xs text-slate-400 mt-1">ball</div>
            </div>
            <div
              className={`p-5 rounded-2xl border ${
                p2Score >= p1Score
                  ? "bg-amber-600/20 border-amber-400"
                  : "bg-slate-950 border-slate-800"
              }`}
            >
              <div className="text-sm text-slate-300 font-semibold">{player2Name}</div>
              <div className="text-4xl font-black text-amber-400 mt-1">{p2Score}</div>
              <div className="text-xs text-slate-400 mt-1">ball</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={onReplay}
              className="flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-base transition"
            >
              <RotateCcw className="w-5 h-5" />
              <span>Qayta o&apos;ynash</span>
            </button>
            <button
              type="button"
              onClick={onBackToLobby}
              className="py-3.5 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold text-base transition"
            >
              Boshqa hududni tanlash
            </button>
          </div>

          {!canSaveRecord && (
            <div className="pt-2 border-t border-slate-800 text-xs text-slate-400">
              Demo rejimda rekordlar saqlanmaydi •{" "}
              <Link href="/pro" className="text-amber-300 font-bold hover:underline">
                Barcha hududlar va Kahoot uchun Pro versiya →
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-screen bg-slate-950 text-white flex flex-col overflow-hidden">
      {/* Top Smartboard Control Header */}
      <header className="min-h-[56px] h-auto py-1.5 px-2 sm:h-16 sm:py-0 sm:px-4 shrink-0 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-1.5 sm:gap-3 z-20">
        {/* Player 1 Score */}
        <div className="flex items-center gap-2 sm:gap-3 bg-blue-950/70 border border-blue-500/40 rounded-xl px-2.5 py-1 sm:px-4 sm:py-1.5 min-w-0 sm:min-w-[170px]">
          <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-blue-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-blue-300 font-semibold truncate">{player1Name}</div>
            <div className="text-base sm:text-xl font-black text-white leading-none">{p1Score}</div>
          </div>
        </div>

        {/* Center: Region + Round + Timer + Controls */}
        <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap justify-center">
          <div className="hidden lg:block text-right">
            <div className="text-xs font-bold text-slate-200">{region.name_uz}</div>
            <div className="text-[11px] text-slate-400">{subregion.name_uz}</div>
          </div>

          <div className="px-2 sm:px-3.5 py-1 sm:py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm font-bold text-slate-100">
            {roundIdx + 1}/{totalRounds}
          </div>

          <div
            className={`flex items-center gap-1 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-xl border font-black text-sm sm:text-lg min-w-[60px] sm:min-w-[80px] justify-center transition ${
              timeLeft <= 5
                ? "bg-red-600/25 border-red-500 text-red-300 animate-pulse"
                : "bg-slate-950 border-slate-700 text-amber-300"
            }`}
          >
            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{timeLeft}s</span>
          </div>

          <button
            type="button"
            onClick={advanceRound}
            className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition"
          >
            <span className="hidden sm:inline">Keyingisi</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMusicEnabled((m) => !m)}
            title={musicEnabled ? "Fon musiqasini o'chirish" : "Fon musiqasini yoqish"}
            className={`p-1.5 sm:p-2 rounded-xl border transition ${
              musicEnabled && soundEnabled
                ? "bg-indigo-600/25 border-indigo-500/60 text-indigo-300 hover:bg-indigo-600/35"
                : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-500"
            }`}
          >
            <Music className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? "Ovozni o'chirish" : "Ovozni yoqish"}
            className="p-1.5 sm:p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>

          <button
            type="button"
            onClick={() => setConfirmExitOpen(true)}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-red-950/70 hover:bg-red-900 border border-red-700/60 text-xs font-bold text-red-200"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Yakunlash</span>
          </button>
        </div>

        {/* Player 2 Score */}
        <div className="flex items-center justify-end gap-2 sm:gap-3 bg-amber-950/70 border border-amber-500/40 rounded-xl px-2.5 py-1 sm:px-4 sm:py-1.5 min-w-0 sm:min-w-[170px] text-right">
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] text-amber-300 font-semibold truncate">{player2Name}</div>
            <div className="text-base sm:text-xl font-black text-white leading-none">{p2Score}</div>
          </div>
          <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-amber-400 shrink-0" />
        </div>
      </header>

      {/* Split-Screen Dual Maps */}
      <div className="flex-1 grid grid-cols-1 grid-rows-2 divide-y-4 md:grid-cols-2 md:grid-rows-1 md:divide-y-0 md:divide-x-4 divide-slate-800 min-h-0">
        {[
          {
            num: 1 as const,
            name: player1Name,
            target: p1Target,
            feedback: p1Feedback,
            accentClass: "border-blue-500/70",
            badgeBg: "bg-blue-600",
          },
          {
            num: 2 as const,
            name: player2Name,
            target: p2Target,
            feedback: p2Feedback,
            accentClass: "border-amber-500/70",
            badgeBg: "bg-amber-600",
          },
        ].map((side) => {
          const showCorrectId =
            side.feedback || roundTimedOut ? side.target.id : null;
          const showWrongId =
            side.feedback && !side.feedback.isCorrect ? side.feedback.pickedId : null;
          const revealCountry =
            side.target.reveal_name_uz && side.target.reveal_name_uz !== side.target.name_uz
              ? side.target.reveal_name_uz
              : null;

          return (
            <div key={side.num} className="relative h-full min-h-0">
              <QuizMapCanvas
                instanceId={`duel-p${side.num}`}
                geojson={geojson}
                regionFilterId={region.id}
                subregionFilterId={subregion.id}
                bbox={subregion.id === "non_member_odd_one" ? side.target.bbox : subregion.bbox}
                correctId={showCorrectId}
                wrongId={showWrongId}
                candidateIds={candidateMap.get(side.target.id) || null}
                hoverable={!side.feedback && !roundTimedOut}
                onPickFeature={(fid, fname) => handlePlayerPick(side.num, fid, fname)}
              />

              {/* Target Prompt Card */}
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 w-[min(92%,430px)] pointer-events-none">
                <div
                  className={`bg-slate-950/95 backdrop-blur-md border-2 ${side.accentClass} rounded-2xl px-4 py-2.5 shadow-2xl text-center`}
                >
                  <div className="flex items-center justify-center gap-2 mb-0.5">
                    <span
                      className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${side.badgeBg} text-white font-bold`}
                    >
                      {side.name}
                    </span>
                    <span className="text-[11px] text-slate-300">
                      {candidateMap.has(side.target.id)
                        ? "Ajratilgan 4 tadan a'zo EMASINI bosing:"
                        : "Xaritadan toping:"}
                    </span>
                  </div>
                  <div
                    className={`${
                      side.target.name_uz.length > 28 ? "text-base sm:text-lg" : "text-xl sm:text-2xl"
                    } font-black text-white leading-tight`}
                  >
                    {side.target.name_uz}
                  </div>
                  {region.id === "uzbekistan" && (
                    <div className="text-xs text-amber-300 mt-1 font-medium">
                      Markazi: {side.target.capital_uz} • {side.target.hint_uz}
                    </div>
                  )}
                  {region.id === "alliances" && side.target.capital_uz && (
                    <div className="text-xs text-sky-300 mt-1 font-medium">
                      {side.target.capital_uz}
                    </div>
                  )}
                </div>
              </div>

              {/* Instant Result Toast */}
              {(side.feedback || roundTimedOut) && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
                  {side.feedback?.isCorrect ? (
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/95 text-white font-bold text-sm shadow-xl border border-emerald-300">
                      <CheckCircle2 className="w-5 h-5" />
                      <span>
                        To&apos;g&apos;ri! +100 ball{revealCountry ? ` (${revealCountry})` : ""}
                      </span>
                    </div>
                  ) : side.feedback ? (
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600/95 text-white font-bold text-sm shadow-xl border border-red-300">
                      <XCircle className="w-5 h-5" />
                      <span>
                        Xato! Siz bosdingiz: {side.feedback.pickedName}
                        {revealCountry ? ` • Javob: ${revealCountry}` : ""}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900/95 text-amber-300 font-bold text-sm shadow-xl border border-amber-500/60">
                      <Clock className="w-5 h-5" />
                      <span>
                        Vaqt tugadi! {revealCountry ? `Javob: ${revealCountry}` : "To'g'ri hudud yashilda ko'rsatildi"}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Early Exit Confirmation Modal */}
      {confirmExitOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 text-center shadow-2xl">
            <h3 className="text-lg font-bold text-white">O&apos;yinni yakunlaysizmi?</h3>
            <p className="text-xs text-slate-400">
              Joriy ballar saqlanib, g&apos;olib e&apos;lon qilinadi.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200"
              >
                Davom etish
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExitOpen(false);
                  finishMatch();
                }}
                className="py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-bold text-white"
              >
                Ha, yakunlash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
