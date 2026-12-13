"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  Columns2,
  Compass,
  Crown,
  Gamepad2,
  GitCompare,
  Globe2,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Map as MapIcon,
  Moon,
  ShieldAlert,
  SplitSquareHorizontal,
  Sun,
  Swords,
} from "lucide-react";
import { AdminCuratorModal } from "@/components/AdminCuratorModal";
import {
  BattlesDirectoryDrawer,
  type BattleDirectoryItem,
} from "@/components/BattlesDirectoryDrawer";
import {
  HistoricalMapView,
  type FocusedMilitaryEvent,
} from "@/components/HistoricalMapView";
import { InspectorDrawer, type SpatialDiffResult } from "@/components/InspectorDrawer";
import { LoginModal } from "@/components/LoginModal";
import { TimelineScrubber } from "@/components/TimelineScrubber";
import { WorkspaceModal, type SavedNote } from "@/components/WorkspaceModal";
import { apiFetch, type AtlasBundle, type AuthUser } from "@/lib/api";
import { DEMO_GLOBE_YEAR, isYearAllowedInDemo } from "@/lib/demoConfig";
import { t } from "@/lib/i18n";
import { dateToJdn, jdnToDate } from "@/lib/jdn";
import {
  useAtlasStore,
  type CompareMode,
  type CultureFilter,
  type LayerId,
  type ThemeMode,
} from "@/store/useAtlasStore";

