"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Compass,
  Globe2,
  Handshake,
  Info,
  Landmark,
  Layers,
  Lock,
  Swords,
  TrendingUp,
  X,
} from "lucide-react";
import type { AtlasBundle } from "@/lib/api";
import type { GdpMetric } from "@/lib/gdpUtils";
import { t } from "@/lib/i18n";
import { jdnToDate, type Language } from "@/lib/jdn";
import type { CultureFilter, LayerId } from "@/store/useAtlasStore";

interface AnalyticalLayersPanelProps {
  open: boolean;
  onToggleOpen: () => void;
  lang: Language;
  isGuest: boolean;
  jdn: number;
  bundle: AtlasBundle | null;
  activeLayers: LayerId[];
  cultureFilter: CultureFilter;
  onToggleLayer: (id: LayerId) => void;
  onSetActiveLayers: (layers: LayerId[]) => void;
  onSetCultureFilter: (filter: CultureFilter) => void;
  onOpenBattles: () => void;
  onOpenAlliances: () => void;
  onOpenGdp: () => void;
  gdpMetric: GdpMetric;
  onSetGdpMetric: (metric: GdpMetric) => void;
  totalGdpCountries: number;
  onLockedClick: () => void;
}

interface LayerDef {
  id: LayerId;
  labelKey:
    | "layerPolities"
    | "layerMilitary"
    | "layerTrade"
    | "layerDemographics"
    | "layerCulture"
    | "layerAlliances";
  dot: string;
  switchBg: string;
  activeCardCls: string;
  iconBgCls: string;
  badgeCls: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const LAYER_DEFS: LayerDef[] = [
  {
    id: "polities",
    labelKey: "layerPolities",
    dot: "#2563eb",
    switchBg: "bg-blue-600",
    activeCardCls:
      "bg-blue-50/90 dark:bg-blue-950/35 border-blue-200 dark:border-blue-800/70",
    iconBgCls:
      "bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400",
    badgeCls:
      "bg-blue-100/80 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300",
    Icon: Landmark,
  },
  {
    id: "military",
    labelKey: "layerMilitary",
    dot: "#dc2626",
    switchBg: "bg-red-600",
    activeCardCls:
      "bg-red-50/90 dark:bg-red-950/35 border-red-200 dark:border-red-800/70",
    iconBgCls:
      "bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400",
    badgeCls:
      "bg-red-100/80 dark:bg-red-900/50 text-red-700 dark:text-red-300",
    Icon: Swords,
  },
  {
    id: "trade",
    labelKey: "layerTrade",
    dot: "#d97706",
    switchBg: "bg-amber-600",
    activeCardCls:
      "bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70",
    iconBgCls:
      "bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400",
    badgeCls:
      "bg-amber-100/80 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300",
    Icon: Compass,
  },
  {
    id: "demographics",
    labelKey: "layerDemographics",
    dot: "#059669",
    switchBg: "bg-emerald-600",
    activeCardCls:
      "bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70",
    iconBgCls:
      "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400",
    badgeCls:
      "bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300",
    Icon: Building2,
  },
  {
    id: "culture",
    labelKey: "layerCulture",
    dot: "#9333ea",
    switchBg: "bg-purple-600",
    activeCardCls:
      "bg-purple-50/90 dark:bg-purple-950/35 border-purple-200 dark:border-purple-800/70",
    iconBgCls:
      "bg-purple-100 dark:bg-purple-900/50 text-purple-600 dark:text-purple-400",
    badgeCls:
      "bg-purple-100/80 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300",
    Icon: Globe2,
  },
  {
    id: "alliances",
    labelKey: "layerAlliances",
    dot: "#0284c7",
    switchBg: "bg-sky-600",
    activeCardCls:
      "bg-sky-50/90 dark:bg-sky-950/35 border-sky-200 dark:border-sky-800/70",
    iconBgCls:
      "bg-sky-100 dark:bg-sky-900/50 text-sky-600 dark:text-sky-400",
    badgeCls:
      "bg-sky-100/80 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300",
    Icon: Handshake,
  },
];

interface PresetDef {
  id: string;
  labelUz: string;
  labelEn: string;
  layers: LayerId[];
  guestAllowed?: boolean;
}

const PRESETS: PresetDef[] = [
  {
    id: "political",
    labelUz: "Siyosiy",
    labelEn: "Political",
    layers: ["polities"],
    guestAllowed: true,
  },
  {
    id: "military",
    labelUz: "Harbiy",
    labelEn: "Military",
    layers: ["polities", "military"],
  },
  {
    id: "economy",
    labelUz: "Iqtisod",
    labelEn: "Economy",
    layers: ["trade", "demographics"],
  },
  {
    id: "culture",
    labelUz: "Madaniy",
    labelEn: "Culture",
    layers: ["culture"],
  },
];

function isSameLayerSet(a: LayerId[], b: LayerId[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((x) => b.includes(x));
}

export function AnalyticalLayersPanel({
  open,
  onToggleOpen,
  lang,
  isGuest,
  jdn,
  bundle,
  activeLayers,
  cultureFilter,
  onToggleLayer,
  onSetActiveLayers,
  onSetCultureFilter,
  onOpenBattles,
  onOpenAlliances,
  onOpenGdp,
  gdpMetric,
  onSetGdpMetric,
  totalGdpCountries,
  onLockedClick,
}: AnalyticalLayersPanelProps) {
  const [legendOpen, setLegendOpen] = useState(true);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onToggleOpen();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onToggleOpen]);

