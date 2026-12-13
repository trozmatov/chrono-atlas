"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Handshake, Layers, MapPin, Search, X } from "lucide-react";
import type { AllianceDef } from "@/lib/api";
import { jdnToDate, type Language } from "@/lib/jdn";

interface AlliancesDrawerProps {
  open: boolean;
  onClose: () => void;
  alliances: AllianceDef[];
  selectedAllianceId: string | null;
  lang: Language;
  jdn: number;
  onSelectAlliance: (alliance: AllianceDef) => void;
  onShowAllActive: () => void;
}

type CategoryFilter = "all" | "military" | "political_economic" | "regional" | "historical";

function formatSpan(founded: number, dissolved: number | null, isUz: boolean): string {
  const fmt = (y: number) =>
    y < 0 ? (isUz ? `mil. avv. ${Math.abs(y)}` : `${Math.abs(y)} BCE`) : String(y);
  return dissolved === null
    ? `${fmt(founded)}–${isUz ? "hozir" : "present"}`
    : `${fmt(founded)}–${fmt(dissolved)}`;
}

export function AlliancesDrawer({
  open,
  onClose,
  alliances,
  selectedAllianceId,
  lang,
  jdn,
  onSelectAlliance,
  onShowAllActive,
}: AlliancesDrawerProps) {
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<CategoryFilter>("all");
  const isUz = lang === "uz";
  const currentYear = jdnToDate(jdn).year;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const countsByCat = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      all: alliances.length,
      military: 0,
      political_economic: 0,
      regional: 0,
      historical: 0,
    };
    for (const a of alliances) {
      counts[a.category] = (counts[a.category] || 0) + 1;
    }
    return counts;
  }, [alliances]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return alliances.filter((a) => {
      if (catFilter !== "all" && a.category !== catFilter) return false;
      if (!q) return true;
      const hay = [
        a.name_uz,
        a.name_en,
        a.short_uz,
        a.short_en,
        a.hq_uz,
        a.hq_en,
        a.description_uz,
        a.description_en,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [alliances, catFilter, query]);

  if (!open) return null;

  const catPills: { id: CategoryFilter; uz: string; en: string }[] = [
    { id: "all", uz: "Barchasi", en: "All" },
    { id: "military", uz: "Harbiy", en: "Military" },
    { id: "political_economic", uz: "Iqtisodiy", en: "Economic" },
    { id: "regional", uz: "Mintaqaviy", en: "Regional" },
    { id: "historical", uz: "Tarixiy", en: "Historical" },
  ];

  const catLabel = (cat: AllianceDef["category"]) => {
    if (cat === "military") return isUz ? "Harbiy blok" : "Military";
    if (cat === "political_economic") return isUz ? "Siyosiy-iqtisodiy" : "Economic";
    if (cat === "regional") return isUz ? "Mintaqaviy" : "Regional";
    return isUz ? "Tarixiy" : "Historical";
  };

  return (
    <aside className="absolute inset-x-2 bottom-2 top-auto h-[72dvh] md:h-auto md:top-3 md:left-3 md:bottom-3 md:right-auto md:w-[380px] z-30 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-300/90 dark:border-slate-700/80 shadow-2xl flex flex-col overflow-hidden">
      <div className="md:hidden flex justify-center pt-1.5 bg-slate-50/90 dark:bg-slate-950/70 shrink-0">
        <span className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Handshake className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 truncate">
            {isUz
              ? `Ittifoqlar va birlashmalar (${alliances.length})`
              : `Alliances & Blocs (${alliances.length})`}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close (Esc)"
          className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search & Category Pills */}
      <div className="p-3 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isUz
                ? "YEI, NATO, Varshava, Antanta, TDT, SHHT, BRICS..."
                : "Search EU, NATO, Warsaw Pact, Entente, BRICS..."
            }
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300/80 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {catPills.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setCatFilter(pill.id)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold transition ${
                catFilter === pill.id
                  ? "bg-sky-600 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              {isUz ? pill.uz : pill.en} ({countsByCat[pill.id]})
            </button>
          ))}
        </div>

        {selectedAllianceId && (
          <button
            type="button"
            onClick={onShowAllActive}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-sky-600/10 hover:bg-sky-600/20 border border-sky-500/35 text-[11px] font-bold text-sky-700 dark:text-sky-300 transition"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {isUz
                ? `Barcha faol bloklarni ko'rsatish (${currentYear})`
                : `Show all active blocs (${currentYear})`}
            </span>
          </button>
        )}
      </div>

      {/* Scrollable Alliances List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {filtered.length === 0 ? (
          <div className="text-center py-10 text-xs text-slate-500 dark:text-slate-400">
            {isUz ? "Hech qanday ittifoq topilmadi" : "No alliances match your search"}
          </div>
        ) : (
          filtered.map((al) => {
            const isSelected = selectedAllianceId === al.id;
            const isActiveAtJdn =
              al.founded_year <= currentYear &&
              currentYear <= (al.dissolved_year ?? 2026);
            const uniqueIsos = new Set(al.members.map((m) => m.iso)).size;

            return (
              <button
                key={al.id}
                type="button"
                onClick={() => onSelectAlliance(al)}
                className={`w-full text-left rounded-xl p-3 border transition flex gap-2.5 ${
                  isSelected
                    ? "bg-sky-50 dark:bg-sky-950/35 border-sky-400 dark:border-sky-600 shadow-sm"
                    : "bg-slate-50/70 dark:bg-slate-950/50 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <span
                  className="w-1.5 rounded-full shrink-0 self-stretch"
                  style={{ backgroundColor: al.color_hex }}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {catLabel(al.category)}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        isActiveAtJdn
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {formatSpan(al.founded_year, al.dissolved_year, isUz)}
                    </span>
                  </div>

                  <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                    {isUz ? al.name_uz : al.name_en}
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                    {isUz ? al.description_uz : al.description_en}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{isUz ? al.hq_uz : al.hq_en}</span>
                    </span>
                    <span className="shrink-0 text-sky-600 dark:text-sky-400">
                      {uniqueIsos} {isUz ? "davlat" : "states"} • {al.milestones.length}{" "}
                      {isUz ? "bosqich" : "waves"} →
                    </span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
