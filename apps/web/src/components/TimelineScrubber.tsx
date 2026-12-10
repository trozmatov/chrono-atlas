"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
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
import { t } from "@/lib/i18n";
import { useAtlasStore } from "@/store/useAtlasStore";

type StepUnit = "100y" | "10y" | "1y" | "1m" | "1d";

const RESEARCH_PRESETS = [
  {
    label_uz: "Bronza davri (-2500)",
    label_en: "Bronze Age (2500 BCE)",
    jdn: dateToJdn(-2500, 1, 1),
    cam: { lng: 44.0, lat: 31.0, zoom: 3.3 },
    slug: "sumerian-city-states",
    mode: "none" as const,
  },
  {
    label_uz: "Ahamoniylar & Saklar (-480)",
    label_en: "Achaemenids & Scythia (480 BCE)",
    jdn: dateToJdn(-480, 1, 1),
    cam: { lng: 54.0, lat: 38.0, zoom: 3.1 },
    slug: "achaemenid-empire",
    mode: "none" as const,
  },
  {
    label_uz: "Rim • Kushon • Xan (117)",
    label_en: "Rome • Kushan • Han (117 CE)",
    jdn: dateToJdn(117, 1, 1),
    cam: { lng: 64.0, lat: 36.0, zoom: 2.5 },
    slug: "kushan-empire",
    mode: "none" as const,
  },
  {
    label_uz: "Somoniylar & Ipak yo'li (950)",
    label_en: "Samanids & Silk Road (950)",
    jdn: dateToJdn(950, 1, 1),
    cam: { lng: 64.5, lat: 38.5, zoom: 3.7 },
    slug: "samanid-empire",
    mode: "none" as const,
  },
  {
    label_uz: "Temuriylar Diff (1378 vs 1404)",
    label_en: "Timurid Diff (1378 vs 1404)",
    jdn: dateToJdn(1404, 1, 1),
    compareJdn: dateToJdn(1378, 1, 1),
    cam: { lng: 56.0, lat: 37.5, zoom: 3.4 },
    slug: "timurid-empire",
    mode: "diff" as const,
  },
  {
    label_uz: "Boburiylar & Buxoro (1600)",
    label_en: "Baburids & Bukhara (1600)",
    jdn: dateToJdn(1600, 1, 1),
    cam: { lng: 71.0, lat: 31.0, zoom: 3.3 },
    slug: "mughal-empire",
    mode: "none" as const,
  },
  {
    label_uz: "Zamonaviy Dunyo & O'zbekiston (2026)",
    label_en: "Modern World & Uzbekistan (2026)",
    jdn: dateToJdn(2026, 1, 1),
    cam: { lng: 64.5, lat: 41.3, zoom: 4.1 },
    slug: "republic-of-uzbekistan",
    mode: "none" as const,
  },
];

