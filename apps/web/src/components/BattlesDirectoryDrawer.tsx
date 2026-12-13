"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, MapPin, Search, Swords, X } from "lucide-react";
import { useAtlasStore } from "@/store/useAtlasStore";

export interface BattleDirectoryItem {
  id: string;
  name_uz: string;
  name_en: string;
  event_type: "battle" | "campaign";
  event_year: number;
  focus_jdn: number;
  lng: number;
  lat: number;
  belligerents: string;
  belligerentsList: string[];
  outcome_uz: string;
  outcome_en: string;
}

interface BattlesDirectoryDrawerProps {
  open: boolean;
  onClose: () => void;
  militaryEvents: GeoJSON.FeatureCollection | null;
  selectedBattleId: string | null;
  onSelectBattle: (item: BattleDirectoryItem) => void;
}

type EraBucketId = "all" | "bronze" | "ancient" | "medieval" | "early_modern" | "modern";

function formatShortYear(year: number, lang: "uz" | "en"): string {
  if (year < 0) {
    return lang === "uz" ? `mil. avv. ${Math.abs(year)}` : `${Math.abs(year)} BCE`;
  }
  return lang === "uz" ? `${year}-yil` : `${year} CE`;
}

function matchesEra(year: number, era: EraBucketId): boolean {
  if (era === "all") return true;
  if (era === "bronze") return year <= -500;
  if (era === "ancient") return year > -500 && year <= 500;
  if (era === "medieval") return year > 500 && year <= 1500;
  if (era === "early_modern") return year > 1500 && year <= 1800;
  return year > 1800;
}