  const counts = useMemo(() => {
    const polities = (bundle?.polities_meta || []).filter(
      (p) => p.founded_jdn <= jdn && p.dissolved_jdn >= jdn
    ).length;

    const milFeatures = bundle?.military_events?.features || [];
    const military = milFeatures.filter((f) => {
      const p = f.properties || {};
      return Number(p.start_jdn) <= jdn && Number(p.end_jdn) >= jdn;
    }).length;

    const trade = (bundle?.trade_routes?.features || []).filter((f) => {
      const p = f.properties || {};
      return Number(p.start_jdn) <= jdn && Number(p.end_jdn) >= jdn;
    }).length;

    const demographics = (bundle?.demographics_points?.features || []).filter(
      (f) => {
        const p = f.properties || {};
        return Number(p.start_jdn) <= jdn && Number(p.end_jdn) >= jdn;
      }
    ).length;

    const cultActive = (bundle?.cultural_layers?.features || []).filter((f) => {
      const p = f.properties || {};
      return Number(p.start_jdn) <= jdn && Number(p.end_jdn) >= jdn;
    });
    const religionCount = cultActive.filter(
      (f) => f.properties?.category === "religion"
    ).length;
    const languageCount = cultActive.filter(
      (f) => f.properties?.category === "language"
    ).length;
    const culture =
      cultureFilter === "religion"
        ? religionCount
        : cultureFilter === "language"
        ? languageCount
        : cultActive.length;

    const currentYear = jdnToDate(jdn).year;
    const allAlliances = bundle?.alliances || [];
    const alliances = allAlliances.filter(
      (a) =>
        a.founded_year <= currentYear &&
        currentYear <= (a.dissolved_year ?? 2026)
    ).length;

    return {
      polities,
      military,
      totalBattles: milFeatures.length,
      trade,
      demographics,
      culture,
      religionCount,
      languageCount,
      alliances,
      totalAlliances: allAlliances.length,
    };
  }, [bundle, jdn, cultureFilter]);

  const effectiveActive = useMemo(
    () =>
      isGuest ? activeLayers.filter((id) => id === "polities") : activeLayers,
    [isGuest, activeLayers]
  );

  if (!open) return null;

