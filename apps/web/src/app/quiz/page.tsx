"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Clock,
  Compass,
  Gamepad2,
  Globe2,
  History,
  MapPin,
  Swords,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { LoginGate } from "@/components/LoginGate";
import { DuelArena } from "@/components/quiz/DuelArena";
import { KahootHost } from "@/components/quiz/KahootHost";
import { apiFetch, type AuthUser } from "@/lib/api";
import type {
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
  const [authChecked, setAuthChecked] = useState(false);

  const [catalog, setCatalog] = useState<QuizCatalog | null>(null);
  const [records, setRecords] = useState<Record<string, QuizRecordEntry>>({});
  const [geojsonCache, setGeojsonCache] = useState<Record<string, GeoJSON.FeatureCollection>>({});

  // Setup Modal State
  const [selectedRegion, setSelectedRegion] = useState<QuizRegionDef | null>(null);
  const [mode, setMode] = useState<"duel" | "kahoot">("duel");
  const [subregionId, setSubregionId] = useState<string>("all");
  const [questionCount, setQuestionCount] = useState<number>(10); // 0 = all
  const [player1Name, setPlayer1Name] = useState("1-O'yinchi");
  const [player2Name, setPlayer2Name] = useState("2-O'yinchi");
  const [kahootTimer, setKahootTimer] = useState<number>(20);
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

  useEffect(() => {
    if (!token) return;
    fetch("/quiz/catalog.json")
      .then((r) => r.json())
      .then((cat: QuizCatalog) => setCatalog(cat))
      .catch(() => {});

    apiFetch<{ records: Record<string, QuizRecordEntry> }>("/quiz/records", token)
      .then((res) => setRecords(res.records || {}))
      .catch(() => {});
  }, [token]);

  const loadGeoJson = async (url: string): Promise<GeoJSON.FeatureCollection> => {
    if (geojsonCache[url]) return geojsonCache[url];
    const res = await fetch(url);
    const fc = (await res.json()) as GeoJSON.FeatureCollection;
    setGeojsonCache((prev) => ({ ...prev, [url]: fc }));
    return fc;
  };

  const openRegionModal = (reg: QuizRegionDef) => {
    setSelectedRegion(reg);
    const defaultSub = reg.subregions[0]?.id || "all";
    setSubregionId(defaultSub);
    setQuestionCount(reg.id === "uzbekistan" ? 10 : reg.question_presets[0] || 10);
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
        if (reg.id === "world") return it.region !== "uzbekistan" && it.region !== "historical";
        if (it.region !== reg.id) return false;
        if (subObj.id !== "all" && it.subregion !== subObj.id) return false;
        return true;
      });

      const picked = shuffle(pool).slice(
        0,
        qCount === 0 ? pool.length : Math.min(qCount, pool.length)
      );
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
    if (!token) return;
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

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
        Viktorina yuklanmoqda...
      </div>
    );
  }

  if (!token || !user) {
    return <LoginGate />;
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Dark Smartboard Header */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Xaritaga qaytish</span>
          </Link>
          <div className="flex items-center gap-2.5 ml-2">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <Gamepad2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white tracking-tight">
                Interaktiv Xaritalar Viktorinasi
              </h1>
              <p className="text-xs text-slate-400">
                Smartboard 1v1 Duel & Sinfxona uchun Kahoot Onlayn Bellashuv
              </p>
            </div>
          </div>
        </div>

        <Link
          href="/play"
          target="_blank"
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-emerald-300"
        >
          O&apos;quvchi kirish sahifasi (/play) ↗
        </Link>
      </header>

      {/* 9 Regions Lobby Grid */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 sm:p-8">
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
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => openRegionModal(reg)}
                  className="group text-left bg-slate-900/90 hover:bg-slate-900 border-2 border-slate-800 hover:border-indigo-500/80 rounded-3xl p-6 transition-all shadow-lg hover:shadow-indigo-500/10 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-slate-950 border border-slate-800 group-hover:border-indigo-500/40 flex items-center justify-center shrink-0 transition">
                      <RegionBadgeIcon icon={reg.icon} />
                    </div>
                    <span className="px-3 py-1 rounded-full bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300">
                      {reg.count} ta hudud
                    </span>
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
                    <span className="flex items-center gap-1.5 text-amber-300 font-bold">
                      <Trophy className="w-4 h-4 text-amber-400" />
                      {rec
                        ? `Rekord: ${rec.best_score} ball (${rec.best_player_name})`
                        : "1v1 Rekord: Hali yo'q"}
                    </span>
                    <span className="text-indigo-400 font-bold group-hover:translate-x-0.5 transition">
                      Boshlash →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Game Settings Modal */}
      {selectedRegion && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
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
                  1. O&apos;yin rejimi
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setMode("duel")}
                    className={`p-4 rounded-2xl border-2 text-left transition ${
                      mode === "duel"
                        ? "bg-blue-600/15 border-blue-500 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Swords className="w-6 h-6 text-blue-400 mb-2" />
                    <div className="font-bold text-sm">1v1 Duel (Smartboard)</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Bitta ekranda ikki o&apos;quvchi bellashuvi
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode("kahoot")}
                    className={`p-4 rounded-2xl border-2 text-left transition ${
                      mode === "kahoot"
                        ? "bg-indigo-600/15 border-indigo-500 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Users className="w-6 h-6 text-indigo-400 mb-2" />
                    <div className="font-bold text-sm">Onlayn Viktorina (Kahoot)</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      O&apos;quvchilar telefonlardan PIN-kod bilan qatnashadi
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
                  {[...selectedRegion.question_presets, 0].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setQuestionCount(cnt)}
                      className={`px-4 py-2 rounded-xl text-sm font-bold border transition ${
                        questionCount === cnt
                          ? "bg-emerald-600 border-emerald-500 text-white"
                          : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {cnt === 0 ? "Barchasi" : `${cnt} ta`}
                    </button>
                  ))}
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
              ) : (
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
              )}

              <button
                type="button"
                disabled={starting}
                onClick={() => {
                  if (mode === "duel") {
                    void startDuelGame(selectedRegion, subregionId, questionCount);
                  } else {
                    void startKahootRoom(selectedRegion, subregionId, questionCount);
                  }
                }}
                className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-black text-base shadow-xl shadow-indigo-600/25 transition"
              >
                {starting
                  ? "Yuklanmoqda..."
                  : mode === "duel"
                  ? "1v1 Bellashuvni Boshlash"
                  : "Onlayn Xona Yaratish (PIN olish)"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