export function BattlesDirectoryDrawer({
  open,
  onClose,
  militaryEvents,
  selectedBattleId,
  onSelectBattle,
}: BattlesDirectoryDrawerProps) {
  const { lang } = useAtlasStore();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "battle" | "campaign">("all");
  const [eraFilter, setEraFilter] = useState<EraBucketId>("all");
  const [sortAsc, setSortAsc] = useState(true);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const items = useMemo<BattleDirectoryItem[]>(() => {
    const feats = militaryEvents?.features || [];
    const out: BattleDirectoryItem[] = [];

    for (const f of feats) {
      const p = (f.properties || {}) as Record<string, unknown>;
      const geom = f.geometry;
      if (!geom) continue;

      let lng = 0;
      let lat = 0;
      if (geom.type === "Point" && Array.isArray(geom.coordinates)) {
        lng = Number(geom.coordinates[0] || 0);
        lat = Number(geom.coordinates[1] || 0);
      } else if (geom.type === "LineString" && Array.isArray(geom.coordinates) && geom.coordinates.length > 0) {
        const midIdx = Math.floor(geom.coordinates.length / 2);
        const pt = geom.coordinates[midIdx];
        lng = Number(pt?.[0] || 0);
        lat = Number(pt?.[1] || 0);
      } else {
        continue;
      }

      const rawBell = String(p.belligerents || "[]");
      let bellList: string[] = [];
      try {
        const parsed = JSON.parse(rawBell);
        if (Array.isArray(parsed)) bellList = parsed.map((x) => String(x));
      } catch {
        // ignore
      }

      const evType = p.event_type === "campaign" ? "campaign" : "battle";
      const startJdn = Number(p.start_jdn || 0);
      const endJdn = Number(p.end_jdn || 0);
      const focusJdn = Number(p.focus_jdn || Math.round((startJdn + endJdn) / 2));
      const eventYear = Number(p.event_year ?? 0);

      out.push({
        id: String(p.id || f.id || ""),
        name_uz: String(p.name_uz || p.name_en || ""),
        name_en: String(p.name_en || p.name_uz || ""),
        event_type: evType,
        event_year: eventYear,
        focus_jdn: focusJdn,
        lng,
        lat,
        belligerents: rawBell,
        belligerentsList: bellList,
        outcome_uz: String(p.outcome_uz || ""),
        outcome_en: String(p.outcome_en || ""),
      });
    }
    return out;
  }, [militaryEvents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (typeFilter !== "all" && item.event_type !== typeFilter) return false;
      if (!matchesEra(item.event_year, eraFilter)) return false;
      if (!q) return true;
      const hay = `${item.name_uz} ${item.name_en} ${item.belligerentsList.join(" ")} ${
        item.outcome_uz
      } ${item.outcome_en} ${item.event_year}`.toLowerCase();
      return hay.includes(q);
    });
    return [...list].sort((a, b) =>
      sortAsc
        ? a.event_year - b.event_year || a.name_uz.localeCompare(b.name_uz)
        : b.event_year - a.event_year || a.name_uz.localeCompare(b.name_uz)
    );
  }, [items, query, typeFilter, eraFilter, sortAsc]);

  if (!open) return null;

  const isUz = lang === "uz";

  return (
    <aside className="absolute inset-x-2 bottom-2 top-auto h-[72dvh] md:h-auto md:top-3 md:left-3 md:bottom-3 md:right-auto md:w-[370px] z-30 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-300/90 dark:border-slate-700/80 shadow-2xl flex flex-col overflow-hidden">
      <div className="md:hidden flex justify-center pt-1.5 bg-slate-50/90 dark:bg-slate-950/70 shrink-0">
        <span className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Swords className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100 truncate">
            {isUz ? `Janglar va yurishlar (${items.length})` : `Battles & Campaigns (${items.length})`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSortAsc((s) => !s)}
            title={sortAsc ? "Eng yangilaridan boshlash" : "Eng qadimgilaridan boshlash"}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 transition"
          >
            <ArrowUpDown className="w-3 h-3" />
            <span>{sortAsc ? "−3000→" : "2026→"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="p-3 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isUz
                ? "Jang, Amir Temur, Anqara, 1402 qidirish..."
                : "Search battle, commander, year..."
            }
            className="w-full rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 focus:border-red-500 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1">
          {(
            [
              { id: "all", label: isUz ? "Barchasi" : "All" },
              { id: "battle", label: isUz ? "⚔️ Janglar" : "⚔️ Battles" },
              { id: "campaign", label: isUz ? "🚩 Yurishlar" : "🚩 Campaigns" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold border transition ${
                typeFilter === tab.id
                  ? "bg-red-600 border-red-600 text-white"
                  : "bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1">
          {(
            [
              { id: "all", label: isUz ? "Barcha davr" : "All Eras" },
              { id: "bronze", label: isUz ? "Qadimgi" : "Bronze/Iron" },
              { id: "ancient", label: isUz ? "Antik" : "Classical" },
              { id: "medieval", label: isUz ? "O'rta asr" : "Medieval" },
              { id: "early_modern", label: isUz ? "Yangi davr" : "Early Mod." },
              { id: "modern", label: isUz ? "XIX–XX asr" : "Modern" },
            ] as { id: EraBucketId; label: string }[]
          ).map((era) => (
            <button
              key={era.id}
              type="button"
              onClick={() => setEraFilter(era.id)}
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition ${
                eraFilter === era.id
                  ? "bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200"
                  : "bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400"
              }`}
            >
              {era.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Results List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {isUz ? "Hech qanday jang topilmadi." : "No matching battles found."}
          </div>
        ) : (
          filtered.map((item) => {
            const active = selectedBattleId === item.id;
            const title = isUz ? item.name_uz : item.name_en;
            const outcome = isUz ? item.outcome_uz : item.outcome_en;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectBattle(item)}
                className={`w-full text-left p-2.5 rounded-xl border transition space-y-1 ${
                  active
                    ? "bg-red-50 dark:bg-red-950/40 border-red-500 shadow-sm"
                    : "bg-slate-50/80 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800/80 border-slate-200/80 dark:border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      item.event_type === "campaign"
                        ? "bg-orange-500/15 text-orange-700 dark:text-orange-300"
                        : "bg-red-500/15 text-red-700 dark:text-red-300"
                    }`}
                  >
                    {item.event_type === "campaign" ? "🚩" : "⚔️"}
                    <span>{formatShortYear(item.event_year, lang)}</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                    <MapPin className="w-3 h-3" />
                    <span>{isUz ? "Ko'rsatish" : "Locate"}</span>
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                  {title}
                </div>

                {item.belligerentsList.length > 0 && (
                  <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300 truncate">
                    {item.belligerentsList.join(" vs ")}
                  </div>
                )}

                {outcome && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 leading-snug">
                    {outcome}
                  </p>
                )}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
