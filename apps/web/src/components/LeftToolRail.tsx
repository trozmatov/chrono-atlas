"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Crown,
  Gamepad2,
  Handshake,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Moon,
  ShieldAlert,
  Sun,
  Swords,
  TrendingUp,
} from "lucide-react";
import { t } from "@/lib/i18n";
import type { Language } from "@/lib/jdn";
import type { ThemeMode } from "@/store/useAtlasStore";

interface LeftToolRailProps {
  lang: Language;
  theme: ThemeMode;
  isGuest: boolean;
  isLoggedIn?: boolean;
  userRole?: string;
  userName?: string;
  activeLayerCount: number;
  layersOpen: boolean;
  battlesOpen: boolean;
  alliancesOpen: boolean;
  gdpOpen: boolean;
  onToggleLayers: () => void;
  onToggleBattles: () => void;
  onToggleAlliances: () => void;
  onToggleGdp: () => void;
  onOpenWorkspace: () => void;
  onOpenAdmin: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
}

interface RailTooltipProps {
  label: string;
  children: React.ReactNode;
}

function RailTooltip({ label, children }: RailTooltipProps) {
  return (
    <div className="relative group flex items-center justify-center">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-full ml-2.5 whitespace-nowrap rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg border border-slate-700/60 opacity-0 group-hover:opacity-100 transition-opacity z-50"
      >
        {label}
      </span>
    </div>
  );
}