export default function ChronoAtlasApp() {
  const {
    token,
    user,
    lang,
    theme,
    projectionMode,
    primaryJdn,
    compareJdn,
    datePrecision,
    compareMode,
    diffPolitySlug,
    activeLayers,
    cultureFilter,
    selectedPolitySlug,
    camera,
    pinNoteMode,
    adminDrawMode,
    adminVertices,
    setAuth,
    logout,
    setLang,
    setTheme,
    toggleTheme,
    setProjectionMode,
    setPrimaryJdn,
    setCompareMode,
    toggleLayer,
    setActiveLayers,
    setCultureFilter,
    setSelectedPolitySlug,
    setCamera,
    setPendingNoteCoords,
    setAdminDrawMode,
    addAdminVertex,
  } = useAtlasStore();

  const router = useRouter();
  const guestInitDoneRef = useRef(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [bundle, setBundle] = useState<AtlasBundle | null>(null);
  const [notes, setNotes] = useState<SavedNote[]>([]);
  const [diffResult, setDiffResult] = useState<SpatialDiffResult | null>(null);
  const [swipePercent, setSwipePercent] = useState(50);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [layersDockOpen, setLayersDockOpen] = useState(false);
  const [battlesOpen, setBattlesOpen] = useState(false);
  const [focusedMilitaryEvent, setFocusedMilitaryEvent] =
    useState<FocusedMilitaryEvent | null>(null);

  // Restore saved theme & auth token on mount
  useEffect(() => {
    const savedTheme = (window.localStorage.getItem("chronoatlas_theme") as ThemeMode) || "light";
    setTheme(savedTheme === "dark" ? "dark" : "light");

    const saved = window.localStorage.getItem("chronoatlas_token");
    if (!saved) {
      setAuthChecked(true);
      return;
    }
    apiFetch<{ user: AuthUser }>("/auth/me", saved)
      .then((res) => {
        setAuth(saved, res.user);
      })
      .catch(() => {
        window.localStorage.removeItem("chronoatlas_token");
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, [setAuth, setTheme]);

  const loadBundleAndNotes = useCallback(async () => {
    try {
      const bRes = await apiFetch<AtlasBundle>("/atlas/bundle", token);
      setBundle(bRes);
      if (token) {
        const nRes = await apiFetch<{ notes: SavedNote[] }>("/workspace/notes", token);
        setNotes(nRes.notes);
      } else {
        setNotes([]);
      }
    } catch {
      // keep existing bundle if transient fetch error occurs
    }
  }, [token]);

  useEffect(() => {
    loadBundleAndNotes();
  }, [loadBundleAndNotes]);

  // Compute topological Spatial Diff whenever in diff mode
  useEffect(() => {
    if (!token || compareMode !== "diff" || !diffPolitySlug) {
      setDiffResult(null);
      return;
    }
    let cancelled = false;
    apiFetch<SpatialDiffResult>(
      `/analysis/diff?polity_slug=${diffPolitySlug}&jdn_a=${compareJdn}&jdn_b=${primaryJdn}`,
      token
    )
      .then((res) => {
        if (!cancelled) setDiffResult(res);
      })
      .catch(() => {
        if (!cancelled) setDiffResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, compareMode, diffPolitySlug, compareJdn, primaryJdn]);

  const handleCoordinateClick = useCallback(
    (coords: { lng: number; lat: number }): boolean => {
      if (pinNoteMode) {
        setPendingNoteCoords(coords);
        setWorkspaceOpen(true);
        return true;
      }
      if (adminDrawMode) {
        addAdminVertex([coords.lng, coords.lat]);
        return true;
      }
      return false;
    },
    [pinNoteMode, adminDrawMode, setPendingNoteCoords, addAdminVertex]
  );

  const isGuest = !token || !user;

  useEffect(() => {
    if (!authChecked) return;
    if (isGuest && !guestInitDoneRef.current) {
      guestInitDoneRef.current = true;
      if (projectionMode !== "mercator") setProjectionMode("mercator");
      setActiveLayers(["polities"]);
    } else if (!isGuest) {
      guestInitDoneRef.current = false;
    }
  }, [authChecked, isGuest, projectionMode, setProjectionMode, setActiveLayers]);

  useEffect(() => {
    if (!authChecked || !isGuest) return;
    if (compareMode !== "none") setCompareMode("none");
    if (activeLayers.length !== 1 || activeLayers[0] !== "polities") {
      setActiveLayers(["polities"]);
    }
    const yr = jdnToDate(primaryJdn).year;
    if (projectionMode === "globe") {
      if (yr !== DEMO_GLOBE_YEAR) {
        setPrimaryJdn(dateToJdn(DEMO_GLOBE_YEAR, 7, 20));
      }
    } else if (!isYearAllowedInDemo(yr)) {
      setPrimaryJdn(dateToJdn(DEMO_GLOBE_YEAR, 7, 20));
    }
  }, [
    authChecked,
    isGuest,
    compareMode,
    activeLayers,
    projectionMode,
    primaryJdn,
    setCompareMode,
    setActiveLayers,
    setPrimaryJdn,
  ]);

  const handleSelectBattle = (item: BattleDirectoryItem) => {
    if (!activeLayers.includes("military")) {
      setActiveLayers([...activeLayers, "military"]);
    }
    if (compareMode !== "none") {
      setCompareMode("none");
    }
    setPrimaryJdn(item.focus_jdn);
    setFocusedMilitaryEvent({
      id: item.id,
      lng: item.lng,
      lat: item.lat,
      name_uz: item.name_uz,
      name_en: item.name_en,
      outcome_uz: item.outcome_uz,
      outcome_en: item.outcome_en,
      belligerents: item.belligerents,
      event_type: item.event_type,
      seq: Date.now(),
    });
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setBattlesOpen(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="h-screen w-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center text-slate-500 dark:text-slate-400 text-sm">
        ChronoAtlas yuklanmoqda...
      </div>
    );
  }

  const layerItems: {
    id: LayerId;
    labelKey:
      | "layerPolities"
      | "layerMilitary"
      | "layerTrade"
      | "layerDemographics"
      | "layerCulture";
    dot: string;
  }[] = [
    { id: "polities", labelKey: "layerPolities", dot: "#2563eb" },
    { id: "military", labelKey: "layerMilitary", dot: "#dc2626" },
    { id: "trade", labelKey: "layerTrade", dot: "#d97706" },
    { id: "demographics", labelKey: "layerDemographics", dot: "#059669" },
    { id: "culture", labelKey: "layerCulture", dot: "#9333ea" },
  ];

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
      {/* Compact 48px Top Research Command Bar */}
      <header className="h-12 shrink-0 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 px-3 flex items-center justify-between gap-2 z-30 shadow-sm">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Compass className="w-4 h-4" />
          </div>
          <span className="font-bold text-sm tracking-tight">{t(lang, "appTitle")}</span>
          {isGuest ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-bold">
              DEMO
            </span>
          ) : (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-semibold hidden md:inline">
              {user.role.toUpperCase()}
            </span>
          )}
        </div>

        {/* Center Mode Switchers: 2D/3D Globe + Comparison Suite */}
        <div className="flex items-center gap-2">
          {/* 2D Vector <-> 3D Globe */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setProjectionMode("mercator")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                projectionMode === "mercator"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>{t(lang, "projection2D")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProjectionMode("globe");
                if (isGuest) {
                  setPrimaryJdn(dateToJdn(DEMO_GLOBE_YEAR, 7, 20));
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                projectionMode === "globe"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span>{t(lang, "projection3D")}</span>
              {isGuest && (
                <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                  1402
                </span>
              )}
            </button>
          </div>

          {/* 3 Comparison Modes + Single View */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-0.5">
            {(
              [
                { mode: "none", label: t(lang, "compareNone"), icon: null },
                { mode: "split", label: t(lang, "compareSplit"), icon: Columns2 },
                { mode: "swipe", label: t(lang, "compareSwipe"), icon: SplitSquareHorizontal },
                { mode: "diff", label: t(lang, "compareDiff"), icon: GitCompare },
              ] as { mode: CompareMode; label: string; icon: React.ElementType | null }[]
            ).map(({ mode, label, icon: Icon }) => {
              const locked = isGuest && mode !== "none";
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    if (locked) {
                      router.push("/pro?feature=compare");
                      return;
                    }
                    setCompareMode(mode);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
                    compareMode === mode
                      ? "bg-amber-600 text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {Icon && <Icon className="w-3.5 h-3.5" />}
                  <span>{label}</span>
                  {locked && <Lock className="w-2.5 h-2.5 text-amber-500" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Actions: Quiz, Workspace/Export, Admin GIS, Theme Switcher, Language, Logout */}
        <div className="flex items-center gap-2">
          <Link
            href="/quiz"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-sm transition"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>{t(lang, "quizBtn")}</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              if (isGuest) {
                router.push("/pro?feature=layers");
                return;
              }
              setLayersDockOpen(false);
              setBattlesOpen((o) => !o);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
              battlesOpen && !isGuest
                ? "bg-red-600 border-red-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
            }`}
          >
            <Swords className="w-3.5 h-3.5 text-red-500 dark:text-red-400" />
            <span>{lang === "uz" ? "Janglar" : "Battles"}</span>
            {isGuest && <Lock className="w-3 h-3 text-amber-500" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (isGuest) {
                router.push("/pro?feature=workspace");
                return;
              }
              setWorkspaceOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition"
          >
            <Bookmark className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{t(lang, "workspaceBtn")}</span>
            {isGuest && <Lock className="w-3 h-3 text-amber-500" />}
          </button>

          {!isGuest && (user.role === "admin" || user.role === "curator") && (
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-600/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{t(lang, "adminBtn")}</span>
            </button>
          )}

          {/* Light (Classic Atlas) <-> Dark Mode Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle Light/Dark theme"
            title={theme === "light" ? t(lang, "themeDark") : t(lang, "themeLight")}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 transition"
          >
            {theme === "light" ? (
              <>
                <Sun className="w-4 h-4 text-amber-500" />
                <span className="hidden md:inline">{t(lang, "themeLight")}</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-blue-400" />
                <span className="hidden md:inline">{t(lang, "themeDark")}</span>
              </>
            )}
          </button>

          <div className="flex items-center bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setLang("uz")}
              className={`px-2 py-1 text-xs font-semibold rounded ${
                lang === "uz"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              UZ
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-2 py-1 text-xs font-semibold rounded ${
                lang === "en"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              EN
            </button>
          </div>

          {isGuest ? (
            <>
              <Link
                href="/pro"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-700 dark:text-amber-300 transition"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Pro</span>
              </Link>
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white shadow-sm transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{lang === "uz" ? "Kirish" : "Sign In"}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={logout}
              title={t(lang, "logout")}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 hover:bg-red-100 dark:hover:bg-red-950/60 text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-300 border border-slate-300 dark:border-slate-800"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* 100% Full-Bleed Map Workspace Stage */}
      <div className="flex-1 relative min-h-0 overflow-hidden">
        {/* Top-Left Floating Analytical Layers Button & Popover (starts collapsed) */}
        <div
          className={`absolute left-3 z-20 flex flex-col gap-2 ${
            compareMode === "none" ? "top-3" : "top-20"
          }`}
        >
          {pinNoteMode && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold shadow-lg">
              📍 {t(lang, "pinNoteActive")}
            </div>
          )}

          {adminDrawMode && (
            <div className="px-3.5 py-2.5 rounded-xl bg-white/95 dark:bg-blue-950/95 border border-blue-500 text-xs space-y-2 shadow-xl">
              <div className="font-bold text-blue-700 dark:text-blue-200">
                ✏️ GIS Poligon Chizish: {adminVertices.length} nuqta
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdminDrawMode(false);
                    setAdminOpen(true);
                  }}
                  className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold"
                >
                  Yakunlash & Saqlash
                </button>
                <button
                  type="button"
                  onClick={() => setAdminDrawMode(false)}
                  className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  Bekor qilish
                </button>
              </div>
            </div>
          )}

          <div
            className={`bg-white/95 dark:bg-slate-950/90 backdrop-blur-xl border border-slate-300/90 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden transition-all ${
              layersDockOpen ? "w-60" : "w-auto"
            }`}
          >
            <button
              type="button"
              onClick={() => setLayersDockOpen((o) => !o)}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              <span className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                {t(lang, "layersTitle")}
              </span>
              <span className="text-slate-500">{layersDockOpen ? "−" : "+"}</span>
            </button>

            {layersDockOpen && (
              <div className="p-3 pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-3 text-xs">
                <div className="space-y-1.5">
                  {layerItems.map((item) => {
                    const locked = isGuest && item.id !== "polities";
                    const checked = !locked && activeLayers.includes(item.id);
                    return (
                      <React.Fragment key={item.id}>
                        <label
                          onClick={(e) => {
                            if (locked) {
                              e.preventDefault();
                              router.push("/pro?feature=layers");
                            }
                          }}
                          className={`flex items-center justify-between cursor-pointer py-0.5 ${
                            locked ? "opacity-75 hover:opacity-100" : ""
                          }`}
                        >
                          <span className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: item.dot }}
                            />
                            {t(lang, item.labelKey)}
                          </span>
                          {locked ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[9px] font-bold text-amber-700 dark:text-amber-300">
                              <Lock className="w-2.5 h-2.5" />
                              Pro
                            </span>
                          ) : (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLayer(item.id)}
                              className="accent-blue-600 rounded"
                            />
                          )}
                        </label>
                        {item.id === "culture" && !locked && checked && (
                          <div className="ml-4 flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                            {(
                              [
                                ["all", lang === "uz" ? "Barchasi" : "All"],
                                ["religion", lang === "uz" ? "Dinlar" : "Religions"],
                                ["language", lang === "uz" ? "Tillar" : "Languages"],
                              ] as [CultureFilter, string][]
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setCultureFilter(val)}
                                className={`flex-1 py-1 px-1.5 rounded-md text-[10px] font-semibold transition ${
                                  cultureFilter === val
                                    ? "bg-purple-600 text-white shadow-sm"
                                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {!isGuest && (
                  <button
                    type="button"
                    onClick={() => {
                      setLayersDockOpen(false);
                      setBattlesOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-red-600/10 hover:bg-red-600/20 border border-red-500/30 text-[11px] font-bold text-red-700 dark:text-red-300 transition"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>
                      {lang === "uz"
                        ? `Barcha janglar (${bundle?.military_events?.features?.length || 0}) →`
                        : `All Battles (${bundle?.military_events?.features?.length || 0}) →`}
                    </span>
                  </button>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800/90 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className="font-semibold text-slate-800 dark:text-slate-300 mb-1">
                    {t(lang, "legendTitle")}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-0.5 bg-blue-600 dark:bg-blue-400 inline-block" />
                    <span>{t(lang, "borderFixed")}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-1.5 bg-amber-500/60 blur-[1px] inline-block rounded" />
                    <span>{t(lang, "borderNomadic")}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 border-t-2 border-dashed border-sky-600 dark:border-sky-300 inline-block" />
                    <span>{t(lang, "borderVassal")}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center Map Canvas Container */}
        <div className="flex-1 relative min-w-0 h-full">
          {isGuest && projectionMode === "globe" && (
            <Link
              href="/pro?feature=globe"
              className="absolute top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/95 dark:bg-slate-900/95 border border-amber-500/60 shadow-lg text-xs font-bold text-amber-700 dark:text-amber-300 hover:scale-[1.02] transition backdrop-blur"
            >
              <Crown className="w-3.5 h-3.5 shrink-0" />
              <span>3D Globus (Demo — faqat 1402-yil) • Barcha yillar uchun Pro →</span>
            </Link>
          )}
          {compareMode === "split" ? (
            <div className="w-full h-full grid grid-cols-2 divide-x-2 divide-amber-500/70">
              <HistoricalMapView
                instanceId="split-left"
                jdn={compareJdn}
                datePrecision={datePrecision}
                lang={lang}
                projectionMode={projectionMode}
                activeLayers={activeLayers}
                bundle={bundle}
                notes={notes}
                selectedPolitySlug={selectedPolitySlug}
                camera={camera}
                onCameraMove={setCamera}
                onSelectPolity={setSelectedPolitySlug}
                badgeText={t(lang, "periodA")}
              />
              <HistoricalMapView
                instanceId="split-right"
                jdn={primaryJdn}
                datePrecision={datePrecision}
                lang={lang}
                projectionMode={projectionMode}
                activeLayers={activeLayers}
                bundle={bundle}
                notes={notes}
                selectedPolitySlug={selectedPolitySlug}
                camera={camera}
                onCameraMove={setCamera}
                onSelectPolity={setSelectedPolitySlug}
                badgeText={t(lang, "periodB")}
              />
            </div>
          ) : compareMode === "swipe" ? (
            <div className="relative w-full h-full overflow-hidden">
              <div className="absolute inset-0">
                <HistoricalMapView
                  instanceId="swipe-base"
                  jdn={compareJdn}
                  datePrecision={datePrecision}
                  lang={lang}
                  projectionMode={projectionMode}
                  activeLayers={activeLayers}
                  bundle={bundle}
                  selectedPolitySlug={selectedPolitySlug}
                  camera={camera}
                  onCameraMove={setCamera}
                  onSelectPolity={setSelectedPolitySlug}
                  badgeText={t(lang, "periodA")}
                />
              </div>

              <div
                className="absolute inset-0"
                style={{ clipPath: `inset(0 0 0 ${swipePercent}%)` }}
              >
                <HistoricalMapView
                  instanceId="swipe-top"
                  jdn={primaryJdn}
                  datePrecision={datePrecision}
                  lang={lang}
                  projectionMode={projectionMode}
                  activeLayers={activeLayers}
                  bundle={bundle}
                  selectedPolitySlug={selectedPolitySlug}
                  camera={camera}
                  onCameraMove={setCamera}
                  onSelectPolity={setSelectedPolitySlug}
                  badgeText={t(lang, "periodB")}
                />
              </div>

              <div
                className="absolute top-0 bottom-0 w-0.5 bg-amber-500 z-20 pointer-events-none"
                style={{ left: `${swipePercent}%` }}
              >
                <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 px-2 py-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold shadow-lg">
                  ⇔
                </div>
              </div>

              <input
                type="range"
                min={5}
                max={95}
                value={swipePercent}
                onChange={(e) => setSwipePercent(Number(e.target.value))}
                aria-label="Swipe comparison curtain"
                className="absolute top-4 left-1/2 -translate-x-1/2 w-64 z-20 accent-amber-500 cursor-ew-resize"
              />
            </div>
          ) : (
            <HistoricalMapView
              instanceId="primary-map"
              jdn={primaryJdn}
              datePrecision={datePrecision}
              lang={lang}
              projectionMode={projectionMode}
              activeLayers={activeLayers}
              bundle={bundle}
              diffGeoJson={compareMode === "diff" ? diffResult?.diff_geojson || null : null}
              notes={notes}
              adminVertices={adminVertices}
              selectedPolitySlug={selectedPolitySlug}
              focusedMilitaryEvent={focusedMilitaryEvent}
              camera={camera}
              onCameraMove={setCamera}
              onSelectPolity={setSelectedPolitySlug}
              onEmptyClick={() => setSelectedPolitySlug(null)}
              onMapCoordinateClick={handleCoordinateClick}
              badgeText={compareMode === "diff" ? "SPATIAL DIFF (A → B)" : undefined}
            />
          )}
        </div>

        {/* Floating Left-Side Battles & Campaigns Directory Drawer */}
        {!isGuest && (
          <BattlesDirectoryDrawer
            open={battlesOpen}
            onClose={() => setBattlesOpen(false)}
            militaryEvents={bundle?.military_events || null}
            selectedBattleId={focusedMilitaryEvent?.id || null}
            onSelectBattle={handleSelectBattle}
          />
        )}

        {/* Floating Right-Side Pop-up Inspector Card (opens on polity click or Diff mode) */}
        <InspectorDrawer
          politiesMeta={bundle?.polities_meta || []}
          diffResult={diffResult}
        />

        {/* Centered Floating Glass Timeline Pill */}
        <TimelineScrubber />
      </div>

      {/* Researcher Workspace & Export Modal */}
      {!isGuest && (
        <WorkspaceModal
          open={workspaceOpen}
          onClose={() => setWorkspaceOpen(false)}
          bundle={bundle}
          notes={notes}
          onRefreshNotes={loadBundleAndNotes}
        />
      )}

      {/* Closed Admin GIS Curator Modal */}
      {!isGuest && (
        <AdminCuratorModal
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onAtlasUpdated={loadBundleAndNotes}
        />
      )}

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}
