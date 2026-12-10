"use client";

import React, { useState } from "react";
import { Globe2, Lock, Moon, ShieldCheck, Sun } from "lucide-react";
import { apiFetch, type AuthUser } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAtlasStore } from "@/store/useAtlasStore";

export function LoginGate() {
  const { lang, theme, setLang, toggleTheme, setAuth } = useAtlasStore();
  const [email, setEmail] = useState("admin@chronoatlas.org");
  const [password, setPassword] = useState("ChronoAdmin2026!");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ access_token: string; user: AuthUser }>(
        "/auth/login",
        null,
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        }
      );
      window.localStorage.setItem("chronoatlas_token", res.access_token);
      setAuth(res.access_token, res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between relative overflow-hidden transition-colors">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(37,99,235,0.12),transparent_50%),radial-gradient(circle_at_80%_75%,rgba(217,119,6,0.10),transparent_45%)] pointer-events-none" />

      <header className="relative z-10 flex items-center justify-between px-8 py-5 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/60 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Globe2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-bold text-lg tracking-tight">{t(lang, "appTitle")}</span>
              <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-medium">
                {t(lang, "closedBadge")}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, "appSubtitle")}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "light" ? t(lang, "themeDark") : t(lang, "themeLight")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
          >
            {theme === "light" ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span>{t(lang, "themeLight")}</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-blue-400" />
                <span>{t(lang, "themeDark")}</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setLang("uz")}
              className={`px-3 py-1 text-xs font-medium rounded-md transition ${
                lang === "uz"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              O&apos;zbek
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-3 py-1 text-xs font-medium rounded-md transition ${
                lang === "en"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              English
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-7 shadow-xl">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <Lock className="w-4 h-4" />
            <span>{t(lang, "closedBadge")}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-1.5">
            {t(lang, "loginTitle")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">{t(lang, "loginDesc")}</p>

          {error && (
            <div className="mb-4 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-700/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t(lang, "emailLabel")}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t(lang, "passwordLabel")}
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 py-2.5 text-sm font-semibold text-white transition shadow-lg shadow-blue-600/20"
            >
              {loading ? "..." : t(lang, "signInBtn")}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                {lang === "uz"
                  ? "Boshlang'ich sinov akkauntlari:"
                  : "Pre-seeded Research Credentials:"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@chronoatlas.org");
                  setPassword("ChronoAdmin2026!");
                }}
                className="text-xs px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition"
              >
                {t(lang, "demoAdminBtn")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail("researcher@chronoatlas.org");
                  setPassword("Research2026!");
                }}
                className="text-xs px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition"
              >
                {t(lang, "demoResearcherBtn")}
              </button>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-8 py-4 border-t border-slate-200 dark:border-slate-900 text-xs text-slate-500 flex justify-between bg-white/70 dark:bg-transparent">
        <span>ChronoAtlas GIS Engine • PostGIS + MapLibre 2D/3D Vector</span>
        <span>3400 BCE – 2026 CE (Cliopatria + JDN Indexing)</span>
      </footer>
    </div>
  );
}