export function LeftToolRail({
  lang,
  theme,
  isGuest,
  isLoggedIn,
  userRole,
  userName,
  activeLayerCount,
  layersOpen,
  battlesOpen,
  alliancesOpen,
  gdpOpen,
  onToggleLayers,
  onToggleBattles,
  onToggleAlliances,
  onToggleGdp,
  onOpenWorkspace,
  onOpenAdmin,
  onToggleTheme,
  onToggleLang,
  onOpenLogin,
  onLogout,
}: LeftToolRailProps) {
  const isUz = lang === "uz";
  const loggedIn = isLoggedIn ?? !isGuest;
  const canAdmin = loggedIn && (userRole === "admin" || userRole === "curator");

  return (
    <aside className="hidden md:flex w-14 shrink-0 bg-white/95 dark:bg-slate-900/95 border-r border-slate-200 dark:border-slate-800 flex-col items-center py-2.5 justify-between z-30 select-none">
      {/* Top Section: Feature Modules */}
      <div className="flex flex-col items-center gap-2">
        <RailTooltip label={t(lang, "layersTitle")}>
          <button
            type="button"
            onClick={onToggleLayers}
            aria-label={t(lang, "layersTitle")}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition ${
              layersOpen
                ? "bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/30"
                : "bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
            }`}
          >
            <Layers className="w-[18px] h-[18px]" />
            {activeLayerCount > 0 && (
              <span
                className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center shadow ${
                  layersOpen
                    ? "bg-white text-blue-600"
                    : "bg-blue-600 text-white"
                }`}
              >
                {activeLayerCount}
              </span>
            )}
          </button>
        </RailTooltip>

        <RailTooltip label={isUz ? "Janglar va yurishlar" : "Battles & Campaigns"}>
          <button
            type="button"
            onClick={onToggleBattles}
            aria-label={isUz ? "Janglar va yurishlar" : "Battles & Campaigns"}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition ${
              battlesOpen && !isGuest
                ? "bg-red-600 text-white shadow-sm ring-2 ring-red-500/30"
                : "bg-slate-100 dark:bg-slate-800/80 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            }`}
          >
            <Swords className="w-[18px] h-[18px]" />
            {isGuest && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-100 dark:bg-amber-950 border border-amber-400 flex items-center justify-center">
                <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
              </span>
            )}
          </button>
        </RailTooltip>

        <RailTooltip label={isUz ? "Ittifoqlar" : "Alliances"}>
          <button
            type="button"
            onClick={onToggleAlliances}
            aria-label={isUz ? "Ittifoqlar" : "Alliances"}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition ${
              alliancesOpen && !isGuest
                ? "bg-sky-600 text-white shadow-sm ring-2 ring-sky-500/30"
                : "bg-slate-100 dark:bg-slate-800/80 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40"
            }`}
          >
            <Handshake className="w-[18px] h-[18px]" />
            {isGuest && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-100 dark:bg-amber-950 border border-amber-400 flex items-center justify-center">
                <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
              </span>
            )}
          </button>
        </RailTooltip>

        <RailTooltip label={isUz ? "Iqtisodiyot (YaIM)" : "Economy (GDP)"}>
          <button
            type="button"
            onClick={onToggleGdp}
            aria-label={isUz ? "Iqtisodiyot (YaIM)" : "Economy (GDP)"}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition ${
              gdpOpen && !isGuest
                ? "bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/30"
                : "bg-slate-100 dark:bg-slate-800/80 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
            }`}
          >
            <TrendingUp className="w-[18px] h-[18px]" />
            {isGuest && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-100 dark:bg-amber-950 border border-amber-400 flex items-center justify-center">
                <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
              </span>
            )}
          </button>
        </RailTooltip>

        <RailTooltip label={t(lang, "quizBtn")}>
          <Link
            href="/quiz"
            aria-label={t(lang, "quizBtn")}
            className="w-10 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center justify-center transition"
          >
            <Gamepad2 className="w-[18px] h-[18px]" />
          </Link>
        </RailTooltip>

        <RailTooltip label={t(lang, "workspaceBtn")}>
          <button
            type="button"
            onClick={onOpenWorkspace}
            aria-label={t(lang, "workspaceBtn")}
            className="relative w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center transition"
          >
            <Bookmark className="w-[18px] h-[18px]" />
            {isGuest && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-100 dark:bg-amber-950 border border-amber-400 flex items-center justify-center">
                <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
              </span>
            )}
          </button>
        </RailTooltip>

        {canAdmin && (
          <RailTooltip label={t(lang, "adminBtn")}>
            <button
              type="button"
              onClick={onOpenAdmin}
              aria-label={t(lang, "adminBtn")}
              className="w-10 h-10 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-600/35 text-emerald-700 dark:text-emerald-300 flex items-center justify-center transition"
            >
              <ShieldAlert className="w-[18px] h-[18px]" />
            </button>
          </RailTooltip>
        )}
      </div>

      {/* Bottom Section: System & Account Controls */}
      <div className="flex flex-col items-center gap-2">
        <div className="w-7 h-px bg-slate-200 dark:bg-slate-800 mb-0.5" />

        <RailTooltip
          label={theme === "light" ? t(lang, "themeDark") : t(lang, "themeLight")}
        >
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === "light" ? t(lang, "themeDark") : t(lang, "themeLight")
            }
            className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center transition"
          >
            {theme === "light" ? (
              <Sun className="w-[18px] h-[18px] text-amber-500" />
            ) : (
              <Moon className="w-[18px] h-[18px] text-blue-400" />
            )}
          </button>
        </RailTooltip>

        <RailTooltip label="O'zbekcha / English">
          <button
            type="button"
            onClick={onToggleLang}
            aria-label="Toggle Language"
            className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-black tracking-wide text-slate-800 dark:text-slate-100 flex items-center justify-center transition"
          >
            {lang.toUpperCase()}
          </button>
        </RailTooltip>

        {!loggedIn ? (
          <>
            {isGuest && (
              <RailTooltip label={isUz ? "Pro versiya" : "Upgrade to Pro"}>
                <Link
                  href="/pro"
                  aria-label={isUz ? "Pro versiya" : "Upgrade to Pro"}
                  className="w-10 h-10 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-600 dark:text-amber-300 flex items-center justify-center transition"
                >
                  <Crown className="w-[18px] h-[18px]" />
                </Link>
              </RailTooltip>
            )}
            <RailTooltip label={isUz ? "Tizimga kirish" : "Sign In"}>
              <button
                type="button"
                onClick={onOpenLogin}
                aria-label={isUz ? "Tizimga kirish" : "Sign In"}
                className="w-10 h-10 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-sm flex items-center justify-center transition"
              >
                <LogIn className="w-[18px] h-[18px]" />
              </button>
            </RailTooltip>
          </>
        ) : (
          <RailTooltip
            label={
              userName ? `${userName} • ${t(lang, "logout")}` : t(lang, "logout")
            }
          >
            <button
              type="button"
              onClick={onLogout}
              aria-label={t(lang, "logout")}
              className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-red-100 dark:hover:bg-red-950/60 text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-300 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center transition"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </RailTooltip>
        )}
      </div>
    </aside>
  );
}

