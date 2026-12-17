"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Crown,
  GitCompare,
  Landmark,
  Lock,
  Shield,
  Swords,
  Users,
  X,
} from "lucide-react";
import { apiFetch, type PolityMeta } from "@/lib/api";
import { isYearAllowedInDemo } from "@/lib/demoConfig";
import { useProAccess } from "@/hooks/useProAccess";
import { formatJdnLabel, jdnToDate } from "@/lib/jdn";
import { t } from "@/lib/i18n";
import { useAtlasStore } from "@/store/useAtlasStore";

interface PolityInspectorData {
  polity: PolityMeta;
  active_territory: {
    id: string;
    border_type: string;
    area_sq_km: number;
    confidence: string;
    date_precision: string;
    start_jdn: number;
    end_jdn: number;
  } | null;
  sovereign: { slug: string; name_uz: string; name_en: string } | null;
  vassals: { slug: string; name_uz: string; name_en: string }[];
  active_dynasty: { name_uz: string; name_en: string; origin_uz: string; origin_en: string } | null;
  active_ruler: {
    name_uz: string;
    name_en: string;
    title_uz: string;
    title_en: string;
    reign_start_jdn: number;
    reign_end_jdn: number;
  } | null;
  dynasties: {
    id: string;
    name_uz: string;
    name_en: string;
    start_jdn: number;
    end_jdn: number;
    origin_uz: string;
    origin_en: string;
  }[];
  rulers: {
    id: string;
    name_uz: string;
    name_en: string;
    title_uz: string;
    title_en: string;
    reign_start_jdn: number;
    reign_end_jdn: number;
  }[];
  active_demographics: {
    population_est: number;
    gdp_millions: number;
    urbanization_rate: number;
  } | null;
  demographics_series: {
    snapshot_jdn: number;
    population_est: number;
    gdp_millions: number;
  }[];
  area_series: {
    start_jdn: number;
    end_jdn: number;
    area_sq_km: number;
  }[];
  related_military_events: {
    id: string;
    name_uz: string;
    name_en: string;
    event_type: string;
    start_jdn: number;
    outcome_uz: string;
    outcome_en: string;
  }[];
  citations: {
    short_code: string;
    title: string;
    authors: string;
    publication_year: number;
    url_or_doi: string;
  }[];
}

interface RulerEntry {
  id: string;
  name_uz: string;
  name_en: string;
  title_uz: string;
  title_en: string;
  reign_start_jdn: number;
  reign_end_jdn: number;
  start_year?: number;
  end_year?: number;
}

interface RulersApiResponse {
  source: "curated" | "wikidata" | "wikipedia" | "none";
  rulers: RulerEntry[];
}

export interface SpatialDiffResult {
  polity_slug: string;
  jdn_a: number;
  jdn_b: number;
  area_a_sq_km: number;
  area_b_sq_km: number;
  net_delta_sq_km: number;
  gained_sq_km: number;
  lost_sq_km: number;
  retained_sq_km: number;
  population_a: number | null;
  population_b: number | null;
  diff_geojson: GeoJSON.FeatureCollection;
}

interface InspectorDrawerProps {
  politiesMeta: PolityMeta[];
  diffResult: SpatialDiffResult | null;
}

