"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Pause, Play, X } from "lucide-react";
import type { AllianceDef } from "@/lib/api";
import { dateToJdn, jdnToDate, type Language } from "@/lib/jdn";

interface AllianceMilestoneBarProps {
  alliance: AllianceDef | null;
  visible: boolean;
  jdn: number;
  lang: Language;
  onSelectYear: (jdn: number) => void;
  onClear: () => void;
}

function isActiveInYear(
  joined: number,
  left: number | null,
  dissolvedYear: number | null,
  year: number
): boolean {
  if (joined > year) return false;
  if (left === null) return true;
  if (dissolvedYear !== null && left === dissolvedYear) return year <= left;
  return year < left;
}

export function AllianceMilestoneBar({
  alliance,
  visible,
  jdn,
  lang,
  onSelectYear,
  onClear,
}: AllianceMilestoneBarProps) {
  const [animating, setAnimating] = useState(false);
  const isUz = lang === "uz";
  const currentYear = jdnToDate(jdn).year;

  useEffect(() => {
    setAnimating(false);
  }, [alliance?.id]);

  useEffect(() => {
    if (!animating || !visible || !alliance || alliance.milestones.length === 0) return;

    const timer = window.setInterval(() => {
      const yrNow = jdnToDate(jdn).year;
      const ms = alliance.milestones;
      const idx = ms.findIndex((m) => m.year >= yrNow);
      const nextIdx = idx === -1 ? 0 : ms[idx].year === yrNow ? idx + 1 : idx;
      if (nextIdx >= ms.length) {
        setAnimating(false);
        return;
      }
      onSelectYear(dateToJdn(ms[nextIdx].year, 6, 15));
    }, 1700);

    return () => window.clearInterval(timer);
  }, [animating, visible, alliance, jdn, onSelectYear]);

  const stats = useMemo(() => {
    if (!alliance) return { full: 0, observers: 0 };
    const seenFull = new Set<string>();
    const seenObs = new Set<string>();
    for (const m of alliance.members) {
      if (!isActiveInYear(m.joined, m.left, alliance.dissolved_year, currentYear)) continue;
      if (m.role === "observer") seenObs.add(m.iso);
      else seenFull.add(m.iso);
    }
    return { full: seenFull.size, observers: seenObs.size };
  }, [alliance, currentYear]);

  const activeMilestone = useMemo(() => {
    if (!alliance || alliance.milestones.length === 0) return null;
    let best = alliance.milestones[0];
    for (const m of alliance.milestones) {
      if (m.year <= currentYear) best = m;
    }
    return best;
  }, [alliance, currentYear]);

  if (!visible || !alliance) return null;

  return (
    <div className="absolute top-2.5 sm:top-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-1rem)] max-w-[660px] pointer-events-auto">
      <div className="bg-white/95 dark:bg-slate-900/92 backdrop-blur-xl border border-slate-300/90 dark:border-slate-700/80 rounded-2xl shadow-xl px-3 py-2 space-y-1.5">
        {/* Top line: Title + live count + Play/Pause + Close */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: alliance.color_hex }}
            />
            <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
              {isUz ? alliance.short_uz : alliance.short_en}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0">
              {stats.full} {isUz ? "a'zo" : "members"}
              {stats.observers > 0
                ? ` + ${stats.observers} ${isUz ? "kuzatuvchi" : "obs"}`
                : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {alliance.milestones.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  if (!animating) {
                    const lastYr = alliance.milestones[alliance.milestones.length - 1].year;
                    if (currentYear >= lastYr) {
                      onSelectYear(dateToJdn(alliance.milestones[0].year, 6, 15));
                    }
                  }
                  setAnimating((a) => !a);
                }}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                  animating
                    ? "bg-amber-600 text-white"
                    : "bg-sky-600 hover:bg-sky-500 text-white"
                }`}
              >
                {animating ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>
                  {animating
                    ? isUz
                      ? "To'xtatish"
                      : "Pause"
                    : isUz
                    ? "Animatsiya"
                    : "Animate"}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAnimating(false);
                onClear();
              }}
              title={isUz ? "Tanlovni yopish" : "Clear focus"}
              className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Active milestone caption */}
        {activeMilestone && (
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
            <strong className="text-sky-600 dark:text-sky-400">
              {activeMilestone.year < 0
                ? isUz
                  ? `Mil. avv. ${Math.abs(activeMilestone.year)}`
                  : `${Math.abs(activeMilestone.year)} BCE`
                : `${activeMilestone.year}`}
              :
            </strong>{" "}
            {isUz ? activeMilestone.label_uz : activeMilestone.label_en}
          </div>
        )}

        {/* Clickable milestone year pills */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {alliance.milestones.map((m) => {
            const isCurrent = activeMilestone?.year === m.year;
            return (
              <button
                key={m.year}
                type="button"
                onClick={() => {
                  setAnimating(false);
                  onSelectYear(dateToJdn(m.year, 6, 15));
                }}
                className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                  isCurrent
                    ? "bg-sky-600 border-sky-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-sky-400"
                }`}
              >
                {m.year < 0 ? `${m.year}` : m.year}
              </button>
            );
          })}
        </div>

        {/* Mini visual legend */}
        <div className="flex items-center gap-3 flex-wrap text-[9px] text-slate-500 dark:text-slate-400 pt-0.5">
          <span className="inline-flex items-center gap-1">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block opacity-60"
              style={{ backgroundColor: alliance.color_hex }}
            />
            {isUz ? "A'zo davlat" : "Member"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="w-2.5 h-2.5 rounded-sm inline-block ring-1 ring-slate-900 dark:ring-white"
              style={{ backgroundColor: alliance.color_hex }}
            />
            {isUz ? "Shu yili qo'shilgan" : "Joined this year"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 border-t-2 border-dashed border-red-500 inline-block" />
            {isUz ? "Kuzatuvchi / Chiqqan" : "Observer / Withdrawn"}
          </span>
        </div>
      </div>
    </div>
  );
}
