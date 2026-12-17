"use client";

import React from "react";
import Link from "next/link";
import { Clock, Crown } from "lucide-react";
import { formatCountdown } from "@/hooks/useProAccess";
import { useAtlasStore } from "@/store/useAtlasStore";

interface ProCountdownBadgeProps {
  remainingSeconds: number;
  compact?: boolean;
  className?: string;
}

export function ProCountdownBadge({
  remainingSeconds,
  compact = false,
  className = "",
}: ProCountdownBadgeProps) {
  const lang = useAtlasStore((s) => s.lang);
  const parts = formatCountdown(remainingSeconds, lang);

  return (
    <Link
      href="/pro"
      title={
        lang === "uz"
          ? "Bepul Pro kirish muddati tugashigacha qolgan vaqt"
          : "Time remaining in free Pro access"
      }
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap transition ${className}`}
    >
      <Crown className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300 shrink-0" />
      <span>{compact ? "Pro" : lang === "uz" ? "Pro ochiq" : "Pro Open"}</span>
      <span className="text-emerald-600/60 dark:text-emerald-400/50">·</span>
      <Clock className="w-3 h-3 shrink-0 opacity-80" />
      <span className="font-mono tabular-nums">{parts.compact}</span>
    </Link>
  );
}