  return (
    <div className="w-full md:w-72 bg-white/95 dark:bg-slate-950/92 backdrop-blur-xl border border-slate-300/90 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
      <div className="md:hidden flex justify-center pt-1.5 bg-slate-50/80 dark:bg-slate-900/60">
        <span className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>
      {/* Header bar */}
      <div className="flex items-center justify-between gap-2.5 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 bg-slate-50/80 dark:bg-slate-900/60">
        <span className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>{t(lang, "layersTitle")}</span>
          <span className="px-1.5 py-0.5 rounded-full bg-blue-600/15 text-[10px] font-bold text-blue-700 dark:text-blue-300">
            {effectiveActive.length}
          </span>
        </span>
        <button
          type="button"
          onClick={onToggleOpen}
          title="Close (Esc)"
          className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-2.5 pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5 max-h-[60dvh] md:max-h-[calc(100vh-140px)] overflow-y-auto">
          {/* 1-Click Presets */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800">
            {PRESETS.map((preset) => {
              const locked = isGuest && !preset.guestAllowed;
              const isActive =
                !locked && isSameLayerSet(effectiveActive, preset.layers);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (locked) {
                      onLockedClick();
                      return;
                    }
                    onSetActiveLayers(preset.layers);
                  }}
                  className={`py-1 px-1.5 rounded-lg text-[10px] font-bold transition truncate ${
                    isActive
                      ? "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700"
                      : locked
                      ? "text-slate-400 dark:text-slate-600 hover:text-amber-600"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {lang === "uz" ? preset.labelUz : preset.labelEn}
                </button>
              );
            })}
          </div>

          {/* Interactive Layer Cards */}
          <div className="space-y-1.5">
            {LAYER_DEFS.map((def) => {
              const locked = isGuest && def.id !== "polities";
              const checked = !locked && effectiveActive.includes(def.id);
              const isSolo =
                checked &&
                effectiveActive.length === 1 &&
                effectiveActive[0] === def.id;
              const Icon = def.Icon;
              const countVal = counts[def.id];

              return (
                <div
                  key={def.id}
                  className={`rounded-xl border transition-all ${
                    checked
                      ? def.activeCardCls
                      : "bg-slate-50/70 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (locked) {
                        onLockedClick();
                        return;
                      }
                      onToggleLayer(def.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (locked) onLockedClick();
                        else onToggleLayer(def.id);
                      }
                    }}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 cursor-pointer select-none ${
                      locked ? "opacity-75 hover:opacity-100" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition ${
                          checked
                            ? def.iconBgCls
                            : "bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-semibold truncate ${
                              checked
                                ? "text-slate-900 dark:text-white"
                                : "text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {t(lang, def.labelKey)}
                          </span>
                          {!locked && (
                            <span
                              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                                checked
                                  ? def.badgeCls
                                  : "bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {countVal}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!locked && !isSolo && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetActiveLayers([def.id]);
                          }}
                          title={
                            lang === "uz"
                              ? "Faqat shu qatlamni ko'rsatish"
                              : "Show only this layer"
                          }
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 px-1.5 py-0.5 rounded bg-white/90 dark:bg-slate-800 border border-slate-300/80 dark:border-slate-700 text-[9px] font-bold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition"
                        >
                          {lang === "uz" ? "Faqat" : "Only"}
                        </button>
                      )}

                      {locked ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-[9px] font-bold text-amber-700 dark:text-amber-300">
                          <Lock className="w-2.5 h-2.5" />
                          Pro
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                            checked
                              ? def.switchBg
                              : "bg-slate-300 dark:bg-slate-700"
                          }`}
                        >
                          <span
                            className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                              checked ? "translate-x-3.5" : "translate-x-0.5"
                            }`}
                          />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Nested contextual control under Military */}
                  {def.id === "military" && !locked && (
                    <div className="px-2.5 pb-2 pt-0.5">
                      <button
                        type="button"
                        onClick={onOpenBattles}
                        className="w-full flex items-center justify-between gap-1.5 py-1 px-2.5 rounded-lg bg-white/85 dark:bg-slate-900/80 hover:bg-red-600 hover:text-white dark:hover:bg-red-600 border border-red-200 dark:border-red-900/60 text-[11px] font-bold text-red-700 dark:text-red-300 transition"
                      >
                        <span className="flex items-center gap-1.5">
                          <Swords className="w-3 h-3" />
                          {lang === "uz"
                            ? `Barcha janglar (${counts.totalBattles})`
                            : `All Battles (${counts.totalBattles})`}
                        </span>
                        <span>→</span>
                      </button>
                    </div>
                  )}

