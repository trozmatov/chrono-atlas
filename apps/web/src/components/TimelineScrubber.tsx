"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crown, Lock, Pause, Play } from "lucide-react";
import { DEMO_MAX_YEAR, DEMO_MIN_YEAR, isYearAllowedInDemo } from "@/lib/demoConfig";
import { useProAccess } from "@/hooks/useProAccess";
import {
  dateToJdn,
  formatJdnLabel,
  HISTORICAL_EPOCHS,
  jdnToDate,
  MAX_HISTORICAL_YEAR,
  MIN_HISTORICAL_YEAR,
  normalizeHistoricalYear,
  type DatePrecision,
} from "@/lib/jdn";
import { useAtlasStore } from "@/store/useAtlasStore";

type StepUnit = "100y" | "10y" | "1y" | "1m" | "1d";

const SHORT_EPOCH_LABELS: Record<string, { uz: string; en: string }> = {
  bronze: { uz: "Bronza", en: "Bronze" },
  classical: { uz: "Antik", en: "Classical" },
  medieval: { uz: "O'rta asrlar", en: "Medieval" },
  early_modern: { uz: "Yangi davr", en: "Early Modern" },
  contemporary: { uz: "Zamonaviy", en: "Modern" },
};

export function TimelineScrubber() {
  const {
    token,
    user,
    lang,
    projectionMode,
    primaryJdn,
    compareJdn,
    compareMode,
    datePrecision,
    setPrimaryJdn,
    setCompareJdn,
    setDatePrecision,
  } = useAtlasStore();

  const router = useRouter();
  const { freeProActive } = useProAccess();
  const isGuest = (!token || !user) && !freeProActive;
  const globeLocked = isGuest && projectionMode === "globe";

  const [playing, setPlaying] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [stepUnit, setStepUnit] = useState<StepUnit>("10y");
  const [editingTarget, setEditingTarget] = useState<"primary" | "compare">("primary");
  const [editingYear, setEditingYear] = useState(false);
  const [yearDraft, setYearDraft] = useState("");

  useEffect(() => {
    if (globeLocked && playing) {
      setPlaying(false);
    }
  }, [globeLocked, playing]);

  const activeJdn =
    editingTarget === "compare" && compareMode !== "none" ? compareJdn : primaryJdn;
  const activeParts = jdnToDate(activeJdn);

  const applyStep = (dir: 1 | -1, fromPlay = false) => {
    if (globeLocked) {
      if (fromPlay) setPlaying(false);
      else router.push("/pro?feature=globe");
      return;
    }
    const targetJdn =
      editingTarget === "compare" && compareMode !== "none" ? compareJdn : primaryJdn;
    const setter =
      editingTarget === "compare" && compareMode !== "none" ? setCompareJdn : setPrimaryJdn;

    if (stepUnit === "1d") {
      const nextJdn = targetJdn + dir;
      if (isGuest && !isYearAllowedInDemo(jdnToDate(nextJdn).year)) {
        if (fromPlay) setPlaying(false);
        else router.push("/pro?feature=timeline");
        return;
      }
      setDatePrecision("day");
      setter(nextJdn);
      return;
    }
    if (stepUnit === "1m") {
      const nextJdn = targetJdn + dir * 30;
      if (isGuest && !isYearAllowedInDemo(jdnToDate(nextJdn).year)) {
        if (fromPlay) setPlaying(false);
        else router.push("/pro?feature=timeline");
        return;
      }
      setDatePrecision("month");
      setter(nextJdn);
      return;
    }

    setDatePrecision("year");
    const deltaYears = stepUnit === "100y" ? 100 : stepUnit === "10y" ? 10 : 1;
    const current = jdnToDate(targetJdn);
    let nextYear = current.year + dir * deltaYears;
    if (nextYear === 0) nextYear = dir > 0 ? 1 : -1;
    nextYear = Math.max(MIN_HISTORICAL_YEAR, Math.min(MAX_HISTORICAL_YEAR, nextYear));
    if (isGuest && !isYearAllowedInDemo(nextYear)) {
      if (fromPlay) {
        setPlaying(false);
        setter(dateToJdn(dir > 0 ? DEMO_MAX_YEAR : DEMO_MIN_YEAR, current.month, current.day));
      } else {
        router.push("/pro?feature=timeline");
      }
      return;
    }
    setter(dateToJdn(nextYear, current.month, current.day));
  };

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      applyStep(1, true);
    }, 350);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, primaryJdn, compareJdn, stepUnit, editingTarget, compareMode, isGuest]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        applyStep(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        applyStep(-1);
      } else if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryJdn, compareJdn, stepUnit, editingTarget, compareMode]);

  const handleSliderChange = (rawYear: number) => {
    if (globeLocked) {
      router.push("/pro?feature=globe");
      return;
    }
    const safeYear = normalizeHistoricalYear(rawYear);
    if (isGuest && !isYearAllowedInDemo(safeYear)) {
      router.push("/pro?feature=timeline");
      return;
    }
    const nextJdn = dateToJdn(safeYear, activeParts.month, activeParts.day);
    if (editingTarget === "compare" && compareMode !== "none") {
      setCompareJdn(nextJdn);
    } else {
      setPrimaryJdn(nextJdn);
    }
  };

  const commitYearDraft = () => {
    const parsed = parseInt(yearDraft, 10);
    if (!Number.isNaN(parsed)) {
      handleSliderChange(parsed);
    }
    setEditingYear(false);
  };

  return (
    <div className="absolute bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-1rem)] sm:w-[calc(100%-1.5rem)] max-w-[660px] pointer-events-auto">
      <div className="bg-white/95 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-300/90 dark:border-slate-700/80 rounded-2xl shadow-2xl px-2.5 py-2 sm:px-4 sm:py-2.5 flex flex-col gap-1.5 sm:gap-2 transition-all">
        {/* Top Row: Centered Playback + Editable Year + Step Granularity + Minimize */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          {/* Left: Comparison A/B selector when in compare mode, or subtle spacer for centering */}
          <div className="flex items-center gap-1 min-w-0 sm:min-w-[72px]">
            {compareMode !== "none" ? (
              <div className="flex items-center bg-slate-100 dark:bg-slate-950 border border-amber-500/50 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setEditingTarget("compare")}
                  className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                    editingTarget === "compare"
                      ? "bg-amber-600 text-white"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  A
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTarget("primary")}
                  className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                    editingTarget === "primary"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  B
                </button>
              </div>
            ) : globeLocked ? (
              <Link
                href="/pro?feature=globe"
                className="text-[10px] font-bold text-amber-600 dark:text-amber-300 hover:underline flex items-center gap-1"
                title="3D Globus demo rejimida faqat 1402-yilda ishlaydi"
              >
                <Crown className="w-3 h-3 shrink-0" />
                <span>3D: 1402</span>
              </Link>
            ) : isGuest ? (
              <Link
                href="/pro?feature=timeline"
                className="text-[10px] font-bold text-amber-600 dark:text-amber-300 hover:underline flex items-center gap-1"
                title="Bepul rejimda 1300–1750-yillar ochiq"
              >
                <Crown className="w-3 h-3 shrink-0" />
                <span>1300–1750</span>
              </Link>
            ) : (
              <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 hidden sm:inline">
                {lang === "uz" ? "−3000..2026" : "3000 BCE..2026"}
              </span>
            )}
          </div>

          {/* Center: Step Back / Play / Editable Year / Step Forward */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyStep(-1)}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300/80 dark:border-slate-700 transition"
              title="←"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="p-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition flex items-center gap-1"
              title="Space"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>

            {editingYear ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitYearDraft();
                }}
              >
                <input
                  type="number"
                  autoFocus
                  min={MIN_HISTORICAL_YEAR}
                  max={MAX_HISTORICAL_YEAR}
                  value={yearDraft}
                  onChange={(e) => setYearDraft(e.target.value)}
                  onBlur={commitYearDraft}
                  placeholder="-3000..2026"
                  className="w-28 text-center rounded-lg bg-white dark:bg-slate-950 border-2 border-blue-500 px-2 py-1 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setYearDraft(String(activeParts.year));
                  setEditingYear(true);
                }}
                title={
                  lang === "uz"
                    ? "Aniq yil kiritish uchun bosing"
                    : "Click to type an exact year"
                }
                className="min-w-[96px] sm:min-w-[118px] px-2 sm:px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-950 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white transition"
              >
                {formatJdnLabel(activeJdn, lang, datePrecision)}
              </button>
            )}

            <button
              type="button"
              onClick={() => applyStep(1)}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300/80 dark:border-slate-700 transition"
              title="→"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Right: Compact Step Unit Selector + Collapse Button */}
          <div className="flex items-center gap-1.5">
            <div className="hidden sm:flex items-center bg-slate-100 dark:bg-slate-950 border border-slate-300/80 dark:border-slate-800 rounded-lg p-0.5">
              {(["100y", "10y", "1y", "1m", "1d"] as StepUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setStepUnit(u);
                    const p: DatePrecision = u === "1d" ? "day" : u === "1m" ? "month" : "year";
                    setDatePrecision(p);
                  }}
                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition ${
                    stepUnit === u
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setMinimized((m) => !m)}
              title={minimized ? "Expand timeline" : "Minimize timeline"}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-300/80 dark:border-slate-700 transition"
            >
              {minimized ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Slider + 5 Centered Era Pill Buttons */}
        {!minimized && (
          <>
            <div className="flex items-center gap-2.5 px-1">
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                {lang === "uz" ? "−3000" : "3000 BCE"}
              </span>
              <input
                type="range"
                min={MIN_HISTORICAL_YEAR}
                max={MAX_HISTORICAL_YEAR}
                value={activeParts.year}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                className="flex-1 accent-blue-600 dark:accent-blue-500 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg cursor-pointer"
              />
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                2026
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap sm:justify-center pb-0.5">
              {HISTORICAL_EPOCHS.map((ep) => {
                const isCurrent =
                  activeParts.year >= ep.startYear && activeParts.year <= ep.endYear;
                const shortLabel = SHORT_EPOCH_LABELS[ep.id];
                const eraAllowed =
                  !globeLocked &&
                  (!isGuest || !(ep.endYear < DEMO_MIN_YEAR || ep.startYear > DEMO_MAX_YEAR));
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => {
                      if (globeLocked) {
                        router.push("/pro?feature=globe");
                        return;
                      }
                      if (!eraAllowed) {
                        router.push("/pro?feature=timeline");
                        return;
                      }
                      const targetYr = isGuest
                        ? ep.id === "medieval"
                          ? 1402
                          : ep.id === "early_modern"
                          ? 1620
                          : Math.min(
                              DEMO_MAX_YEAR,
                              Math.max(DEMO_MIN_YEAR, Math.round((ep.startYear + ep.endYear) / 2))
                            )
                        : Math.round((ep.startYear + ep.endYear) / 2);
                      handleSliderChange(targetYr);
                    }}
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                      isCurrent
                        ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                        : !eraAllowed
                        ? "bg-slate-100/60 dark:bg-slate-900/60 border-slate-300/60 dark:border-slate-800 text-slate-400 dark:text-slate-500 hover:border-amber-500/60"
                        : "bg-slate-100/80 dark:bg-slate-800/80 border-slate-300/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    <span>{shortLabel ? shortLabel[lang] : lang === "uz" ? ep.name_uz : ep.name_en}</span>
                    {!eraAllowed && <Lock className="w-2.5 h-2.5 text-amber-500" />}
                  </button>
                );
              })}
            </div>

            <div className="flex sm:hidden items-center justify-center gap-1">
              {(["100y", "10y", "1y", "1m", "1d"] as StepUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setStepUnit(u);
                    const p: DatePrecision = u === "1d" ? "day" : u === "1m" ? "month" : "year";
                    setDatePrecision(p);
                  }}
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded border transition ${
                    stepUnit === u
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-slate-100 dark:bg-slate-950 border-slate-300/80 dark:border-slate-800 text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