export function MobileBottomNav({
  lang,
  theme,
  isGuest,
  isLoggedIn,
  userRole,
  userName,
  activeLayerCount,
  layersOpen,
  battlesOpen,
  alliancesOpen,
  gdpOpen,
  onToggleLayers,
  onToggleBattles,
  onToggleAlliances,
  onToggleGdp,
  onOpenWorkspace,
  onOpenAdmin,
  onToggleTheme,
  onToggleLang,
  onOpenLogin,
  onLogout,
}: LeftToolRailProps) {
  const isUz = lang === "uz";
  const loggedIn = isLoggedIn ?? !isGuest;
  const canAdmin = loggedIn && (userRole === "admin" || userRole === "curator");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <nav className="flex md:hidden shrink-0 bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 px-1.5 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] items-center justify-around z-30 relative select-none">
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          onToggleLayers();
        }}
        className={`relative flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-xl transition ${
          layersOpen
            ? "bg-blue-600/12 text-blue-600 dark:text-blue-400"
            : "text-slate-600 dark:text-slate-300"
        }`}
      >
        <div className="relative">
          <Layers className="w-[18px] h-[18px]" />
          {activeLayerCount > 0 && (
            <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center">
              {activeLayerCount}
            </span>
          )}
        </div>
        <span className="text-[10px] font-semibold leading-none">
          {isUz ? "Qatlam" : "Layers"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          onToggleBattles();
        }}
        className={`relative flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-xl transition ${
          battlesOpen && !isGuest
            ? "bg-red-600/12 text-red-600 dark:text-red-400"
            : "text-slate-600 dark:text-slate-300"
        }`}
      >
        <div className="relative">
          <Swords className="w-[18px] h-[18px] text-red-500 dark:text-red-400" />
          {isGuest && (
            <Lock className="w-2.5 h-2.5 text-amber-500 absolute -top-1 -right-1.5" />
          )}
        </div>
        <span className="text-[10px] font-semibold leading-none">
          {isUz ? "Janglar" : "Battles"}
        </span>
      </button>

      <Link
        href="/quiz"
        onClick={() => setMenuOpen(false)}
        className="flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-xl bg-indigo-600 text-white shadow-sm"
      >
        <Gamepad2 className="w-[18px] h-[18px]" />
        <span className="text-[10px] font-bold leading-none">
          {t(lang, "quizBtn")}
        </span>
      </Link>

      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          onOpenWorkspace();
        }}
        className="relative flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-xl text-slate-600 dark:text-slate-300"
      >
        <div className="relative">
          <Bookmark className="w-[18px] h-[18px] text-blue-600 dark:text-blue-400" />
          {isGuest && (
            <Lock className="w-2.5 h-2.5 text-amber-500 absolute -top-1 -right-1.5" />
          )}
        </div>
        <span className="text-[10px] font-semibold leading-none">
          {isUz ? "Kabinet" : "Desk"}
        </span>
      </button>

      <div ref={menuWrapRef} className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((m) => !m)}
          className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-xl transition ${
            menuOpen
              ? "bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-white"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <Menu className="w-[18px] h-[18px]" />
          <span className="text-[10px] font-semibold leading-none">
            {isUz ? "Menyu" : "More"}
          </span>
        </button>

        {menuOpen && (
          <div className="absolute bottom-full right-0 mb-2 w-56 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-300/90 dark:border-slate-700 shadow-2xl p-2 space-y-1 z-50">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onToggleAlliances();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold ${
                alliancesOpen && !isGuest
                  ? "bg-sky-600/15 text-sky-700 dark:text-sky-300"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100"
              }`}
            >
              <span className="flex items-center gap-2">
                <Handshake className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>{isUz ? "Ittifoqlar" : "Alliances"}</span>
              </span>
              {isGuest && <Lock className="w-3 h-3 text-amber-500" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onToggleGdp();
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold ${
                gdpOpen && !isGuest
                  ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
                  : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100"
              }`}
            >
              <span className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{isUz ? "Iqtisodiyot (YaIM)" : "Economy (GDP)"}</span>
              </span>
              {isGuest && <Lock className="w-3 h-3 text-amber-500" />}
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleTheme();
                setMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <span className="flex items-center gap-2">
                {theme === "light" ? (
                  <Moon className="w-4 h-4 text-blue-500" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400" />
                )}
                <span>
                  {theme === "light" ? t(lang, "themeDark") : t(lang, "themeLight")}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleLang();
                setMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <span>{isUz ? "Tilni almashtirish" : "Switch Language"}</span>
              <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                {lang.toUpperCase()}
              </span>
            </button>

            {canAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAdmin();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-600/10 hover:bg-emerald-600/20 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{t(lang, "adminBtn")}</span>
              </button>
            )}

            <div className="h-px bg-slate-200 dark:bg-slate-800 my-1" />

            {!loggedIn ? (
              <div className="flex gap-1.5 pt-0.5">
                {isGuest && (
                  <Link
                    href="/pro"
                    onClick={() => setMenuOpen(false)}
                    className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs font-bold text-amber-700 dark:text-amber-300"
                  >
                    <Crown className="w-3.5 h-3.5" />
                    <span>Pro</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenLogin();
                  }}
                  className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isUz ? "Kirish" : "Sign In"}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-600 dark:text-red-300"
              >
                <span className="truncate">{userName || t(lang, "logout")}</span>
                <LogOut className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