                  {/* Nested contextual control under Demographics / GDP */}
                  {def.id === "demographics" && !locked && (
                    <div className="px-2.5 pb-2 pt-0.5 space-y-1.5">
                      {checked && (
                        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/85 dark:bg-slate-900/90 border border-emerald-200/80 dark:border-emerald-900/60">
                          <button
                            type="button"
                            onClick={() => onSetGdpMetric("gdp_b")}
                            className={`flex-1 py-1 px-1 rounded-md text-[10px] font-semibold transition ${
                              gdpMetric === "gdp_b"
                                ? "bg-emerald-600 text-white shadow-sm"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            }`}
                          >
                            {lang === "uz" ? "Umumiy YaIM" : "Total GDP"}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSetGdpMetric("per_capita")}
                            className={`flex-1 py-1 px-1 rounded-md text-[10px] font-semibold transition ${
                              gdpMetric === "per_capita"
                                ? "bg-emerald-600 text-white shadow-sm"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            }`}
                          >
                            {lang === "uz" ? "Jon boshiga" : "Per Capita"}
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={onOpenGdp}
                        className="w-full flex items-center justify-between gap-1.5 py-1 px-2.5 rounded-lg bg-white/85 dark:bg-slate-900/80 hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-600 border border-emerald-200 dark:border-emerald-900/60 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 transition"
                      >
                        <span className="flex items-center gap-1.5">
                          <TrendingUp className="w-3 h-3" />
                          {lang === "uz"
                            ? `YaIM dinamikasi (${totalGdpCountries} davlat)`
                            : `GDP Dynamics (${totalGdpCountries})`}
                        </span>
                        <span>→</span>
                      </button>
                    </div>
                  )}

                  {/* Nested contextual control under Culture */}
                  {def.id === "culture" && !locked && checked && (
                    <div className="px-2.5 pb-2 pt-0.5">
                      <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/85 dark:bg-slate-900/90 border border-purple-200/80 dark:border-purple-900/60">
                        {(
                          [
                            [
                              "all",
                              lang === "uz" ? "Barchasi" : "All",
                              counts.religionCount + counts.languageCount,
                            ],
                            [
                              "religion",
                              lang === "uz" ? "Dinlar" : "Religions",
                              counts.religionCount,
                            ],
                            [
                              "language",
                              lang === "uz" ? "Tillar" : "Languages",
                              counts.languageCount,
                            ],
                          ] as [CultureFilter, string, number][]
                        ).map(([val, label, subCount]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onSetCultureFilter(val)}
                            className={`flex-1 py-1 px-1 rounded-md text-[10px] font-semibold transition ${
                              cultureFilter === val
                                ? "bg-purple-600 text-white shadow-sm"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            }`}
                          >
                            {label} ({subCount})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nested contextual control under Alliances */}
                  {def.id === "alliances" && !locked && (
                    <div className="px-2.5 pb-2 pt-0.5">
                      <button
                        type="button"
                        onClick={onOpenAlliances}
                        className="w-full flex items-center justify-between gap-1.5 py-1 px-2.5 rounded-lg bg-white/85 dark:bg-slate-900/80 hover:bg-sky-600 hover:text-white dark:hover:bg-sky-600 border border-sky-200 dark:border-sky-900/60 text-[11px] font-bold text-sky-700 dark:text-sky-300 transition"
                      >
                        <span className="flex items-center gap-1.5">
                          <Handshake className="w-3 h-3" />
                          {lang === "uz"
                            ? `Barcha ittifoqlar (${counts.totalAlliances})`
                            : `All Alliances (${counts.totalAlliances})`}
                        </span>
                        <span>→</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Smart Collapsible Contextual Legend */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800/90 text-[11px] text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setLegendOpen((v) => !v)}
              className="w-full flex items-center justify-between font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              <span className="flex items-center gap-1.5">
                <Info className="w-3 h-3 text-slate-400" />
                {lang === "uz" ? "Shartli belgilar" : "Legend"}
              </span>
              {legendOpen ? (
                <ChevronUp className="w-3 h-3 text-slate-400" />
              ) : (
                <ChevronDown className="w-3 h-3 text-slate-400" />
              )}
            </button>

            {legendOpen && (
              <div className="mt-1.5 space-y-1.5">
                {effectiveActive.length === 0 ? (
                  <p className="text-[10px] italic text-slate-500 dark:text-slate-500">
                    {lang === "uz"
                      ? "Biror qatlamni yoqing yoki yuqoridan rejim tanlang"
                      : "Enable a layer or pick a preset above"}
                  </p>
                ) : (
                  <>
                    {effectiveActive.includes("polities") && (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-0.5 bg-blue-600 dark:bg-blue-400 inline-block shrink-0" />
                          <span>{t(lang, "borderFixed")}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-1.5 bg-amber-500/60 blur-[1px] inline-block rounded shrink-0" />
                          <span>{t(lang, "borderNomadic")}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-5 border-t-2 border-dashed border-sky-600 dark:border-sky-300 inline-block shrink-0" />
                          <span>{t(lang, "borderVassal")}</span>
                        </div>
                      </>
                    )}
                    {effectiveActive.includes("military") && (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="w-5 flex justify-center shrink-0">
                            <span className="w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-red-100 dark:ring-red-950 inline-block" />
                          </span>
                          <span>
                            {lang === "uz" ? "Tarixiy jang nuqtasi" : "Battle location"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-5 border-t-2 border-dashed border-orange-500 inline-block shrink-0" />
                          <span>
                            {lang === "uz"
                              ? "Harbiy yurish yo'nalishi"
                              : "Campaign route"}
                          </span>
                        </div>
                      </>
                    )}
                    {effectiveActive.includes("trade") && (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="w-5 border-t-2 border-dashed border-amber-600 dark:border-amber-400 inline-block shrink-0" />
                          <span>
                            {lang === "uz"
                              ? "Quruqlik savdo yo'li"
                              : "Overland trade route"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-5 border-t-2 border-dashed border-sky-600 dark:border-sky-400 inline-block shrink-0" />
                          <span>
                            {lang === "uz"
                              ? "Dengiz savdo yo'li"
                              : "Maritime trade route"}
                          </span>
                        </div>
                      </>
                    )}
                    {effectiveActive.includes("demographics") && (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-2 rounded-sm bg-gradient-to-r from-emerald-200 via-emerald-500 to-emerald-900 border border-emerald-700/40 inline-block shrink-0" />
                          <span>
                            {lang === "uz"
                              ? "Davlat YaIM (kam → yuqori)"
                              : "Country GDP (low → high)"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-5 flex justify-center shrink-0">
                            <span className="w-3 h-3 rounded-full bg-emerald-500/45 border border-emerald-600 inline-block" />
                          </span>
                          <span>
                            {lang === "uz"
                              ? "Shahar aholisi va YaIM"
                              : "City population & GDP"}
                          </span>
                        </div>
                      </>
                    )}
                    {effectiveActive.includes("culture") && (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-0.5 bg-purple-600 dark:bg-purple-400 inline-block shrink-0" />
                          <span>
                            {lang === "uz" ? "Diniy areal chegarasi" : "Religion zone"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-5 border-t-2 border-dashed border-purple-600 dark:border-purple-400 inline-block shrink-0" />
                          <span>
                            {lang === "uz" ? "Til oilasi chegarasi" : "Language zone"}
                          </span>
                        </div>
                      </>
                    )}
                    {effectiveActive.includes("alliances") && (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-2 rounded-sm bg-sky-600/50 border border-sky-600 inline-block shrink-0" />
                          <span>
                            {lang === "uz" ? "Ittifoq a'zosi" : "Alliance member"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-5 border-t-2 border-dashed border-red-500 inline-block shrink-0" />
                          <span>
                            {lang === "uz" ? "Kuzatuvchi / Chiqqan" : "Observer / Exited"}
                          </span>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
    </div>
  );
}
