"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Search, TrendingUp, X } from "lucide-react";
import {
  buildGdpYearSnapshots,
  formatGdpUsd,
  formatPerCapita,
  interpolateCountryAtYear,
  type GdpCountrySeries,
  type GdpMetric,
  type GdpRegionFilter,
} from "@/lib/gdpUtils";
import type { Language } from "@/lib/jdn";

interface GdpExplorerDrawerProps {
  open: boolean;
  onClose: () => void;
  gdpSeries: GdpCountrySeries[];
  currentYear: number;
  lang: Language;
  metric: GdpMetric;
  onMetricChange: (metric: GdpMetric) => void;
  selectedIso: string | null;
  onSelectIso: (iso: string | null) => void;
  onJumpYear: (year: number) => void;
  onFlyToCountry: (center: [number, number], zoom?: number) => void;
}

const MILESTONE_YEARS = [1820, 1900, 1950, 1970, 1990, 2000, 2010, 2020, 2025];

export function GdpExplorerDrawer({
  open,
  onClose,
  gdpSeries,
  currentYear,
  lang,
  metric,
  onMetricChange,
  selectedIso,
  onSelectIso,
  onJumpYear,
  onFlyToCountry,
}: GdpExplorerDrawerProps) {
  const isUz = lang === "uz";
  const [regionFilter, setRegionFilter] = useState<GdpRegionFilter>("all");
  const [query, setQuery] = useState("");
  const [compareIso, setCompareIso] = useState<string>("KAZ");
  const [chartSince1820, setChartSince1820] = useState(false);
  const [animating, setAnimating] = useState(false);
  const yearRef = useRef(currentYear);
  yearRef.current = currentYear;

  useEffect(() => {
    if (!open) {
      setAnimating(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!animating || !open) return;
    const id = window.setInterval(() => {
      const cur = yearRef.current;
      const startFrom = cur < 1960 || cur >= 2025 ? 1960 : cur + 1;
      onJumpYear(startFrom);
      if (startFrom >= 2025) {
        setAnimating(false);
      }
    }, 220);
    return () => window.clearInterval(id);
  }, [animating, open, onJumpYear]);

  const activeIso = useMemo(() => {
    if (selectedIso && gdpSeries.some((c) => c.iso === selectedIso)) {
      return selectedIso;
    }
    return gdpSeries.find((c) => c.iso === "UZB")?.iso || gdpSeries[0]?.iso || "";
  }, [selectedIso, gdpSeries]);

  const effectiveCompareIso = useMemo(() => {
    if (!compareIso || compareIso === activeIso) return "";
    return gdpSeries.some((c) => c.iso === compareIso) ? compareIso : "";
  }, [compareIso, activeIso, gdpSeries]);

  const allSnapshots = useMemo(
    () => buildGdpYearSnapshots(gdpSeries, currentYear, metric),
    [gdpSeries, currentYear, metric]
  );

  const filteredSnapshots = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allSnapshots.filter((item) => {
      if (regionFilter !== "all" && item.region !== regionFilter) return false;
      if (!q) return true;
      return (
        item.name_uz.toLowerCase().includes(q) ||
        item.name_en.toLowerCase().includes(q) ||
        item.iso.toLowerCase().includes(q)
      );
    });
  }, [allSnapshots, regionFilter, query]);

  const maxBarValue = useMemo(() => {
    if (filteredSnapshots.length === 0) return 1;
    return Math.max(
      1,
      ...filteredSnapshots.map((s) => (metric === "gdp_b" ? s.gdp_b : s.per_capita))
    );
  }, [filteredSnapshots, metric]);

  const primaryCountry = useMemo(
    () => gdpSeries.find((c) => c.iso === activeIso) || null,
    [gdpSeries, activeIso]
  );
  const compareCountry = useMemo(
    () => (effectiveCompareIso ? gdpSeries.find((c) => c.iso === effectiveCompareIso) || null : null),
    [gdpSeries, effectiveCompareIso]
  );

  const primarySnap = useMemo(
    () => allSnapshots.find((s) => s.iso === activeIso) || null,
    [allSnapshots, activeIso]
  );

  // Build responsive SVG comparison line chart data
  const chartData = useMemo(() => {
    if (!primaryCountry) return null;
    const minY = chartSince1820 ? 1820 : 1960;
    const maxY = 2025;
    const w = 340;
    const h = 104;
    const padL = 6;
    const padR = 6;
    const padT = 10;
    const padB = 18;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const pPts = primaryCountry.points.filter((p) => p[0] >= minY);
    const cPts = compareCountry ? compareCountry.points.filter((p) => p[0] >= minY) : [];
    const getVal = (p: [number, number, number, number]) =>
      metric === "gdp_b" ? p[1] : p[2];

    const maxVal = Math.max(
      1,
      ...pPts.map(getVal),
      ...(cPts.length > 0 ? cPts.map(getVal) : [0])
    );

    const toX = (yr: number) =>
      padL + ((Math.max(minY, Math.min(maxY, yr)) - minY) / (maxY - minY)) * plotW;
    const toY = (v: number) => padT + plotH - (v / maxVal) * plotH;

    const pCoords = pPts.map((pt) => ({
      year: pt[0],
      val: getVal(pt),
      x: toX(pt[0]),
      y: toY(getVal(pt)),
    }));
    const cCoords = cPts.map((pt) => ({
      year: pt[0],
      val: getVal(pt),
      x: toX(pt[0]),
      y: toY(getVal(pt)),
    }));

    const pLine = pCoords.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
    const pArea =
      pCoords.length > 0
        ? `${pCoords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ${pLine} ${pCoords[
            pCoords.length - 1
          ].x.toFixed(1)},${(padT + plotH).toFixed(1)}`
        : "";
    const cLine = cCoords.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");

    const curInterp = interpolateCountryAtYear(primaryCountry, currentYear);
    const curVal = curInterp
      ? metric === "gdp_b"
        ? curInterp.gdp_b
        : curInterp.per_capita
      : null;
    const curX = currentYear >= minY ? toX(currentYear) : null;
    const curY = curVal !== null ? toY(curVal) : null;

    return {
      w,
      h,
      minY,
      maxY,
      maxVal,
      padT,
      plotH,
      pCoords,
      pLine,
      pArea,
      cLine,
      curX,
      curY,
    };
  }, [primaryCountry, compareCountry, chartSince1820, metric, currentYear]);

  if (!open) return null;

  const regionPills: { id: GdpRegionFilter; uz: string; en: string }[] = [
    { id: "all", uz: "Barchasi", en: "All" },
    { id: "central_asia", uz: "Markaziy Osiyo", en: "C. Asia" },
    { id: "asia", uz: "Osiyo/Okeaniya", en: "Asia" },
    { id: "europe", uz: "Yevropa", en: "Europe" },
    { id: "americas", uz: "Amerika", en: "Americas" },
    { id: "mena_africa", uz: "Yaqin Sharq/Afrika", en: "MENA/Africa" },
  ];

  const handleTogglePlay = () => {
    if (!animating) {
      if (currentYear < 1960 || currentYear >= 2025) {
        onJumpYear(1960);
      }
      setAnimating(true);
    } else {
      setAnimating(false);
    }
  };

  const innerContent = (
    <>
      {/* Drawer Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/90 dark:bg-slate-900/90">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              {isUz ? "YaIM Dinamikasi (1820–2025)" : "GDP Evolution (1820–2025)"}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {currentYear < 1820
                ? isUz
                  ? "Xarita uchun 1820+ yilni tanlang"
                  : "Pick 1820+ for country GDP"
                : isUz
                ? `${currentYear}-yil • ${allSnapshots.length} ta davlat`
                : `${currentYear} • ${allSnapshots.length} countries`}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
          aria-label={isUz ? "Yopish" : "Close"}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Controls: Metric + Playback + Milestone Years */}
      <div className="px-3.5 py-2 border-b border-slate-200/80 dark:border-slate-800 space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="flex-1 flex gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => onMetricChange("gdp_b")}
              className={`flex-1 py-1 rounded-md text-[10px] font-bold transition ${
                metric === "gdp_b"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {isUz ? "Umumiy YaIM ($)" : "Total GDP ($)"}
            </button>
            <button
              type="button"
              onClick={() => onMetricChange("per_capita")}
              className={`flex-1 py-1 rounded-md text-[10px] font-bold transition ${
                metric === "per_capita"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {isUz ? "Jon boshiga ($)" : "Per Capita ($)"}
            </button>
          </div>

          <button
            type="button"
            onClick={handleTogglePlay}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold border transition shrink-0 ${
              animating
                ? "bg-amber-500 text-white border-amber-400"
                : "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-white"
            }`}
            title={isUz ? "1960–2025 o'sish animatsiyasi" : "Animate 1960–2025"}
          >
            {animating ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{animating ? (isUz ? "Pauza" : "Pause") : "1960→2025"}</span>
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          {MILESTONE_YEARS.map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => {
                setAnimating(false);
                onJumpYear(yr);
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition shrink-0 ${
                currentYear === yr
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
              }`}
            >
              {yr}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Country SVG Evolution Chart */}
      {primaryCountry && chartData && (
        <div className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-emerald-500 inline-block shrink-0" />
                <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {isUz ? primaryCountry.name_uz : primaryCountry.name_en}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                value={effectiveCompareIso}
                onChange={(e) => setCompareIso(e.target.value)}
                aria-label={isUz ? "Taqqoslash davlati" : "Compare country"}
                className="text-[10px] font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-sky-700 dark:text-sky-300 max-w-[110px]"
              >
                <option value="">{isUz ? "+ Taqqoslash" : "+ Compare"}</option>
                {gdpSeries
                  .filter((c) => c.iso !== activeIso)
                  .map((c) => (
                    <option key={c.iso} value={c.iso}>
                      vs {isUz ? c.name_uz : c.name_en}
                    </option>
                  ))}
              </select>

              <button
                type="button"
                onClick={() => setChartSince1820((v) => !v)}
                className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[9px] font-bold text-slate-600 dark:text-slate-300"
              >
                {chartSince1820 ? "1820–25" : "1960–25"}
              </button>
            </div>
          </div>

          <div className="relative rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-1.5">
            <svg viewBox={`0 0 ${chartData.w} ${chartData.h}`} className="w-full h-24 overflow-visible">
              <defs>
                <linearGradient id="gdpAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              <line
                x1={6}
                y1={chartData.padT + chartData.plotH}
                x2={chartData.w - 6}
                y2={chartData.padT + chartData.plotH}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeWidth={1}
              />
              <line
                x1={6}
                y1={chartData.padT + chartData.plotH * 0.5}
                x2={chartData.w - 6}
                y2={chartData.padT + chartData.plotH * 0.5}
                stroke="currentColor"
                strokeDasharray="3 3"
                className="text-slate-200/80 dark:text-slate-800/80"
                strokeWidth={0.8}
              />

              {chartData.pArea && <polygon points={chartData.pArea} fill="url(#gdpAreaGrad)" />}
              {chartData.cLine && (
                <polyline
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth="1.7"
                  strokeDasharray="4 2.5"
                  points={chartData.cLine}
                />
              )}
              {chartData.pLine && (
                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={chartData.pLine}
                />
              )}

              {chartData.curX !== null && (
                <line
                  x1={chartData.curX}
                  y1={chartData.padT - 2}
                  x2={chartData.curX}
                  y2={chartData.padT + chartData.plotH}
                  stroke="#f59e0b"
                  strokeWidth="1.4"
                  strokeDasharray="3 2"
                />
              )}
              {chartData.curX !== null && chartData.curY !== null && (
                <circle
                  cx={chartData.curX}
                  cy={chartData.curY}
                  r="4"
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              )}

              {chartData.pCoords.map((pt) => (
                <circle
                  key={pt.year}
                  cx={pt.x}
                  cy={pt.y}
                  r="3.2"
                  fill="#10b981"
                  className="cursor-pointer opacity-70 hover:opacity-100"
                  onClick={() => {
                    setAnimating(false);
                    onJumpYear(pt.year);
                  }}
                >
                  <title>{`${pt.year}: ${
                    metric === "gdp_b" ? formatGdpUsd(pt.val) : formatPerCapita(pt.val)
                  }`}</title>
                </circle>
              ))}

              <text x="6" y="9" fontSize="8" fill="#64748b" fontWeight="700">
                {metric === "gdp_b" ? formatGdpUsd(chartData.maxVal) : formatPerCapita(chartData.maxVal)}
              </text>
              <text x="6" y={chartData.h - 3} fontSize="8" fill="#94a3b8" fontWeight="600">
                {chartData.minY}
              </text>
              <text
                x={chartData.w - 6}
                y={chartData.h - 3}
                textAnchor="end"
                fontSize="8"
                fill="#94a3b8"
                fontWeight="600"
              >
                {chartData.maxY}
              </text>
            </svg>
          </div>

          {primarySnap && (
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-1.5 py-1">
                <div className="text-[9px] text-slate-400">{isUz ? "YaIM" : "GDP"}</div>
                <div className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                  {formatGdpUsd(primarySnap.gdp_b)}
                </div>
              </div>
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-1.5 py-1">
                <div className="text-[9px] text-slate-400">{isUz ? "Kishi boshiga" : "/ Capita"}</div>
                <div className="text-[11px] font-black text-slate-800 dark:text-slate-100">
                  {formatPerCapita(primarySnap.per_capita)}
                </div>
              </div>
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-1.5 py-1">
                <div className="text-[9px] text-slate-400">{isUz ? "O'rin" : "Rank"}</div>
                <div className="text-[11px] font-black text-amber-600 dark:text-amber-300">
                  #{primarySnap.rank}
                </div>
              </div>
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-1.5 py-1">
                <div className="text-[9px] text-slate-400">{isUz ? "10y o'sish" : "10y chg"}</div>
                <div
                  className={`text-[11px] font-black ${
                    primarySnap.growth_10y_pct === null
                      ? "text-slate-400"
                      : primarySnap.growth_10y_pct >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-red-500"
                  }`}
                >
                  {primarySnap.growth_10y_pct === null
                    ? "—"
                    : `${primarySnap.growth_10y_pct >= 0 ? "+" : ""}${primarySnap.growth_10y_pct.toFixed(0)}%`}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search + Region Filter */}
      <div className="px-3.5 py-2 border-b border-slate-200/80 dark:border-slate-800 space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isUz ? "Davlat qidirish (O'zbekiston, AQSH...)" : "Search country..."}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          {regionPills.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setRegionFilter(pill.id)}
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap transition ${
                regionFilter === pill.id
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              {isUz ? pill.uz : pill.en}
            </button>
          ))}
        </div>
      </div>

      {/* Country Ranking Bars */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1.5">
        {currentYear < 1820 ? (
          <div className="text-center py-8 px-4 space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {isUz
                ? "Davlatlar YaIM dinamikasi 1820–2025-yillar oralig'ida mavjud."
                : "Country GDP dynamics cover 1820–2025 CE."}
            </div>
            <button
              type="button"
              onClick={() => onJumpYear(2025)}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow"
            >
              {isUz ? "2025-yilga o'tish →" : "Jump to 2025 →"}
            </button>
          </div>
        ) : filteredSnapshots.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-500">
            {isUz ? "Mos davlat topilmadi." : "No matching country found."}
          </div>
        ) : (
          filteredSnapshots.map((item) => {
            const val = metric === "gdp_b" ? item.gdp_b : item.per_capita;
            const pct = Math.max(3, Math.round((val / maxBarValue) * 100));
            const isSel = item.iso === activeIso;
            return (
              <button
                key={item.iso}
                type="button"
                onClick={() => {
                  onSelectIso(item.iso);
                  onFlyToCountry(item.center, 4.1);
                }}
                className={`w-full text-left p-2 rounded-xl border transition ${
                  isSel
                    ? "bg-amber-50/90 dark:bg-amber-950/35 border-amber-400 dark:border-amber-600 shadow-sm"
                    : "bg-slate-50/80 dark:bg-slate-900/70 border-slate-200/80 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[10px] font-black text-slate-400 w-5 shrink-0">
                      #{item.rank}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white truncate">
                      {isUz ? item.name_uz : item.name_en}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.growth_10y_pct !== null && (
                      <span
                        className={`text-[9px] font-bold px-1 py-0.5 rounded ${
                          item.growth_10y_pct >= 0
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-red-500/15 text-red-600 dark:text-red-300"
                        }`}
                      >
                        {item.growth_10y_pct >= 0 ? "+" : ""}
                        {item.growth_10y_pct.toFixed(0)}%
                      </span>
                    )}
                    <span className="font-black text-emerald-700 dark:text-emerald-300">
                      {metric === "gdp_b"
                        ? formatGdpUsd(item.gdp_b)
                        : formatPerCapita(item.per_capita)}
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isSel ? "bg-amber-500" : "bg-emerald-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <>
      <aside
        aria-label={isUz ? "YaIM Dinamikasi" : "GDP Explorer"}
        className="hidden md:flex fixed left-14 top-12 bottom-3 w-[405px] z-30 flex-col bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
      >
        {innerContent}
      </aside>

      <aside
        aria-label={isUz ? "YaIM Dinamikasi" : "GDP Explorer"}
        className="md:hidden fixed inset-x-0 bottom-14 z-40 flex flex-col bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border-t border-slate-200/90 dark:border-slate-800 rounded-t-2xl shadow-2xl overflow-hidden max-h-[82dvh]"
      >
        {innerContent}
      </aside>
    </>
  );
}