export function InspectorDrawer({ politiesMeta, diffResult }: InspectorDrawerProps) {
  const {
    token,
    user,
    lang,
    projectionMode,
    primaryJdn,
    compareMode,
    diffPolitySlug,
    selectedPolitySlug,
    setSelectedPolitySlug,
    setDiffPolitySlug,
    setCompareMode,
    setPrimaryJdn,
  } = useAtlasStore();

  const router = useRouter();
  const { freeProActive } = useProAccess();
  const isGuest = (!token || !user) && !freeProActive;

  const [details, setDetails] = useState<PolityInspectorData | null>(null);
  const [rulersList, setRulersList] = useState<RulerEntry[]>([]);
  const [rulersSource, setRulersSource] = useState<"curated" | "wikidata" | "wikipedia" | "none">("none");
  const [rulersLoading, setRulersLoading] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [issueText, setIssueText] = useState("");
  const [citationText, setCitationText] = useState("");
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    if (!selectedPolitySlug) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    apiFetch<PolityInspectorData>(
      `/atlas/polities/${selectedPolitySlug}?jdn=${primaryJdn}`,
      token
    )
      .then((res) => {
        if (!cancelled) setDetails(res);
      })
      .catch(() => {
        if (!cancelled) setDetails(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, selectedPolitySlug, primaryJdn]);

  useEffect(() => {
    if (!selectedPolitySlug) {
      setRulersList([]);
      setRulersSource("none");
      return;
    }
    let cancelled = false;
    setRulersLoading(true);
    apiFetch<RulersApiResponse>(`/atlas/polities/${selectedPolitySlug}/rulers`, token)
      .then((res) => {
        if (!cancelled) {
          setRulersList(res.rulers || []);
          setRulersSource(res.source || "none");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRulersList([]);
          setRulersSource("none");
        }
      })
      .finally(() => {
        if (!cancelled) setRulersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, selectedPolitySlug]);

  const activeRuler =
    rulersList.find((r) => r.reign_start_jdn <= primaryJdn && primaryJdn <= r.reign_end_jdn) ||
    details?.active_ruler ||
    null;

  const formatReignSpan = (r: RulerEntry) => {
    const startLbl = formatJdnLabel(r.reign_start_jdn, lang);
    const endLbl = formatJdnLabel(r.reign_end_jdn, lang);
    return startLbl === endLbl ? startLbl : `${startLbl} – ${endLbl}`;
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!token && !freeProActive) || !issueText.trim()) return;
    await apiFetch("/feedback", token, {
      method: "POST",
      body: JSON.stringify({
        target_jdn: primaryJdn,
        polity_slug: selectedPolitySlug,
        issue_description: issueText,
        suggested_citation: citationText,
      }),
    });
    setIssueText("");
    setCitationText("");
    setReportSent(true);
    setTimeout(() => {
      setReportSent(false);
      setReportOpen(false);
    }, 1500);
  };

  const isOpen = Boolean(selectedPolitySlug) || compareMode === "diff";

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedPolitySlug(null);
        if (compareMode === "diff") setCompareMode("none");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, compareMode, setSelectedPolitySlug, setCompareMode]);

  if (!isOpen) return null;

  const handleClose = () => {
    setSelectedPolitySlug(null);
    if (compareMode === "diff") setCompareMode("none");
  };

  return (
    <aside className="absolute inset-x-2 bottom-2 top-auto max-h-[72dvh] md:max-h-none md:top-3 md:right-3 md:bottom-3 md:left-auto md:w-[370px] z-30 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-300/90 dark:border-slate-700/80 shadow-2xl flex flex-col overflow-hidden transition-all">
      <div className="md:hidden flex justify-center pt-1.5 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
        <span className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>
      {/* Floating Pop-up Close Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200/90 dark:border-slate-800 shrink-0 bg-slate-50/80 dark:bg-slate-950/60">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
          {details
            ? lang === "uz"
              ? details.polity.name_uz
              : details.polity.name_en
            : compareMode === "diff"
            ? t(lang, "diffPanelTitle")
            : t(lang, "appTitle")}
        </span>
        <button
          type="button"
          onClick={handleClose}
          title="Close (Esc)"
          className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto flex flex-col">
      {/* Spatial Diff Block when in Diff Mode */}
      {compareMode === "diff" && (
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-3">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-bold uppercase tracking-wider">
            <GitCompare className="w-4 h-4" />
            <span>{t(lang, "diffPanelTitle")}</span>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              {t(lang, "selectPolityPrompt")}
            </label>
            <select
              value={diffPolitySlug}
              onChange={(e) => {
                setDiffPolitySlug(e.target.value);
                setSelectedPolitySlug(e.target.value);
              }}
              className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            >
              {politiesMeta.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {lang === "uz" ? p.name_uz : p.name_en}
                </option>
              ))}
            </select>
          </div>

          {diffResult && (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-500/40">
                  <div className="text-[10px] text-amber-700 dark:text-amber-300 font-medium">
                    {t(lang, "periodA")}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {formatJdnLabel(diffResult.jdn_a, lang)}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {diffResult.area_a_sq_km.toLocaleString()} km²
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-500/40">
                  <div className="text-[10px] text-blue-700 dark:text-blue-300 font-medium">
                    {t(lang, "periodB")}
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {formatJdnLabel(diffResult.jdn_b, lang)}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {diffResult.area_b_sq_km.toLocaleString()} km²
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700/50">
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                    {t(lang, "gainedArea")}
                  </div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    +{diffResult.gained_sq_km.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-500">km²</div>
                </div>
                <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-700/50">
                  <div className="text-[10px] text-red-700 dark:text-red-300">
                    {t(lang, "lostArea")}
                  </div>
                  <div className="font-bold text-red-700 dark:text-red-400">
                    -{diffResult.lost_sq_km.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-red-600 dark:text-red-500">km²</div>
                </div>
                <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-300 dark:border-blue-700/50">
                  <div className="text-[10px] text-blue-700 dark:text-blue-300">
                    {t(lang, "retainedArea")}
                  </div>
                  <div className="font-bold text-blue-700 dark:text-blue-400">
                    {diffResult.retained_sq_km.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-blue-600 dark:text-blue-500">km²</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Selected Polity Inspector */}
      {!details ? (
        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex-1 flex flex-col items-center justify-center gap-3">
          <Landmark className="w-8 h-8 text-slate-400 dark:text-slate-600" />
          <p>{t(lang, "inspectorEmpty")}</p>
        </div>
      ) : (
        <div className="p-4 space-y-4 flex-1">
          {/* Header */}
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2 mb-1">
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0 border border-slate-400/40"
                style={{ backgroundColor: details.polity.color_hex }}
              />
              <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                {details.polity.entity_type} •{" "}
                {formatJdnLabel(details.polity.founded_jdn, lang)} –{" "}
                {formatJdnLabel(details.polity.dissolved_jdn, lang)}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
              {lang === "uz" ? details.polity.name_uz : details.polity.name_en}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              {lang === "uz" ? details.polity.summary_uz : details.polity.summary_en}
            </p>
          </div>

          {/* Sovereign / Vassal Hierarchy */}
          {(details.sovereign || details.vassals.length > 0) && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
              {details.sovereign && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t(lang, "sovereign")}:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPolitySlug(details.sovereign!.slug)}
                    className="text-amber-700 dark:text-amber-400 hover:underline font-semibold"
                  >
                    {lang === "uz" ? details.sovereign.name_uz : details.sovereign.name_en}
                  </button>
                </div>
              )}
              {details.vassals.length > 0 && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block mb-1">
                    {t(lang, "vassals")}:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {details.vassals.map((v) => (
                      <button
                        key={v.slug}
                        type="button"
                        onClick={() => setSelectedPolitySlug(v.slug)}
                        className="px-2 py-0.5 rounded bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300 text-[11px] font-medium"
                      >
                        {lang === "uz" ? v.name_uz : v.name_en}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Key Analytical Metrics Grid */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {t(lang, "capital")}
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {(lang === "uz" ? details.polity.capital_uz : details.polity.capital_en) || "—"}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {t(lang, "trueArea")}
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {details.active_territory
                  ? `${details.active_territory.area_sq_km.toLocaleString()} km²`
                  : "—"}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {t(lang, "activeRuler")}
              </span>
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                {activeRuler
                  ? lang === "uz"
                    ? activeRuler.name_uz
                    : activeRuler.name_en
                  : "—"}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {t(lang, "estPop")}
              </span>
              <span className="font-semibold text-blue-700 dark:text-blue-300">
                {details.active_demographics
                  ? details.active_demographics.population_est.toLocaleString()
                  : "—"}
              </span>
            </div>
          </div>

          {/* Chronological Rulers Sequence (Replaces Territorial Area Trajectory) */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <Crown className="w-3.5 h-3.5" />
                <span>
                  {lang === "uz" ? "Hukmdorlar ketma-ketligi" : "Chronological Rulers"}
                </span>
              </div>
              {rulersList.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                  {rulersList.length} •{" "}
                  {rulersSource === "wikidata"
                    ? "Wikidata"
                    : rulersSource === "wikipedia"
                    ? "Wikipedia"
                    : lang === "uz"
                    ? "Akademik baza"
                    : "Curated"}
                </span>
              )}
            </div>

            {details.dynasties.length > 0 && (
              <div className="space-y-1">
                {details.dynasties.map((d) => (
                  <div
                    key={d.id}
                    className="text-xs border-l-2 border-amber-500/60 pl-2.5 py-0.5"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {lang === "uz" ? d.name_uz : d.name_en}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === "uz" ? d.origin_uz : d.origin_en}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {rulersLoading ? (
              <div className="py-4 text-center text-[11px] text-slate-500 dark:text-slate-400 animate-pulse">
                {lang === "uz"
                  ? "Hukmdorlar ro'yxati yuklanmoqda..."
                  : "Loading chronological rulers..."}
              </div>
            ) : rulersList.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
                {lang === "uz"
                  ? "Ushbu davlat uchun hukmdorlar ro'yxati bazada hali to'ldirilmagan."
                  : "Chronological ruler records are not yet indexed for this polity."}
              </div>
            ) : (
              <ol className="relative space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {rulersList.map((r, idx) => {
                  const isActive =
                    r.reign_start_jdn <= primaryJdn && primaryJdn <= r.reign_end_jdn;
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (isGuest && projectionMode === "globe") {
                            router.push("/pro?feature=globe");
                            return;
                          }
                          const midJdn = Math.round((r.reign_start_jdn + r.reign_end_jdn) / 2);
                          if (isGuest && !isYearAllowedInDemo(jdnToDate(midJdn).year)) {
                            router.push("/pro?feature=timeline");
                            return;
                          }
                          setPrimaryJdn(midJdn);
                        }}
                        className={`w-full flex items-start gap-2.5 text-left px-2.5 py-2 rounded-lg border transition ${
                          isActive
                            ? "bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-500/70 shadow-sm"
                            : "bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-800"
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold mt-0.5 ${
                            isActive
                              ? "bg-amber-500 text-white"
                              : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className={`text-xs font-semibold truncate ${
                                isActive
                                  ? "text-amber-900 dark:text-amber-200"
                                  : "text-slate-800 dark:text-slate-100"
                              }`}
                            >
                              {lang === "uz" ? r.name_uz : r.name_en}
                            </span>
                            {isActive && (
                              <span className="shrink-0 text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold">
                                {lang === "uz" ? "Joriy" : "Active"}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="truncate">
                              {lang === "uz" ? r.title_uz : r.title_en}
                            </span>
                            <span className="shrink-0 font-mono">
                              {formatReignSpan(r)}
                            </span>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {/* Demographics & Maddison GDP */}
          {details.demographics_series.length > 0 && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Users className="w-3.5 h-3.5" />
                <span>HYDE 3.2 & Maddison Project</span>
              </div>
              {details.demographics_series.map((d, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between text-[11px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-transparent px-2.5 py-1.5 rounded"
                >
                  <span className="text-slate-500 dark:text-slate-400">
                    {formatJdnLabel(d.snapshot_jdn, lang)}
                  </span>
                  <span className="text-slate-800 dark:text-slate-200 font-medium">
                    {(d.population_est / 1_000_000).toFixed(1)}M • GDP $
                    {d.gdp_millions.toLocaleString()}M
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Related Military Events */}
          {details.related_military_events.length > 0 && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                <Swords className="w-3.5 h-3.5" />
                <span>{t(lang, "militaryEvents")}</span>
              </div>
              {details.related_military_events.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    if (isGuest && projectionMode === "globe") {
                      router.push("/pro?feature=globe");
                      return;
                    }
                    if (isGuest && !isYearAllowedInDemo(jdnToDate(ev.start_jdn).year)) {
                      router.push("/pro?feature=timeline");
                      return;
                    }
                    setPrimaryJdn(ev.start_jdn);
                  }}
                  className="w-full text-left p-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-transparent transition"
                >
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {lang === "uz" ? ev.name_uz : ev.name_en}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === "uz" ? ev.outcome_uz : ev.outcome_en}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Academic Citations & Confidence */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{t(lang, "academicSources")}</span>
              </div>
              {details.active_territory && (
                <span className="inline-flex items-center gap-1 text-[10px] uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-semibold">
                  <Shield className="w-3 h-3" />
                  {details.active_territory.confidence}
                </span>
              )}
            </div>
            {details.citations.map((c) => (
              <div
                key={c.short_code}
                className="text-[11px] text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-transparent p-2 rounded"
              >
                <div className="font-semibold text-slate-900 dark:text-white">
                  [{c.short_code}] {c.title}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  {c.authors} ({c.publication_year})
                </div>
              </div>
            ))}
          </div>

          {/* Researcher Feedback / Error Ticket */}
          <div className="pt-1">
            {!reportOpen ? (
              <button
                type="button"
                onClick={() => {
                  if (isGuest) {
                    router.push("/pro?feature=workspace");
                    return;
                  }
                  setReportOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-amber-700 dark:text-amber-300 border border-slate-300 dark:border-slate-700 font-medium transition"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{t(lang, "reportIssueBtn")}</span>
                {isGuest && <Lock className="w-3 h-3 text-amber-500" />}
              </button>
            ) : (
              <form
                onSubmit={handleReportSubmit}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-amber-500/50 space-y-2 text-xs"
              >
                <textarea
                  required
                  rows={3}
                  value={issueText}
                  onChange={(e) => setIssueText(e.target.value)}
                  placeholder={
                    lang === "uz"
                      ? "Chegara yoki sana bo'yicha aniqlashtirish..."
                      : "Describe historical border or chronology discrepancy..."
                  }
                  className="w-full rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={citationText}
                  onChange={(e) => setCitationText(e.target.value)}
                  placeholder={
                    lang === "uz"
                      ? "Ilmiy manba / kitob / DOI..."
                      : "Academic source / monograph / DOI..."
                  }
                  className="w-full rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-2 text-slate-900 dark:text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                  >
                    {reportSent ? "✓" : "Send"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      </div>
    </aside>
  );
}