export function TimelineScrubber() {
  const {
    lang,
    primaryJdn,
    compareJdn,
    compareMode,
    datePrecision,
    setPrimaryJdn,
    setCompareJdn,
    setDatePrecision,
    setCompareMode,
    setDiffPolitySlug,
    setSelectedPolitySlug,
    setCamera,
  } = useAtlasStore();

  const [playing, setPlaying] = useState(false);
  const [stepUnit, setStepUnit] = useState<StepUnit>("10y");
  const [jumpInput, setJumpInput] = useState("");
  const [editingTarget, setEditingTarget] = useState<"primary" | "compare">("primary");

  const activeJdn =
    editingTarget === "compare" && compareMode !== "none" ? compareJdn : primaryJdn;
  const activeParts = jdnToDate(activeJdn);

  const applyStep = (dir: 1 | -1) => {
    const targetJdn =
      editingTarget === "compare" && compareMode !== "none" ? compareJdn : primaryJdn;
    const setter =
      editingTarget === "compare" && compareMode !== "none" ? setCompareJdn : setPrimaryJdn;

    if (stepUnit === "1d") {
      setDatePrecision("day");
      setter(targetJdn + dir);
      return;
    }
    if (stepUnit === "1m") {
      setDatePrecision("month");
      setter(targetJdn + dir * 30);
      return;
    }

    setDatePrecision("year");
    const deltaYears = stepUnit === "100y" ? 100 : stepUnit === "10y" ? 10 : 1;
    const current = jdnToDate(targetJdn);
    let nextYear = current.year + dir * deltaYears;
    if (nextYear === 0) nextYear = dir > 0 ? 1 : -1;
    nextYear = Math.max(MIN_HISTORICAL_YEAR, Math.min(MAX_HISTORICAL_YEAR, nextYear));
    setter(dateToJdn(nextYear, current.month, current.day));
  };

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      applyStep(1);
    }, 350);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, primaryJdn, compareJdn, stepUnit, editingTarget, compareMode]);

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
    const safeYear = normalizeHistoricalYear(rawYear);
    const nextJdn = dateToJdn(safeYear, activeParts.month, activeParts.day);
    if (editingTarget === "compare" && compareMode !== "none") {
      setCompareJdn(nextJdn);
    } else {
      setPrimaryJdn(nextJdn);
    }
  };

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(jumpInput, 10);
    if (Number.isNaN(parsed)) return;
    handleSliderChange(parsed);
    setJumpInput("");
  };

  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-5 py-3 flex flex-col gap-2.5 z-20 transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => applyStep(-1)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
            title="←"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? t(lang, "pauseBtn") : t(lang, "playBtn")}</span>
          </button>
          <button
            type="button"
            onClick={() => applyStep(1)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
            title="→"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1 ml-2 bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-0.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 px-2">
              {t(lang, "stepLabel")}
            </span>
            {(["100y", "10y", "1y", "1m", "1d"] as StepUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => {
                  setStepUnit(u);
                  const p: DatePrecision = u === "1d" ? "day" : u === "1m" ? "month" : "year";
                  setDatePrecision(p);
                }}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition ${
                  stepUnit === u
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          {compareMode !== "none" && (
            <div className="flex items-center gap-1 ml-2 bg-slate-100 dark:bg-slate-950 border border-amber-500/50 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setEditingTarget("primary")}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                  editingTarget === "primary"
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                B: {formatJdnLabel(primaryJdn, lang, datePrecision)}
              </button>
              <button
                type="button"
                onClick={() => setEditingTarget("compare")}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                  editingTarget === "compare"
                    ? "bg-amber-600 text-white"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                A: {formatJdnLabel(compareJdn, lang, datePrecision)}
              </button>
            </div>
          )}
        </div>

        {/* Benchmark Quick Jumps */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
            {t(lang, "presetsLabel")}
          </span>
          {RESEARCH_PRESETS.map((preset) => (
            <button
              key={preset.label_en}
              type="button"
              onClick={() => {
                setPlaying(false);
                setPrimaryJdn(preset.jdn);
                if (preset.compareJdn) setCompareJdn(preset.compareJdn);
                setCompareMode(preset.mode);
                if (preset.mode === "diff") setDiffPolitySlug(preset.slug);
                setSelectedPolitySlug(preset.slug);
                setCamera(preset.cam);
              }}
              className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700/80 whitespace-nowrap transition"
            >
              {lang === "uz" ? preset.label_uz : preset.label_en}
            </button>
          ))}
        </div>

        {/* Exact Year Input */}
        <form onSubmit={handleJump} className="flex items-center gap-1.5">
          <input
            type="number"
            min={MIN_HISTORICAL_YEAR}
            max={MAX_HISTORICAL_YEAR}
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            placeholder={t(lang, "jumpYearPlaceholder")}
            className="w-36 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
          >
            {t(lang, "goBtn")}
          </button>
        </form>
      </div>

      {/* Continuous 60 FPS GPU Scrubber */}
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 w-24">
          {lang === "uz" ? "mil. avv. 3000" : "3000 BCE"}
        </span>
        <input
          type="range"
          min={MIN_HISTORICAL_YEAR}
          max={MAX_HISTORICAL_YEAR}
          value={activeParts.year}
          onChange={(e) => handleSliderChange(Number(e.target.value))}
          className="flex-1 accent-blue-600 dark:accent-blue-500 h-2 bg-slate-200 dark:bg-slate-800 rounded-lg cursor-pointer"
        />
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 w-16 text-right">
          {lang === "uz" ? "2026-yil" : "2026 CE"}
        </span>
      </div>

      {/* Macro Historical Epochs Bar */}
      <div className="grid grid-cols-5 gap-1.5">
        {HISTORICAL_EPOCHS.map((ep) => {
          const isCurrent =
            activeParts.year >= ep.startYear && activeParts.year <= ep.endYear;
          return (
            <button
              key={ep.id}
              type="button"
              onClick={() => handleSliderChange(Math.round((ep.startYear + ep.endYear) / 2))}
              className={`text-left px-2.5 py-1 rounded-md border text-[11px] transition truncate ${
                isCurrent
                  ? "bg-blue-600/15 dark:bg-blue-600/20 border-blue-500/60 text-blue-800 dark:text-blue-200 font-semibold"
                  : "bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              {lang === "uz" ? ep.name_uz : ep.name_en}
            </button>
          );
        })}
      </div>
    </div>
  );
}
