"use client";

import React from "react";
import Link from "next/link";
import {
  Bookmark,
  Crown,
  Gamepad2,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Moon,
  ShieldAlert,
  Sun,
  Swords,
} from "lucide-react";
import { t } from "@/lib/i18n";
import type { Language } from "@/lib/jdn";
import type { ThemeMode } from "@/store/useAtlasStore";

interface LeftToolRailProps {
  lang: Language;
  theme: ThemeMode;
  isGuest: boolean;
  userRole?: string;
  userName?: string;
  activeLayerCount: number;
  layersOpen: boolean;
  battlesOpen: boolean;
  onToggleLayers: () => void;
  onToggleBattles: () => void;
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
  userRole,
  userName,
  activeLayerCount,
  layersOpen,
  battlesOpen,
  onToggleLayers,
  onToggleBattles,
  onOpenWorkspace,
  onOpenAdmin,
  onToggleTheme,
  onToggleLang,
  onOpenLogin,
  onLogout,
}: LeftToolRailProps) {
  const isUz = lang === "uz";
  const canAdmin = !isGuest && (userRole === "admin" || userRole === "curator");

  return (
    <aside className="w-14 shrink-0 bg-white/95 dark:bg-slate-900/95 border-r border-slate-200 dark:border-slate-800 flex flex-col items-center py-2.5 justify-between z-30 select-none">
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

        {isGuest ? (
          <>
            <RailTooltip label={isUz ? "Pro versiya" : "Upgrade to Pro"}>
              <Link
                href="/pro"
                aria-label={isUz ? "Pro versiya" : "Upgrade to Pro"}
                className="w-10 h-10 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-600 dark:text-amber-300 flex items-center justify-center transition"
              >
                <Crown className="w-[18px] h-[18px]" />
              </Link>
            </RailTooltip>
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
