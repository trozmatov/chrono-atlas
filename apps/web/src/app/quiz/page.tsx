"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ClipboardList,
  Clock,
  Compass,
  Crown,
  Gamepad2,
  Globe2,
  Handshake,
  History,
  Lock,
  LogIn,
  MapPin,
  MousePointerClick,
  Swords,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { LoginModal } from "@/components/LoginModal";
import { ProCountdownBadge } from "@/components/ProCountdownBadge";
import { AssignmentsManager } from "@/components/quiz/AssignmentsManager";
import { DuelArena } from "@/components/quiz/DuelArena";
import { KahootHost } from "@/components/quiz/KahootHost";
import { useProAccess } from "@/hooks/useProAccess";
import { API_BASE, apiFetch, type AuthUser } from "@/lib/api";
import {
  DEMO_ALLOWED_QUIZ_REGIONS,
  DEMO_QUIZ_QUESTION_LIMIT,
} from "@/lib/demoConfig";
import type {
  AssignmentAnswerMode,
  QuizAssignmentSummary,
  QuizCatalog,
  QuizItemMeta,
  QuizRecordEntry,
  QuizRegionDef,
  QuizSubregionDef,
} from "@/lib/quizTypes";
import { useAtlasStore } from "@/store/useAtlasStore";

function RegionBadgeIcon({ icon }: { icon: string }) {
  switch (icon) {
    case "uz":
      return <MapPin className="w-7 h-7 text-emerald-400" />;
    case "history":
      return <History className="w-7 h-7 text-amber-400" />;
    case "globe":
      return <Globe2 className="w-7 h-7 text-sky-400" />;
    case "alliances":
      return <Handshake className="w-7 h-7 text-sky-400" />;
    default:
      return <Compass className="w-7 h-7 text-indigo-400" />;
  }
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function QuizLobbyPage() {
  const { token, user, setAuth } = useAtlasStore();
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const [catalog, setCatalog] = useState<QuizCatalog | null>(null);
  const [records, setRecords] = useState<Record<string, QuizRecordEntry>>({});
  const [geojsonCache, setGeojsonCache] = useState<Record<string, GeoJSON.FeatureCollection>>({});
  const [mainTab, setMainTab] = useState<"regions" | "assignments">("regions");
  const [assignments, setAssignments] = useState<QuizAssignmentSummary[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);

  // Setup Modal State
  const [selectedRegion, setSelectedRegion] = useState<QuizRegionDef | null>(null);
  const [mode, setMode] = useState<"duel" | "kahoot" | "assignment">("duel");
  const [subregionId, setSubregionId] = useState<string>("all");
  const [questionCount, setQuestionCount] = useState<number>(10); // 0 = all
  const [player1Name, setPlayer1Name] = useState("1-O'yinchi");
  const [player2Name, setPlayer2Name] = useState("2-O'yinchi");
  const [kahootTimer, setKahootTimer] = useState<number>(20);
  // Assignment creation fields
  const [assignTitle, setAssignTitle] = useState("");
  const [assignAnswerMode, setAssignAnswerMode] = useState<AssignmentAnswerMode>("markers");
  const [assignTimer, setAssignTimer] = useState<number>(20);
  const [assignMaxAttempts, setAssignMaxAttempts] = useState<number>(1);
  const [assignDeadlineHours, setAssignDeadlineHours] = useState<number>(0); // 0 = none, -1 = custom
  const [assignCustomDeadline, setAssignCustomDeadline] = useState<string>("");

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  // Active Game State
  const [activeDuel, setActiveDuel] = useState<{
    sessionKey: number;
    region: QuizRegionDef;
    subregion: QuizSubregionDef;
    questions: QuizItemMeta[];
    geojson: GeoJSON.FeatureCollection;
    p1: string;
    p2: string;
  } | null>(null);

  const [activeKahoot, setActiveKahoot] = useState<{
    pin: string;
    hostToken: string;
    region: QuizRegionDef;
    subregion: QuizSubregionDef;
    geojson: GeoJSON.FeatureCollection;
  } | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("chronoatlas_token");
    if (!saved) {
      setAuthChecked(true);
      return;
    }
    apiFetch<{ user: AuthUser }>("/auth/me", saved)
      .then((res) => setAuth(saved, res.user))
      .catch(() => window.localStorage.removeItem("chronoatlas_token"))
      .finally(() => setAuthChecked(true));
  }, [setAuth]);

  const refreshAssignments = async (authToken = token) => {
    if (!authToken && !freeProActive) return;
    try {
      const res = await apiFetch<{ assignments: QuizAssignmentSummary[] }>(
        "/quiz/assignments",
        authToken
      );
      setAssignments(res.assignments || []);
    } catch {
      // ignore load error
    }
  };

  const { freeProActive, remainingSeconds } = useProAccess();
  const isLoggedIn = Boolean(token && user);
  const isGuest = !isLoggedIn && !freeProActive;

  useEffect(() => {
    fetch(`${API_BASE}/quiz/catalog`)
      .then((r) => {
        if (!r.ok) throw new Error("catalog api failed");
        return r.json();
      })
      .catch(() => fetch("/quiz/catalog.json").then((r) => r.json()))
      .then((cat: QuizCatalog) => setCatalog(cat))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!token && !freeProActive) {
      setRecords({});
      setAssignments([]);
      return;
    }
    apiFetch<{ records: Record<string, QuizRecordEntry> }>("/quiz/records", token)
      .then((res) => setRecords(res.records || {}))
      .catch(() => {});

    void refreshAssignments(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, freeProActive]);

  const loadGeoJson = async (url: string): Promise<GeoJSON.FeatureCollection> => {
    if (geojsonCache[url]) return geojsonCache[url];
    const res = await fetch(url);
    const fc = (await res.json()) as GeoJSON.FeatureCollection;
    setGeojsonCache((prev) => ({ ...prev, [url]: fc }));
    return fc;
  };

  const openRegionModal = (reg: QuizRegionDef) => {
    if (isGuest && !DEMO_ALLOWED_QUIZ_REGIONS.includes(reg.id)) {
      router.push("/pro?feature=quiz_regions");
      return;
    }
    setSelectedRegion(reg);
    const defaultSub = reg.subregions[0]?.id || "all";
    setSubregionId(defaultSub);
    if (isGuest) {
      setMode("duel");
      setQuestionCount(DEMO_QUIZ_QUESTION_LIMIT);
    } else {
      setQuestionCount(reg.id === "uzbekistan" ? 10 : reg.question_presets[0] || 10);
    }
    setAssignTitle(`${reg.name_uz} — Topshiriq`);
    setStartError(null);
  };

  const startDuelGame = async (reg: QuizRegionDef, subId: string, qCount: number) => {
    if (!catalog) return;
    setStarting(true);
    setStartError(null);
    try {
      const fc = await loadGeoJson(reg.geojson_url);
      const subObj =
        reg.subregions.find((s) => s.id === subId) ||
        reg.subregions[0] || {
          id: "all",
          name_uz: "Barcha hududlar",
          count: reg.count,
          bbox: reg.bbox,
        };

      const pool = catalog.items.filter((it) => {
        if (reg.id === "world") {
          return (
            it.region !== "uzbekistan" &&
            it.region !== "historical" &&
            it.region !== "alliances"
          );
        }
        if (it.region !== reg.id) return false;
        if (subObj.id !== "all" && it.subregion !== subObj.id) return false;
        return true;
      });

      const effectiveCount = isGuest
        ? Math.min(DEMO_QUIZ_QUESTION_LIMIT, pool.length)
        : qCount === 0
        ? pool.length
        : Math.min(qCount, pool.length);
      const picked = shuffle(pool).slice(0, effectiveCount);
      if (picked.length === 0) {
        throw new Error("Tanlangan hududda savollar topilmadi.");
      }

      setActiveDuel({
        sessionKey: Date.now(),
        region: reg,
        subregion: subObj,
        questions: picked,
        geojson: fc,
        p1: player1Name.trim() || "1-O'yinchi",
        p2: player2Name.trim() || "2-O'yinchi",
      });
      setSelectedRegion(null);
    } catch (err: unknown) {
      setStartError(err instanceof Error ? err.message : "Xatolik yuz berdi");
    } finally {
      setStarting(false);
    }
  };

  const startKahootRoom = async (reg: QuizRegionDef, subId: string, qCount: number) => {
    if (!token && !freeProActive) return;
    setStarting(true);
    setStartError(null);
    try {
      const [fc, roomRes] = await Promise.all([
        loadGeoJson(reg.geojson_url),
        apiFetch<{ pin: string; host_token: string }>("/quiz/rooms", token, {
          method: "POST",
          body: JSON.stringify({
            region_id: reg.id,
            subregion_id: subId,
            question_count: qCount,
            time_limit: kahootTimer,
          }),
        }),
      ]);
      const subObj =
        reg.subregions.find((s) => s.id === subId) ||
        reg.subregions[0] || {
          id: "all",
          name_uz: "Barcha hududlar",
          count: reg.count,
          bbox: reg.bbox,
        };

      setActiveKahoot({
        pin: roomRes.pin,
        hostToken: roomRes.host_token,
        region: reg,
        subregion: subObj,
        geojson: fc,
      });
      setSelectedRegion(null);
    } catch (err: unknown) {
      setStartError(err instanceof Error ? err.message : "Xona ochib bo'lmadi");
    } finally {
      setStarting(false);
    }
  };

  const createAssignment = async (reg: QuizRegionDef, subId: string, qCount: number) => {
    if (!token && !freeProActive) return;
    setStarting(true);
    setStartError(null);
    try {
      let deadlineAt: string | null = null;
      if (assignDeadlineHours > 0) {
        deadlineAt = new Date(Date.now() + assignDeadlineHours * 3600 * 1000).toISOString();
      } else if (assignDeadlineHours === -1 && assignCustomDeadline) {
        deadlineAt = new Date(assignCustomDeadline).toISOString();
      }

      const res = await apiFetch<{ assignment: QuizAssignmentSummary }>(
        "/quiz/assignments",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            title: assignTitle.trim() || `${reg.name_uz} — Topshiriq`,
            region_id: reg.id,
            subregion_id: subId,
            answer_mode: assignAnswerMode,
            question_count: qCount,
            time_limit: assignTimer,
            max_attempts: assignMaxAttempts,
            deadline_at: deadlineAt,
          }),
        }
      );

      await refreshAssignments(token);
      setSelectedAssignmentId(res.assignment.id);
      setMainTab("assignments");
      setSelectedRegion(null);
    } catch (err: unknown) {
      setStartError(err instanceof Error ? err.message : "Topshiriq yaratib bo'lmadi");
    } finally {
      setStarting(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-300 flex items-center justify-center">
        Viktorina yuklanmoqda...
      </div>
    );
  }

  if (activeDuel) {
    return (
      <DuelArena
        key={activeDuel.sessionKey}
        token={token}
        region={activeDuel.region}
        subregion={activeDuel.subregion}
        questions={activeDuel.questions}
        geojson={activeDuel.geojson}
        player1Name={activeDuel.p1}
        player2Name={activeDuel.p2}
        onRecordSaved={(regionId, bestScore, bestPlayerName) => {
          setRecords((prev) => ({
            ...prev,
            [regionId]: {
              best_score: bestScore,
              best_player_name: bestPlayerName,
              updated_at: new Date().toISOString(),
            },
          }));
        }}
        onReplay={() =>
          startDuelGame(
            activeDuel.region,
            activeDuel.subregion.id,
            activeDuel.questions.length
          )
        }
        onBackToLobby={() => setActiveDuel(null)}
      />
    );
  }

  if (activeKahoot) {
    return (
      <KahootHost
        pin={activeKahoot.pin}
        hostToken={activeKahoot.hostToken}
        region={activeKahoot.region}
        subregion={activeKahoot.subregion}
        geojson={activeKahoot.geojson}
        onNewGame={() => {
          const r = activeKahoot.region;
          setActiveKahoot(null);
          openRegionModal(r);
        }}
        onBackToLobby={() => setActiveKahoot(null)}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col">
      {/* Dark Smartboard Header */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur px-3 py-3 sm:px-6 sm:py-4 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Xaritaga qaytish</span>
            <span className="sm:hidden">Xarita</span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-2.5 sm:ml-2 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
              <Gamepad2 className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-white tracking-tight truncate">
                Interaktiv Xaritalar Viktorinasi
              </h1>
              <p className="hidden sm:block text-xs text-slate-400">
                Smartboard 1v1 Duel & Sinfxona uchun Kahoot Onlayn Bellashuv
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setMainTab("regions")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                mainTab === "regions"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Yangi o&apos;yin / Topshiriq
            </button>
            <button
              type="button"
              onClick={() => {
                if (isGuest) {
                  router.push("/pro?feature=assignments");
                  return;
                }
                setMainTab("assignments");
                void refreshAssignments();
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                mainTab === "assignments" && !isGuest
                  ? "bg-emerald-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>
                {isGuest
                  ? "Topshiriqlar"
                  : `Mening Topshiriqlarim (${assignments.length})`}
              </span>
              {isGuest && <Lock className="w-3 h-3 text-amber-400" />}
            </button>
          </div>

          <Link
            href="/play"
            target="_blank"
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-emerald-300"
          >
            O&apos;quvchi sahifasi (/play) ↗
          </Link>

          {!isLoggedIn && (
            <>
              {freeProActive ? (
                <ProCountdownBadge remainingSeconds={remainingSeconds} />
              ) : (
                <Link
                  href="/pro"
                  className="flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-300 transition"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Pro versiya</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Kirish</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Content: 9 Regions Grid OR Assignments Manager */}
      <main
        className={`flex-1 w-full mx-auto p-5 sm:p-7 ${
          mainTab === "assignments" && !isGuest ? "max-w-[1440px]" : "max-w-7xl"
        }`}
      >
        {mainTab === "assignments" && !isGuest ? (
          <AssignmentsManager
            token={token}
            assignments={assignments}
            selectedId={selectedAssignmentId}
            onSelectId={setSelectedAssignmentId}
            onRefreshList={() => refreshAssignments(token)}
            onCreateNewClick={() => {
              setMode("assignment");
              setMainTab("regions");
            }}
          />
        ) : (
          <>
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-200">
                Hudud yoki davrni tanlang ({catalog?.regions.length || 9} ta yo&apos;nalish)
              </h2>
            </div>

            {!catalog ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-44 rounded-3xl bg-slate-900 border border-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {catalog.regions.map((reg) => {
                  const rec = records[reg.id];
                  const regionLocked =
                    isGuest && !DEMO_ALLOWED_QUIZ_REGIONS.includes(reg.id);
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => openRegionModal(reg)}
                      className={`group text-left rounded-3xl p-6 transition-all shadow-lg flex flex-col justify-between gap-4 border-2 ${
                        regionLocked
                          ? "bg-slate-900/50 border-slate-800/80 hover:border-amber-500/50 opacity-85"
                          : "bg-slate-900/90 hover:bg-slate-900 border-slate-800 hover:border-indigo-500/80 hover:shadow-indigo-500/10"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-14 h-14 rounded-2xl bg-slate-950 border border-slate-800 group-hover:border-indigo-500/40 flex items-center justify-center shrink-0 transition">
                          <RegionBadgeIcon icon={reg.icon} />
                        </div>
                        <div className="flex items-center gap-1.5">
                          {regionLocked && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-[11px] font-bold text-amber-300">
                              <Lock className="w-3 h-3" />
                              Pro
                            </span>
                          )}
                          <span className="px-3 py-1 rounded-full bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300">
                            {reg.id === "alliances"
                              ? `${reg.subregions.length} bo'lim • ${reg.count} topishmoq`
                              : `${reg.count} ta hudud`}
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="text-xl font-black text-white group-hover:text-indigo-300 transition">
                          {reg.name_uz}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                          {reg.description_uz}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                        {isGuest ? (
                          regionLocked ? (
                            <span className="flex items-center gap-1.5 text-amber-300/90 font-semibold">
                              <Crown className="w-3.5 h-3.5 text-amber-400" />
                              Pro versiyada ochiq
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 text-emerald-300 font-bold">
                              <Swords className="w-3.5 h-3.5" />
                              Bepul sinov • 1v1 (5 savol)
                            </span>
                          )
                        ) : (
                          <span className="flex items-center gap-1.5 text-amber-300 font-bold">
                            <Trophy className="w-4 h-4 text-amber-400" />
                            {rec
                              ? `Rekord: ${rec.best_score} ball (${rec.best_player_name})`
                              : "1v1 Rekord: Hali yo'q"}
                          </span>
                        )}
                        <span
                          className={`font-bold group-hover:translate-x-0.5 transition ${
                            regionLocked ? "text-amber-300" : "text-indigo-400"
                          }`}
                        >
                          {regionLocked ? "Pro →" : "Boshlash →"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Game Settings Modal */}
      {selectedRegion && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl">
            <div className="sticky top-0 z-10 bg-slate-900 flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <RegionBadgeIcon icon={selectedRegion.icon} />
                <div>
                  <h3 className="text-xl font-black text-white">{selectedRegion.name_uz}</h3>
                  <p className="text-xs text-slate-400">O&apos;yin sozlamalarini tanlang</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRegion(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {startError && (
                <div className="p-3 rounded-xl bg-red-950/70 border border-red-600/60 text-xs text-red-200">
                  {startError}
                </div>
              )}

              {/* 1. Game Mode Toggle */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  1. Rejimni tanlang
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode("duel")}
                    className={`p-3.5 rounded-2xl border-2 text-left transition ${
                      mode === "duel"
                        ? "bg-blue-600/15 border-blue-500 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Swords className="w-5 h-5 text-blue-400 mb-1.5" />
                    <div className="font-bold text-sm">1v1 Duel</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Doskada 2 o&apos;quvchi bellashuvi
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isGuest) {
                        router.push("/pro?feature=kahoot");
                        return;
                      }
                      setMode("kahoot");
                    }}
                    className={`p-3.5 rounded-2xl border-2 text-left transition relative ${
                      mode === "kahoot" && !isGuest
                        ? "bg-indigo-600/15 border-indigo-500 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <Users className="w-5 h-5 text-indigo-400" />
                      {isGuest && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-300">
                          <Lock className="w-2.5 h-2.5" />
                          Pro
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-sm">Jonli Kahoot</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Sinfda PIN-kod bilan real vaqtda
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isGuest) {
                        router.push("/pro?feature=assignments");
                        return;
                      }
                      setMode("assignment");
                    }}
                    className={`p-3.5 rounded-2xl border-2 text-left transition relative ${
                      mode === "assignment" && !isGuest
                        ? "bg-emerald-600/15 border-emerald-500 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <ClipboardList className="w-5 h-5 text-emerald-400" />
                      {isGuest && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-300">
                          <Lock className="w-2.5 h-2.5" />
                          Pro
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-sm">Topshiriq (Link)</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Uyga vazifa — link orqali yechiladi
                    </div>
                  </button>
                </div>
              </div>

              {/* 2. Sub-region */}
              {selectedRegion.subregions.length > 1 && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                    2. Kichik mintaqa / Davr
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {selectedRegion.subregions.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setSubregionId(sub.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                          subregionId === sub.id
                            ? "bg-indigo-600 border-indigo-500 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        {sub.name_uz} ({sub.count})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Question Count */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  {selectedRegion.subregions.length > 1 ? "3." : "2."} Savollar soni
                </label>
                <div className="flex flex-wrap gap-2">
                  {(isGuest
                    ? [
                        ...Array.from(
                          new Set([DEMO_QUIZ_QUESTION_LIMIT, ...selectedRegion.question_presets])
                        ).sort((a, b) => a - b),
                        0,
                      ]
                    : [...selectedRegion.question_presets, 0]
                  ).map((cnt) => {
                    const countLocked = isGuest && cnt !== DEMO_QUIZ_QUESTION_LIMIT;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => {
                          if (countLocked) {
                            router.push("/pro?feature=quiz_duel");
                            return;
                          }
                          setQuestionCount(cnt);
                        }}
                        className={`px-4 py-2 rounded-xl text-sm font-bold border transition inline-flex items-center gap-1.5 ${
                          questionCount === cnt && !countLocked
                            ? "bg-emerald-600 border-emerald-500 text-white"
                            : countLocked
                            ? "bg-slate-950/70 border-slate-800 text-slate-500 hover:border-amber-500/50"
                            : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        <span>
                          {cnt === 0
                            ? "Barchasi"
                            : isGuest && cnt === DEMO_QUIZ_QUESTION_LIMIT
                            ? `${cnt} ta (Demo)`
                            : `${cnt} ta`}
                        </span>
                        {countLocked && <Lock className="w-3 h-3 text-amber-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mode-specific inputs */}
              {mode === "duel" ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1">
                      1-O&apos;yinchi ismi (ixtiyoriy)
                    </label>
                    <input
                      type="text"
                      value={player1Name}
                      onChange={(e) => setPlayer1Name(e.target.value)}
                      placeholder="1-O'yinchi"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1">
                      2-O&apos;yinchi ismi (ixtiyoriy)
                    </label>
                    <input
                      type="text"
                      value={player2Name}
                      onChange={(e) => setPlayer2Name(e.target.value)}
                      placeholder="2-O'yinchi"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              ) : mode === "kahoot" ? (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Har bir savol uchun taymer
                  </label>
                  <div className="flex gap-2">
                    {[15, 20, 30].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setKahootTimer(sec)}
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold border transition ${
                          kahootTimer === sec
                            ? "bg-amber-600 border-amber-500 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-300"
                        }`}
                      >
                        <Clock className="w-4 h-4" />
                        <span>{sec} soniya</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4 pt-1 border-t border-slate-800">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      Topshiriq nomi
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={assignTitle}
                      onChange={(e) => setAssignTitle(e.target.value)}
                      placeholder="Masalan: 8-A sinf — O'zbekiston viloyatlari"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      Javob berish usuli
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setAssignAnswerMode("markers")}
                        className={`p-3 rounded-xl border text-left transition ${
                          assignAnswerMode === "markers"
                            ? "bg-indigo-600/20 border-indigo-500 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-400"
                        }`}
                      >
                        <div className="font-bold text-xs">4 ta nuqta (A / B / C / D)</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Xaritadagi 4 ta belgidan to&apos;g&apos;risini tanlaydi
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignAnswerMode("map_click")}
                        className={`flex flex-col p-3 rounded-xl border text-left transition ${
                          assignAnswerMode === "map_click"
                            ? "bg-emerald-600/20 border-emerald-500 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-400"
                        }`}
                      >
                        <div className="font-bold text-xs flex items-center gap-1">
                          <MousePointerClick className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Xaritadan bosish</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          To&apos;g&apos;ridan-to&apos;g&apos;ri hudud ustiga bosib topadi
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                        Savol taymeri
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { val: 0, label: "Vaqtsiz" },
                          { val: 15, label: "15s" },
                          { val: 20, label: "20s" },
                          { val: 30, label: "30s" },
                        ].map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => setAssignTimer(opt.val)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                              assignTimer === opt.val
                                ? "bg-amber-600 border-amber-500 text-white"
                                : "bg-slate-950 border-slate-800 text-slate-300"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                        Urinishlar soni
                      </label>
                      <div className="flex gap-2">
                        {[
                          { val: 1, label: "1 marta" },
                          { val: 0, label: "Cheksiz" },
                        ].map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => setAssignMaxAttempts(opt.val)}
                            className={`flex-1 px-3 py-1.5 rounded-xl text-xs font-bold border ${
                              assignMaxAttempts === opt.val
                                ? "bg-indigo-600 border-indigo-500 text-white"
                                : "bg-slate-950 border-slate-800 text-slate-300"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      Topshirish muddati (Deadline)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { val: 0, label: "Muddatsiz" },
                        { val: 24, label: "24 soat" },
                        { val: 72, label: "3 kun" },
                        { val: 168, label: "7 kun" },
                        { val: -1, label: "Aniq sana" },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setAssignDeadlineHours(opt.val)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                            assignDeadlineHours === opt.val
                              ? "bg-emerald-600 border-emerald-500 text-white"
                              : "bg-slate-950 border-slate-800 text-slate-300"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {assignDeadlineHours === -1 && (
                      <input
                        type="datetime-local"
                        value={assignCustomDeadline}
                        onChange={(e) => setAssignCustomDeadline(e.target.value)}
                        className="mt-2 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={starting}
                onClick={() => {
                  if (mode === "duel") {
                    void startDuelGame(selectedRegion, subregionId, questionCount);
                  } else if (mode === "kahoot") {
                    void startKahootRoom(selectedRegion, subregionId, questionCount);
                  } else {
                    void createAssignment(selectedRegion, subregionId, questionCount);
                  }
                }}
                className={`w-full py-3.5 rounded-2xl disabled:opacity-50 text-white font-black text-base shadow-xl transition ${
                  mode === "assignment"
                    ? "bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/25"
                    : "bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/25"
                }`}
              >
                {starting
                  ? "Yuklanmoqda..."
                  : mode === "duel"
                  ? "1v1 Bellashuvni Boshlash"
                  : mode === "kahoot"
                  ? "Onlayn Xona Yaratish (PIN olish)"
                  : "Topshiriq Linkini Yaratish"}
              </button>
            </div>
          </div>
        </div>
      )}

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}
