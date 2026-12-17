"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE, type PlatformAccessState } from "@/lib/api";
import { useAtlasStore } from "@/store/useAtlasStore";

let inFlightAccessPromise: Promise<PlatformAccessState | null> | null = null;

export async function fetchPlatformAccess(): Promise<PlatformAccessState | null> {
  if (inFlightAccessPromise) return inFlightAccessPromise;
  inFlightAccessPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/platform/access`, {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as PlatformAccessState;
      useAtlasStore.getState().setProAccess(data);
      return data;
    } catch {
      return null;
    } finally {
      inFlightAccessPromise = null;
    }
  })();
  return inFlightAccessPromise;
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  compact: string;
  long: string;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

export function formatCountdown(
  totalSeconds: number,
  lang: "uz" | "en" = "uz"
): CountdownParts {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const dayUnit = lang === "uz" ? "k" : "d";
  const compact =
    days > 0
      ? `${days}${dayUnit} ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
      : `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  const long =
    lang === "uz"
      ? `${days} kun ${pad2(hours)} soat ${pad2(minutes)} daq ${pad2(seconds)} son`
      : `${days}d ${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;

  return { days, hours, minutes, seconds, compact, long };
}

function computeRemainingSeconds(
  proAccess: PlatformAccessState | null,
  clockOffsetMs: number
): number {
  if (!proAccess || !proAccess.free_pro_enabled || !proAccess.free_pro_until) {
    return 0;
  }
  const untilMs = Date.parse(proAccess.free_pro_until);
  if (!Number.isFinite(untilMs)) {
    return Math.max(0, proAccess.remaining_seconds || 0);
  }
  const serverNowMs = Date.now() + clockOffsetMs;
  return Math.max(0, Math.floor((untilMs - serverNowMs) / 1000));
}

export function useProAccess(autoFetch = true) {
  const proAccess = useAtlasStore((s) => s.proAccess);
  const proAccessLoaded = useAtlasStore((s) => s.proAccessLoaded);
  const proClockOffsetMs = useAtlasStore((s) => s.proClockOffsetMs);
  const lang = useAtlasStore((s) => s.lang);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    computeRemainingSeconds(proAccess, proClockOffsetMs)
  );
  const prevRemainingRef = useRef<number>(remainingSeconds);

  const refreshProAccess = useCallback(() => {
    return fetchPlatformAccess();
  }, []);

  useEffect(() => {
    if (autoFetch && !proAccessLoaded) {
      void fetchPlatformAccess();
    }
  }, [autoFetch, proAccessLoaded]);

  useEffect(() => {
    const sync = () => {
      const next = computeRemainingSeconds(proAccess, proClockOffsetMs);
      setRemainingSeconds(next);
      if (prevRemainingRef.current > 0 && next === 0) {
        void fetchPlatformAccess();
      }
      prevRemainingRef.current = next;
    };
    sync();

    if (!proAccess?.free_pro_enabled || !proAccess?.free_pro_until) {
      return;
    }
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [proAccess, proClockOffsetMs]);

  const freeProActive = Boolean(proAccess?.free_pro_enabled && remainingSeconds > 0);
  const countdown = formatCountdown(remainingSeconds, lang);

  return {
    proAccess,
    proAccessLoaded,
    freeProActive,
    remainingSeconds,
    countdown,
    refreshProAccess,
  };
}
