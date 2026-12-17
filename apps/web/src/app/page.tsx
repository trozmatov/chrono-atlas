"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  Columns2,
  Compass,
  Crown,
  GitCompare,
  Globe2,
  Lock,
  Map as MapIcon,
  SplitSquareHorizontal,
} from "lucide-react";
import { AdminCuratorModal } from "@/components/AdminCuratorModal";
import { AllianceMilestoneBar } from "@/components/AllianceMilestoneBar";
import { AlliancesDrawer } from "@/components/AlliancesDrawer";
import { AnalyticalLayersPanel } from "@/components/AnalyticalLayersPanel";
import {
  BattlesDirectoryDrawer,
  type BattleDirectoryItem,
} from "@/components/BattlesDirectoryDrawer";
import { GdpExplorerDrawer } from "@/components/GdpExplorerDrawer";
import {
  HistoricalMapView,
  type FocusedMilitaryEvent,
} from "@/components/HistoricalMapView";
import { InspectorDrawer, type SpatialDiffResult } from "@/components/InspectorDrawer";
import { LeftToolRail, MobileBottomNav } from "@/components/LeftToolRail";
import { LoginModal } from "@/components/LoginModal";
import { ProCountdownBadge } from "@/components/ProCountdownBadge";
import { TimelineScrubber } from "@/components/TimelineScrubber";
import { WorkspaceModal, type SavedNote } from "@/components/WorkspaceModal";
import { fetchPlatformAccess, useProAccess } from "@/hooks/useProAccess";
import { apiFetch, type AllianceDef, type AtlasBundle, type AuthUser } from "@/lib/api";
import { DEMO_GLOBE_YEAR, isYearAllowedInDemo } from "@/lib/demoConfig";
import { t } from "@/lib/i18n";
import { dateToJdn, jdnToDate } from "@/lib/jdn";
import {
  useAtlasStore,
  type CompareMode,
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
    selectedAllianceId,
    gdpMetric,
    selectedGdpIso,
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
    setSelectedAllianceId,
    setGdpMetric,
    setSelectedGdpIso,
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
  const [alliancesOpen, setAlliancesOpen] = useState(false);
  const [gdpOpen, setGdpOpen] = useState(false);
  const [compareMenuOpen, setCompareMenuOpen] = useState(false);
  const compareMenuRef = useRef<HTMLDivElement | null>(null);
  const [focusedMilitaryEvent, setFocusedMilitaryEvent] =
    useState<FocusedMilitaryEvent | null>(null);

  useEffect(() => {
    if (!compareMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (compareMenuRef.current && !compareMenuRef.current.contains(e.target as Node)) {
        setCompareMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCompareMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [compareMenuOpen]);

  // Restore saved theme, platform access status & auth token on mount
  useEffect(() => {
    const savedTheme = (window.localStorage.getItem("chronoatlas_theme") as ThemeMode) || "light";
    setTheme(savedTheme === "dark" ? "dark" : "light");

    const saved = window.localStorage.getItem("chronoatlas_token");
    const authPromise = saved
      ? apiFetch<{ user: AuthUser }>("/auth/me", saved)
          .then((res) => {
            setAuth(saved, res.user);
          })
          .catch(() => {
            window.localStorage.removeItem("chronoatlas_token");
          })
      : Promise.resolve();

    Promise.all([authPromise, fetchPlatformAccess()]).finally(() => {
      setAuthChecked(true);
    });
  }, [setAuth, setTheme]);

  const { freeProActive, remainingSeconds } = useProAccess(false);

  const loadBundleAndNotes = useCallback(async () => {
    try {
      const bRes = await apiFetch<AtlasBundle>("/atlas/bundle", token);
      setBundle(bRes);
      if (token || freeProActive) {
        const nRes = await apiFetch<{ notes: SavedNote[] }>("/workspace/notes", token);
        setNotes(nRes.notes);
      } else {
        setNotes([]);
      }
    } catch {
      // keep existing bundle if transient fetch error occurs
    }
  }, [token, freeProActive]);

  useEffect(() => {
    loadBundleAndNotes();
  }, [loadBundleAndNotes]);

  // Compute topological Spatial Diff whenever in diff mode
  useEffect(() => {
    if ((!token && !freeProActive) || compareMode !== "diff" || !diffPolitySlug) {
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
  }, [token, freeProActive, compareMode, diffPolitySlug, compareJdn, primaryJdn]);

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

  const isLoggedIn = Boolean(token && user);
  const isGuest = !isLoggedIn && !freeProActive;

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

  const handleSelectAlliance = (alliance: AllianceDef) => {
    if (!activeLayers.includes("alliances")) {
      setActiveLayers([...activeLayers, "alliances"]);
    }
    if (compareMode !== "none") {
      setCompareMode("none");
    }
    setSelectedAllianceId(alliance.id);
    const curYear = jdnToDate(primaryJdn).year;
    const endYear = alliance.dissolved_year ?? 2026;
    if (curYear < alliance.founded_year || curYear > endYear) {
      const targetYear =
        alliance.milestones[0]?.year ?? alliance.founded_year;
      setPrimaryJdn(dateToJdn(targetYear, 6, 15));
    }
    setCamera({
      lng: alliance.focus_center[0],
      lat: alliance.focus_center[1],
      zoom: alliance.focus_zoom,
    });
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setAlliancesOpen(false);
    }
  };

  const handleOpenGdp = () => {
    const nextLayers = activeLayers.filter((l) => l !== "alliances");
    if (!nextLayers.includes("demographics")) {
      nextLayers.push("demographics");
    }
    setActiveLayers(nextLayers);
    if (compareMode !== "none") {
      setCompareMode("none");
    }
    if (jdnToDate(primaryJdn).year < 1820) {
      setPrimaryJdn(dateToJdn(2025, 6, 15));
    }
    setLayersDockOpen(false);
    setBattlesOpen(false);
    setAlliancesOpen(false);
    setGdpOpen(true);
  };

  const selectedAlliance =
    (bundle?.alliances || []).find((a) => a.id === selectedAllianceId) || null;

  if (!authChecked) {
    return (
      <div className="h-screen w-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center text-slate-500 dark:text-slate-400 text-sm">
        ChronoAtlas yuklanmoqda...
      </div>
    );
  }

  const compareOptions: {
    mode: CompareMode;
    label: string;
    shortUz: string;
    shortEn: string;
    descUz: string;
    descEn: string;
    icon: React.ElementType | null;
  }[] = [
    {
      mode: "none",
      label: t(lang, "compareNone"),
      shortUz: "Yagona",
      shortEn: "Single",
      descUz: "Oddiy bitta xarita ko'rinishi",
      descEn: "Standard single map view",
      icon: null,
    },
    {
      mode: "split",
      label: t(lang, "compareSplit"),
      shortUz: "Split",
      shortEn: "Split",
      descUz: "Ikki davrni yonma-yon / ustma-ust solishtirish",
      descEn: "Compare two eras side by side",
      icon: Columns2,
    },
    {
      mode: "swipe",
      label: t(lang, "compareSwipe"),
      shortUz: "Parda",
      shortEn: "Swipe",
      descUz: "Slayder parda bilan chegaralarni solishtirish",
      descEn: "Interactive curtain comparison",
      icon: SplitSquareHorizontal,
    },
    {
      mode: "diff",
      label: t(lang, "compareDiff"),
      shortUz: "Diff",
      shortEn: "Diff",
      descUz: "Yutilgan va yo'qotilgan hududlar hisobi (km²)",
      descEn: "Gained & lost territory area diff",
      icon: GitCompare,
    },
  ];
  const activeCompareOpt =
    compareOptions.find((o) => o.mode === compareMode) || compareOptions[0];
  const ActiveCompareIcon = activeCompareOpt.icon || MapIcon;

  return (
    <div className="h-[100dvh] w-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
      {/* Compact 48px Top Camera & Comparison Command Bar */}
      <header className="h-12 shrink-0 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-3 flex items-center justify-between gap-2 z-40 shadow-sm relative">
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 lg:w-44 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <span className="font-bold text-xs sm:text-sm tracking-tight truncate">{t(lang, "appTitle")}</span>
          {isLoggedIn ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-semibold hidden md:inline shrink-0">
              {user?.role.toUpperCase()}
            </span>
          ) : freeProActive ? (
            <ProCountdownBadge
              remainingSeconds={remainingSeconds}
              compact
              className="lg:hidden"
            />
          ) : (
            <span className="text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-bold shrink-0">
              DEMO
            </span>
          )}
        </div>

        {/* Center/Right Mode Switchers: 2D/3D Globe + Comparison Suite */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* 2D Vector <-> 3D Globe */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setProjectionMode("mercator")}
              className={`flex items-center gap-1 md:gap-1.5 px-2 md:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium whitespace-nowrap transition ${
                projectionMode === "mercator"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{t(lang, "projection2D")}</span>
              <span className="md:hidden">2D</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProjectionMode("globe");
                if (isGuest) {
                  setPrimaryJdn(dateToJdn(DEMO_GLOBE_YEAR, 7, 20));
                }
              }}
              className={`flex items-center gap-1 md:gap-1.5 px-2 md:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium whitespace-nowrap transition ${
                projectionMode === "globe"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{t(lang, "projection3D")}</span>
              <span className="md:hidden">3D</span>
              {isGuest && (
                <span className="hidden sm:inline text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                  1402
                </span>
              )}
            </button>
          </div>

          {/* Desktop/Tablet Inline 4-Button Comparison Bar */}
          <div className="hidden md:flex items-center bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-0.5">
            {compareOptions.map(({ mode, label, icon: Icon }) => {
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
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition ${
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

          {/* Mobile 1-Tap View Mode Picker (No Horizontal Swipe Needed) */}
          <div ref={compareMenuRef} className="relative md:hidden">
            <button
              type="button"
              onClick={() => setCompareMenuOpen((o) => !o)}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap transition ${
                compareMode !== "none"
                  ? "bg-amber-600 border-amber-600 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-800 text-slate-800 dark:text-slate-100"
              }`}
            >
              <ActiveCompareIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lang === "uz" ? activeCompareOpt.shortUz : activeCompareOpt.shortEn}
              </span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${
                  compareMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {compareMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-60 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-300/90 dark:border-slate-700 shadow-2xl p-1.5 space-y-1 z-50">
                {compareOptions.map((opt) => {
                  const locked = isGuest && opt.mode !== "none";
                  const isActive = compareMode === opt.mode;
                  const OptIcon = opt.icon || MapIcon;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => {
                        setCompareMenuOpen(false);
                        if (locked) {
                          router.push("/pro?feature=compare");
                          return;
                        }
                        setCompareMode(opt.mode);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition ${
                        isActive
                          ? "bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30"
                          : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100"
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <OptIcon
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            isActive
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-slate-500 dark:text-slate-400"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">
                            {opt.label}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                            {lang === "uz" ? opt.descUz : opt.descEn}
                          </div>
                        </div>
                      </div>
                      {locked ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-[9px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          Pro
                        </span>
                      ) : isActive ? (
                        <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right countdown badge (when 3-day free Pro active) or spacer on desktop */}
        <div className="hidden lg:flex lg:w-52 shrink-0 justify-end">
          {!isLoggedIn && freeProActive && (
            <ProCountdownBadge remainingSeconds={remainingSeconds} />
          )}
        </div>
      </header>

      {/* Main Workspace Row: Left Tool Rail + Full-Bleed Map Canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftToolRail
          lang={lang}
          theme={theme}
          isGuest={isGuest}
          isLoggedIn={isLoggedIn}
          userRole={user?.role}
          userName={user?.full_name}
          activeLayerCount={
            isGuest
              ? activeLayers.filter((id) => id === "polities").length
              : activeLayers.length
          }
          layersOpen={layersDockOpen}
          battlesOpen={battlesOpen}
          alliancesOpen={alliancesOpen}
          gdpOpen={gdpOpen}
          onToggleLayers={() => {
            setBattlesOpen(false);
            setAlliancesOpen(false);
            setGdpOpen(false);
            setLayersDockOpen((o) => !o);
          }}
          onToggleBattles={() => {
            if (isGuest) {
              router.push("/pro?feature=layers");
              return;
            }
            setLayersDockOpen(false);
            setAlliancesOpen(false);
            setGdpOpen(false);
            setBattlesOpen((o) => !o);
          }}
          onToggleAlliances={() => {
            if (isGuest) {
              router.push("/pro?feature=layers");
              return;
            }
            setLayersDockOpen(false);
            setBattlesOpen(false);
            setGdpOpen(false);
            setAlliancesOpen((o) => !o);
          }}
          onToggleGdp={() => {
            if (isGuest) {
              router.push("/pro?feature=layers");
              return;
            }
            if (gdpOpen) {
              setGdpOpen(false);
            } else {
              handleOpenGdp();
            }
          }}
          onOpenWorkspace={() => {
            if (isGuest) {
              router.push("/pro?feature=workspace");
              return;
            }
            setWorkspaceOpen(true);
          }}
          onOpenAdmin={() => setAdminOpen(true)}
          onToggleTheme={toggleTheme}
          onToggleLang={() => setLang(lang === "uz" ? "en" : "uz")}
          onOpenLogin={() => setLoginOpen(true)}
          onLogout={logout}
        />

        {/* Map Canvas & Floating Drawers */}
        <div className="flex-1 relative min-w-0 h-full overflow-hidden">
          {/* Top-Left Pin Note / Admin GIS banners */}
          {(pinNoteMode || adminDrawMode) && (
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
            </div>
          )}

          {/* Analytical Layers Popover (Bottom sheet on mobile, Top-Left floating on desktop) */}
          <div
            className={`absolute inset-x-2 bottom-2 top-auto z-30 md:inset-auto md:left-3 md:z-20 ${
              compareMode === "none" ? "md:top-3" : "md:top-20"
            } ${layersDockOpen ? "pointer-events-auto" : "pointer-events-none"}`}
          >
            <AnalyticalLayersPanel
              open={layersDockOpen}
              onToggleOpen={() => setLayersDockOpen((o) => !o)}
              lang={lang}
              isGuest={isGuest}
              jdn={primaryJdn}
              bundle={bundle}
              activeLayers={activeLayers}
              cultureFilter={cultureFilter}
              onToggleLayer={toggleLayer}
              onSetActiveLayers={setActiveLayers}
              onSetCultureFilter={setCultureFilter}
              onOpenBattles={() => {
                setLayersDockOpen(false);
                setGdpOpen(false);
                setBattlesOpen(true);
              }}
              onOpenAlliances={() => {
                setLayersDockOpen(false);
                setGdpOpen(false);
                setAlliancesOpen(true);
              }}
              onOpenGdp={handleOpenGdp}
              gdpMetric={gdpMetric}
              onSetGdpMetric={setGdpMetric}
              totalGdpCountries={bundle?.gdp_series?.length ?? 0}
              onLockedClick={() => router.push("/pro?feature=layers")}
            />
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
            <div className="w-full h-full grid grid-cols-1 grid-rows-2 divide-y-2 md:grid-cols-2 md:grid-rows-1 md:divide-y-0 md:divide-x-2 divide-amber-500/70">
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

        {/* Floating Left-Side Alliances & Blocs Directory Drawer */}
        {!isGuest && (
          <AlliancesDrawer
            open={alliancesOpen}
            onClose={() => setAlliancesOpen(false)}
            alliances={bundle?.alliances || []}
            selectedAllianceId={selectedAllianceId}
            lang={lang}
            jdn={primaryJdn}
            onSelectAlliance={handleSelectAlliance}
            onShowAllActive={() => {
              if (!activeLayers.includes("alliances")) {
                setActiveLayers([...activeLayers, "alliances"]);
              }
              setSelectedAllianceId(null);
            }}
          />
        )}

        {/* Floating Left-Side Country GDP Evolution Explorer Drawer */}
        {!isGuest && (
          <GdpExplorerDrawer
            open={gdpOpen}
            onClose={() => setGdpOpen(false)}
            gdpSeries={bundle?.gdp_series || []}
            currentYear={jdnToDate(primaryJdn).year}
            lang={lang}
            metric={gdpMetric}
            onMetricChange={setGdpMetric}
            selectedIso={selectedGdpIso}
            onSelectIso={setSelectedGdpIso}
            onJumpYear={(yr) => setPrimaryJdn(dateToJdn(yr, 6, 15))}
            onFlyToCountry={(center, zoom = 4.1) => {
              setCamera({ lng: center[0], lat: center[1], zoom });
              if (typeof window !== "undefined" && window.innerWidth < 768) {
                setGdpOpen(false);
              }
            }}
          />
        )}

        {/* Floating Top-Center Alliance Expansion Waves Bar */}
        {!isGuest && compareMode === "none" && (
          <AllianceMilestoneBar
            alliance={selectedAlliance}
            visible={activeLayers.includes("alliances") && Boolean(selectedAlliance)}
            jdn={primaryJdn}
            lang={lang}
            onSelectYear={setPrimaryJdn}
            onClear={() => setSelectedAllianceId(null)}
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
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <MobileBottomNav
        lang={lang}
        theme={theme}
        isGuest={isGuest}
        isLoggedIn={isLoggedIn}
        userRole={user?.role}
        userName={user?.full_name}
        activeLayerCount={
          isGuest
            ? activeLayers.filter((id) => id === "polities").length
            : activeLayers.length
        }
        layersOpen={layersDockOpen}
        battlesOpen={battlesOpen}
        alliancesOpen={alliancesOpen}
        gdpOpen={gdpOpen}
        onToggleLayers={() => {
          setBattlesOpen(false);
          setAlliancesOpen(false);
          setGdpOpen(false);
          setLayersDockOpen((o) => !o);
        }}
        onToggleBattles={() => {
          if (isGuest) {
            router.push("/pro?feature=layers");
            return;
          }
          setLayersDockOpen(false);
          setAlliancesOpen(false);
          setGdpOpen(false);
          setBattlesOpen((o) => !o);
        }}
        onToggleAlliances={() => {
          if (isGuest) {
            router.push("/pro?feature=layers");
            return;
          }
          setLayersDockOpen(false);
          setBattlesOpen(false);
          setGdpOpen(false);
          setAlliancesOpen((o) => !o);
        }}
        onToggleGdp={() => {
          if (isGuest) {
            router.push("/pro?feature=layers");
            return;
          }
          if (gdpOpen) {
            setGdpOpen(false);
          } else {
            handleOpenGdp();
          }
        }}
        onOpenWorkspace={() => {
          if (isGuest) {
            router.push("/pro?feature=workspace");
            return;
          }
          setWorkspaceOpen(true);
        }}
        onOpenAdmin={() => setAdminOpen(true)}
        onToggleTheme={toggleTheme}
        onToggleLang={() => setLang(lang === "uz" ? "en" : "uz")}
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={logout}
      />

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
