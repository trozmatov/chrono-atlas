"use client";

import React, { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  Unlock,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { API_BASE, apiFetch, getOrCreateTrialId } from "@/lib/api";
import type {
  AssignmentAttemptStatus,
  AssignmentCompletionReason,
  QuizAssignmentAttemptRow,
  QuizAssignmentQuestionStat,
  QuizAssignmentSummary,
} from "@/lib/quizTypes";

interface AssignmentsManagerProps {
  token: string | null;
  assignments: QuizAssignmentSummary[];
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onRefreshList: () => Promise<void>;
  onCreateNewClick: () => void;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return "Muddatsiz";
  try {
    return new Date(iso).toLocaleString("uz-UZ", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function AttemptStatusBadge({
  status,
  reason,
}: {
  status: AssignmentAttemptStatus;
  reason: AssignmentCompletionReason;
}) {
  if (status === "paused") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 font-bold text-[10px] whitespace-nowrap">
        Pauzada
      </span>
    );
  }
  if (status !== "completed") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-bold text-[10px] whitespace-nowrap">
        Jarayonda
      </span>
    );
  }
  if (reason === "early_exit") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 font-bold text-[10px] whitespace-nowrap">
        Muddatidan avval
      </span>
    );
  }
  if (reason === "abandoned") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-300 font-bold text-[10px] whitespace-nowrap">
        Chiqib ketgan
      </span>
    );
  }
  if (reason === "expired" || reason === "closed" || reason === "teacher_closed") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200 font-bold text-[10px] whitespace-nowrap">
        {reason === "expired"
          ? "Muddat tugagan"
          : reason === "closed"
          ? "Topshiriq yopilgan"
          : "Yakunlangan"}
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold text-[10px] whitespace-nowrap">
      Tugatgan
    </span>
  );
}

export function AssignmentsManager({
  token,
  assignments,
  selectedId,
  onSelectId,
  onRefreshList,
  onCreateNewClick,
}: AssignmentsManagerProps) {
  const [attempts, setAttempts] = useState<QuizAssignmentAttemptRow[]>([]);
  const [questionStats, setQuestionStats] = useState<QuizAssignmentQuestionStat[]>([]);
  const [loadingReport, setLoadingReport] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmDeleteAttemptId, setConfirmDeleteAttemptId] = useState<string | null>(null);
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"students" | "questions">("students");

  // Student view controls
  const [studentQuery, setStudentQuery] = useState("");
  const [studentStatusFilter, setStudentStatusFilter] = useState<
    "all" | "active" | "completed" | "partial"
  >("all");
  const [studentClassFilter, setStudentClassFilter] = useState("all");
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

  // Question view controls
  const [questionQuery, setQuestionQuery] = useState("");
  const [questionSort, setQuestionSort] = useState<"hardest" | "easiest" | "most_asked">(
    "hardest"
  );
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);

  const selected =
    assignments.find((a) => a.id === selectedId) || assignments[0] || null;

  const loadReport = async (assignmentId: string) => {
    setLoadingReport(true);
    try {
      const res = await apiFetch<{
        assignment: QuizAssignmentSummary;
        attempts: QuizAssignmentAttemptRow[];
        question_stats?: QuizAssignmentQuestionStat[];
      }>(`/quiz/assignments/${assignmentId}`, token);
      setAttempts(res.attempts || []);
      setQuestionStats(res.question_stats || []);
    } catch {
      setAttempts([]);
      setQuestionStats([]);
    } finally {
      setLoadingReport(false);
    }
  };

  useEffect(() => {
    if (!selected) {
      setAttempts([]);
      setQuestionStats([]);
      return;
    }
    setExpandedAttemptId(null);
    setExpandedQuestionId(null);
    setStudentClassFilter("all");
    void loadReport(selected.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const buildShareUrl = (code: string) => {
    if (typeof window === "undefined") return `/a/${code}`;
    return `${window.location.origin}/a/${code}`;
  };

  const handleCopy = async (code: string) => {
    const url = buildShareUrl(code);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleToggleClosed = async (item: QuizAssignmentSummary) => {
    setBusyAction(true);
    try {
      await apiFetch(`/quiz/assignments/${item.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ is_closed: !item.is_closed }),
      });
      await onRefreshList();
      await loadReport(item.id);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyAction(true);
    try {
      await apiFetch(`/quiz/assignments/${id}`, token, { method: "DELETE" });
      setConfirmDeleteId(null);
      if (selectedId === id) onSelectId(null);
      await onRefreshList();
    } finally {
      setBusyAction(false);
    }
  };

  const handleForceFinishAttempt = async (assignmentId: string, attemptId: string) => {
    setBusyAttemptId(attemptId);
    try {
      await apiFetch(`/quiz/assignments/${assignmentId}/attempts/${attemptId}/finish`, token, {
        method: "POST",
      });
      await Promise.all([loadReport(assignmentId), onRefreshList()]);
    } finally {
      setBusyAttemptId(null);
    }
  };

  const handleDeleteAttempt = async (assignmentId: string, attemptId: string) => {
    setBusyAttemptId(attemptId);
    try {
      await apiFetch(`/quiz/assignments/${assignmentId}/attempts/${attemptId}`, token, {
        method: "DELETE",
      });
      setConfirmDeleteAttemptId(null);
      if (expandedAttemptId === attemptId) setExpandedAttemptId(null);
      await Promise.all([loadReport(assignmentId), onRefreshList()]);
    } finally {
      setBusyAttemptId(null);
    }
  };

  // KPI metrics
  const kpis = useMemo(() => {
    const total = attempts.length;
    const completed = attempts.filter((r) => r.status === "completed").length;
    const active = attempts.filter((r) => r.status === "in_progress" || r.status === "paused").length;
    const withAnswers = attempts.filter((r) => (r.answered_count ?? 0) > 0);
    const liveAcc =
      withAnswers.length > 0
        ? Math.round(
            (withAnswers.reduce(
              (acc, r) =>
                acc +
                (r.answered_count > 0 ? (r.correct_count / r.answered_count) * 100 : r.accuracy),
              0
            ) /
              withAnswers.length) *
              10
          ) / 10
        : selected?.avg_accuracy ?? 0;
    const topAttempt = attempts.reduce<QuizAssignmentAttemptRow | null>(
      (best, cur) => (!best || cur.score > best.score ? cur : best),
      null
    );
    return { total, completed, active, liveAcc, topAttempt };
  }, [attempts, selected?.avg_accuracy]);

  // Distinct class list for filter
  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of attempts) {
      const c = r.student_class.trim();
      if (c) set.add(c);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [attempts]);

  const filteredAttempts = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return attempts.filter((r) => {
      if (q) {
        const hay = `${r.student_name} ${r.student_class}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (studentClassFilter !== "all" && r.student_class.trim() !== studentClassFilter) {
        return false;
      }
      if (studentStatusFilter === "active") {
        return r.status === "in_progress" || r.status === "paused";
      }
      if (studentStatusFilter === "completed") {
        return r.status === "completed";
      }
      if (studentStatusFilter === "partial") {
        return (
          r.status === "completed" &&
          (r.completion_reason === "early_exit" || r.completion_reason === "abandoned")
        );
      }
      return true;
    });
  }, [attempts, studentQuery, studentStatusFilter, studentClassFilter]);

  const filteredQuestions = useMemo(() => {
    const q = questionQuery.trim().toLowerCase();
    const list = questionStats.filter((item) => {
      if (!q) return true;
      return `${item.target_name_uz} ${item.capital_uz}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (questionSort === "easiest") {
        return b.accuracy - a.accuracy || b.total_answered - a.total_answered;
      }
      if (questionSort === "most_asked") {
        return b.total_answered - a.total_answered || a.accuracy - b.accuracy;
      }
      return a.accuracy - b.accuracy || b.total_answered - a.total_answered;
    });
  }, [questionStats, questionQuery, questionSort]);

  if (assignments.length === 0) {
    return (
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-10 text-center space-y-4 max-w-xl mx-auto mt-6">
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto">
          <ClipboardList className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-black text-white">
          Hali topshiriqlar yaratilmagan
        </h3>
        <p className="text-sm text-slate-400">
          O&apos;quvchilar uyga vazifa yoki mustaqil ish sifatida link orqali kirib yechishi uchun istalgan hududni tanlab <strong>«Topshiriq (Link orqali)»</strong> yarating.
        </p>
        <button
          type="button"
          onClick={onCreateNewClick}
          className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition"
        >
          Hudud tanlab topshiriq yaratish
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start pb-10">
      {/* Left Sidebar: Assignment Picker */}
      <aside className="xl:col-span-3 xl:sticky xl:top-6 space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Topshiriqlar ({assignments.length})
          </h3>
          <button
            type="button"
            onClick={() => void onRefreshList()}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-slate-300"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Yangilash</span>
          </button>
        </div>

        <div className="space-y-2 max-h-[38vh] xl:max-h-[calc(100vh-12rem)] overflow-y-auto pr-1">
          {assignments.map((item) => {
            const active = selected?.id === item.id;
            const statusLabel = item.is_closed
              ? { text: "Yopilgan", cls: "bg-red-500/20 text-red-300 border-red-500/40" }
              : item.is_expired
              ? { text: "Muddati tugagan", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" }
              : { text: "Faol", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40" };

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectId(item.id)}
                className={`w-full text-left p-3.5 rounded-2xl border-2 transition space-y-2 ${
                  active
                    ? "bg-slate-900 border-emerald-500 shadow-lg shadow-emerald-500/10"
                    : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-black text-sm text-white truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {item.region_name_uz} • {item.subregion_name_uz}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusLabel.cls}`}
                  >
                    {statusLabel.text}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                  <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 font-mono font-bold text-indigo-300">
                    {item.code}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800">
                    {item.answer_mode === "markers" ? "4 nuqta" : "Xaritadan bosish"}
                  </span>
                  <span className="flex items-center gap-1 text-emerald-300 font-bold ml-auto">
                    <Users className="w-3 h-3" />
                    {item.attempt_count} ta
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Analytics Workspace */}
      {selected && (
        <div className="xl:col-span-9 space-y-5 min-w-0">
          {/* Header & Share Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <h2 className="text-xl sm:text-2xl font-black text-white leading-tight">
                  {selected.title}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-indigo-300 font-semibold">
                    {selected.region_name_uz} • {selected.subregion_name_uz}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
                    {selected.answer_mode === "markers"
                      ? "4 ta nuqta (A/B/C/D)"
                      : "Xaritadan bosish"}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-400" />
                    {selected.time_limit > 0 ? `${selected.time_limit}s taymer` : "Vaqtsiz"}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
                    Urinish: {selected.max_attempts === 0 ? "Cheksiz" : `${selected.max_attempts} marta`}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
                    Muddat: {formatShortDate(selected.deadline_at)}
                  </span>
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadReport(selected.id)}
                  disabled={loadingReport}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingReport ? "animate-spin" : ""}`} />
                  <span>Yangilash</span>
                </button>

                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
                >
                  <QrCode className="w-3.5 h-3.5 text-sky-400" />
                  <span>QR-kod</span>
                </button>

                <a
                  href={
                    token
                      ? `${API_BASE}/quiz/assignments/${selected.id}/export.csv?token=${encodeURIComponent(
                          token
                        )}`
                      : `${API_BASE}/quiz/assignments/${selected.id}/export.csv?trial_id=${encodeURIComponent(
                          getOrCreateTrialId()
                        )}`
                  }
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </a>

                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleToggleClosed(selected)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition ${
                    selected.is_closed
                      ? "bg-indigo-600/20 border-indigo-500/50 text-indigo-300 hover:bg-indigo-600/30"
                      : "bg-amber-600/20 border-amber-500/50 text-amber-300 hover:bg-amber-600/30"
                  }`}
                >
                  {selected.is_closed ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Ochish</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Yopish</span>
                    </>
                  )}
                </button>

                {confirmDeleteId === selected.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleDelete(selected.id)}
                      className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white"
                    >
                      Ha, o&apos;chirish
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
                    >
                      Bekor
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selected.id)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-950/70 hover:bg-red-900 border border-red-700/50 text-xs font-bold text-red-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>O&apos;chirish</span>
                  </button>
                )}
              </div>
            </div>

            {/* Compact Share Link Bar */}
            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-2xl p-1.5 pl-3.5">
              <span className="text-[11px] font-bold text-slate-500 shrink-0 hidden sm:inline">
                Havola:
              </span>
              <span className="text-xs sm:text-sm text-indigo-300 font-mono truncate flex-1">
                {buildShareUrl(selected.code)}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(selected.code)}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  copiedCode === selected.code
                    ? "bg-emerald-600 text-white"
                    : "bg-indigo-600 hover:bg-indigo-500 text-white"
                }`}
              >
                {copiedCode === selected.code ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Nusxalandi</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Nusxalash</span>
                  </>
                )}
              </button>
              <a
                href={`/a/${selected.code}`}
                target="_blank"
                rel="noreferrer"
                title="Yangi oynada ochish"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Qatnashchilar</span>
                <Users className="w-4 h-4 text-indigo-400" />
              </div>
              <div className="text-2xl font-black text-white mt-1">{kpis.total}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {kpis.active > 0 ? `${kpis.active} tasi hozir yechmoqda` : "Barcha urinishlar"}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Yakunlaganlar</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl font-black text-emerald-300 mt-1">
                {kpis.completed}
                <span className="text-sm font-bold text-slate-500"> / {kpis.total}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {kpis.total > 0
                  ? `${Math.round((kpis.completed / kpis.total) * 100)}% topshirdi`
                  : "Hali topshirilmagan"}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>O&apos;rtacha aniqlik</span>
                <TrendingUp className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-2xl font-black text-sky-300 mt-1">{kpis.liveAcc}%</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Berilgan javoblar bo&apos;yicha
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Eng yuqori ball</span>
                <Award className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-2xl font-black text-amber-300 mt-1">
                {kpis.topAttempt ? kpis.topAttempt.score : 0}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                {kpis.topAttempt ? kpis.topAttempt.student_name : "—"}
              </div>
            </div>
          </div>

          {/* Analytics View Switcher: O'quvchilar kesimida <-> Savollar kesimida */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex items-center bg-slate-950 border border-slate-800 rounded-2xl p-1">
                <button
                  type="button"
                  onClick={() => setViewMode("students")}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition ${
                    viewMode === "students"
                      ? "bg-indigo-600 text-white shadow"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>O&apos;quvchilar kesimida ({attempts.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("questions")}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition ${
                    viewMode === "questions"
                      ? "bg-emerald-600 text-white shadow"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Savollar kesimida ({questionStats.length})</span>
                </button>
              </div>

              <span className="text-[11px] text-slate-400">
                {viewMode === "students"
                  ? "Batafsil javoblarni ko'rish uchun o'quvchi qatorini bosing"
                  : "Eng qiyin savollardan tartiblangan — bosib kim qanday javob berganini ko'ring"}
              </span>
            </div>

            {viewMode === "students" ? (
              /* ---------------- VIEW 1: BY STUDENTS ---------------- */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      placeholder="O'quvchi ismi yoki sinf qidirish..."
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 focus:border-indigo-500 pl-9 pr-3 py-2 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: "all" as const, label: "Barchasi" },
                      { id: "active" as const, label: "Jarayonda / Pauza" },
                      { id: "completed" as const, label: "Yakunlangan" },
                      { id: "partial" as const, label: "Chiqib ketgan" },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setStudentStatusFilter(pill.id)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                          studentStatusFilter === pill.id
                            ? "bg-indigo-600 border-indigo-500 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  {classOptions.length > 1 && (
                    <select
                      value={studentClassFilter}
                      onChange={(e) => setStudentClassFilter(e.target.value)}
                      className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 focus:outline-none"
                    >
                      <option value="all">Barcha sinflar</option>
                      {classOptions.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {attempts.length === 0 ? (
                  <div className="rounded-2xl bg-slate-950 border border-slate-800 p-10 text-center text-xs text-slate-400">
                    Hali birorta o&apos;quvchi topshirig&apos;ini boshlamagan. Yuqoridagi havolani ulashing!
                  </div>
                ) : filteredAttempts.length === 0 ? (
                  <div className="rounded-2xl bg-slate-950 border border-slate-800 p-8 text-center text-xs text-slate-400">
                    Qidiruv yoki filtr bo&apos;yicha natija topilmadi.
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 pl-3 pr-1 w-7" />
                          <th className="py-2.5 px-2.5 font-bold">#</th>
                          <th className="py-2.5 px-3 font-bold">Ism-familiya</th>
                          <th className="py-2.5 px-3 font-bold">Sinf</th>
                          <th className="py-2.5 px-3 font-bold">Ball</th>
                          <th className="py-2.5 px-3 font-bold">To&apos;g&apos;ri / Progress</th>
                          <th className="py-2.5 px-3 font-bold">Holat</th>
                          <th className="py-2.5 px-3 font-bold text-right">Amal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {filteredAttempts.map((r) => {
                          const isRowBusy = busyAttemptId === r.attempt_id;
                          const isUnfinished =
                            r.status === "in_progress" || r.status === "paused";
                          const isExpanded = expandedAttemptId === r.attempt_id;
                          const answeredList = r.answers || [];
                          const pct =
                            r.total_questions > 0
                              ? Math.round((r.correct_count / r.total_questions) * 100)
                              : 0;

                          return (
                            <React.Fragment key={r.attempt_id}>
                              <tr
                                onClick={() =>
                                  setExpandedAttemptId((cur) =>
                                    cur === r.attempt_id ? null : r.attempt_id
                                  )
                                }
                                className={`cursor-pointer transition ${
                                  isExpanded
                                    ? "bg-slate-900/80"
                                    : "hover:bg-slate-900/45"
                                }`}
                              >
                                <td className="py-2.5 pl-3 pr-1 text-slate-500">
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4 text-indigo-400" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4" />
                                  )}
                                </td>
                                <td className="py-2.5 px-2.5 font-black text-slate-300">
                                  {r.rank}
                                </td>
                                <td className="py-2.5 px-3 font-bold text-white">
                                  {r.student_name}
                                </td>
                                <td className="py-2.5 px-3 text-slate-300">
                                  {r.student_class || "—"}
                                </td>
                                <td className="py-2.5 px-3 font-black text-indigo-300">
                                  {r.score}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex items-center gap-2">
                                    <span className="text-emerald-300 font-bold">
                                      {r.correct_count}/{r.total_questions}
                                    </span>
                                    <span className="text-slate-500 text-[11px] font-mono">
                                      ({r.answered_count ?? r.correct_count}/{r.total_questions} yechgan •{" "}
                                      {r.accuracy}%)
                                    </span>
                                  </div>
                                  <div className="w-28 h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1">
                                    <div
                                      className={`h-full rounded-full ${
                                        pct >= 75
                                          ? "bg-emerald-500"
                                          : pct >= 40
                                          ? "bg-amber-500"
                                          : "bg-red-500"
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <AttemptStatusBadge
                                    status={r.status}
                                    reason={r.completion_reason || ""}
                                  />
                                </td>
                                <td
                                  className="py-2.5 px-3 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    {isUnfinished && (
                                      <button
                                        type="button"
                                        disabled={isRowBusy}
                                        onClick={() =>
                                          void handleForceFinishAttempt(
                                            selected.id,
                                            r.attempt_id
                                          )
                                        }
                                        title="Joriy ball bilan majburiy yakunlash"
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/40 text-amber-200 font-bold text-[10px] disabled:opacity-50"
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        <span>Yakunlash</span>
                                      </button>
                                    )}
                                    {confirmDeleteAttemptId === r.attempt_id ? (
                                      <span className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={isRowBusy}
                                          onClick={() =>
                                            void handleDeleteAttempt(
                                              selected.id,
                                              r.attempt_id
                                            )
                                          }
                                          className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[10px]"
                                        >
                                          Ha
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteAttemptId(null)}
                                          className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold text-[10px]"
                                        >
                                          Bekor
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isRowBusy}
                                        onClick={() =>
                                          setConfirmDeleteAttemptId(r.attempt_id)
                                        }
                                        title="Urinishni o'chirish"
                                        className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 border border-red-800/60 text-red-300 disabled:opacity-50"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>

                              {isExpanded && (
                                <tr className="bg-slate-900/50">
                                  <td colSpan={8} className="px-5 py-4 border-t border-slate-800/70">
                                    {answeredList.length === 0 ? (
                                      <div className="text-xs text-slate-400">
                                        Bu o&apos;quvchi hali birorta savolga javob bermagan.
                                      </div>
                                    ) : (
                                      <div className="space-y-2">
                                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                          {r.student_name} — javoblar tafsiloti ({answeredList.length} ta)
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                          {answeredList.map((ans, i) => (
                                            <div
                                              key={`${r.attempt_id}-${ans.target_id}-${i}`}
                                              className={`flex items-start justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                                                ans.is_correct
                                                  ? "bg-emerald-950/35 border-emerald-700/40"
                                                  : "bg-red-950/35 border-red-700/40"
                                              }`}
                                            >
                                              <div className="min-w-0">
                                                <div className="font-bold text-white truncate">
                                                  {ans.index + 1}. {ans.target_name_uz}
                                                </div>
                                                <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                                                  {ans.is_correct ? (
                                                    <span className="text-emerald-300 font-semibold">
                                                      To&apos;g&apos;ri (+{ans.gained} ball)
                                                    </span>
                                                  ) : ans.picked_name_uz ? (
                                                    <span className="text-red-300">
                                                      Bosdi: <strong>{ans.picked_name_uz}</strong>
                                                    </span>
                                                  ) : ans.choice ? (
                                                    <span className="text-red-300">
                                                      Tanladi: <strong>{ans.choice}</strong>
                                                    </span>
                                                  ) : (
                                                    <span className="text-amber-300">
                                                      Vaqt tugadi
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                              {ans.is_correct ? (
                                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                                              ) : (
                                                <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              /* ---------------- VIEW 2: BY QUESTIONS ---------------- */
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={questionQuery}
                      onChange={(e) => setQuestionQuery(e.target.value)}
                      placeholder="Davlat yoki hudud nomi bo'yicha qidirish..."
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 pl-9 pr-3 py-2 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: "hardest" as const, label: "Eng qiyinlar" },
                      { id: "easiest" as const, label: "Eng osonlar" },
                      { id: "most_asked" as const, label: "Ko'p tushganlar" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setQuestionSort(opt.id)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                          questionSort === opt.id
                            ? "bg-emerald-600 border-emerald-500 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {questionStats.length === 0 ? (
                  <div className="rounded-2xl bg-slate-950 border border-slate-800 p-10 text-center text-xs text-slate-400">
                    Savollar bo&apos;yicha statistika shakllanishi uchun kamida bitta o&apos;quvchi javob berishi kerak.
                  </div>
                ) : filteredQuestions.length === 0 ? (
                  <div className="rounded-2xl bg-slate-950 border border-slate-800 p-8 text-center text-xs text-slate-400">
                    Qidiruv bo&apos;yicha savol topilmadi.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredQuestions.map((qs, idx) => {
                      const isExpanded = expandedQuestionId === qs.target_id;
                      const barColor =
                        qs.accuracy >= 75
                          ? "bg-emerald-500"
                          : qs.accuracy >= 40
                          ? "bg-amber-500"
                          : "bg-red-500";
                      const badgeColor =
                        qs.accuracy >= 75
                          ? "text-emerald-300"
                          : qs.accuracy >= 40
                          ? "text-amber-300"
                          : "text-red-300";
                      const correctStudents = qs.responses.filter((x) => x.is_correct);
                      const wrongStudents = qs.responses.filter((x) => !x.is_correct);

                      return (
                        <div
                          key={qs.target_id}
                          className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedQuestionId((cur) =>
                                cur === qs.target_id ? null : qs.target_id
                              )
                            }
                            className="w-full text-left p-4 hover:bg-slate-900/50 transition space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-emerald-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                                )}
                                <span className="w-6 h-6 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-[11px] font-black text-slate-300 shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-black text-sm text-white truncate">
                                    {qs.target_name_uz}
                                  </div>
                                  {qs.capital_uz && (
                                    <div className="text-[11px] text-slate-400 truncate">
                                      Markazi: {qs.capital_uz}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-4 shrink-0 text-xs">
                                <span className="text-slate-400">
                                  <strong className="text-emerald-300">{qs.correct_count}</strong> to&apos;g&apos;ri •{" "}
                                  <strong className="text-red-300">{qs.wrong_count}</strong> xato{" "}
                                  <span className="text-slate-500">({qs.total_answered} ta)</span>
                                </span>
                                <span className={`font-black text-base ${badgeColor}`}>
                                  {qs.accuracy}%
                                </span>
                              </div>
                            </div>

                            {/* Accuracy Progress Bar */}
                            <div className="h-2 w-full rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${barColor}`}
                                style={{ width: `${Math.max(2, qs.accuracy)}%` }}
                              />
                            </div>

                            {/* Common Mistakes Chips */}
                            {qs.common_mistakes.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="text-slate-500 font-semibold">
                                  Ko&apos;p adashtirilgan:
                                </span>
                                {qs.common_mistakes.map((m) => (
                                  <span
                                    key={m.name_uz}
                                    className="px-2 py-0.5 rounded-md bg-red-950/60 border border-red-800/50 text-red-200 font-semibold"
                                  >
                                    {m.name_uz} ({m.count})
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>

                          {isExpanded && (
                            <div className="border-t border-slate-800 bg-slate-900/40 p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div className="space-y-2">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                                  To&apos;g&apos;ri topganlar ({correctStudents.length})
                                </div>
                                {correctStudents.length === 0 ? (
                                  <div className="text-slate-500 text-[11px]">
                                    Hali hech kim to&apos;g&apos;ri topmagan.
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {correctStudents.map((st, i) => (
                                      <span
                                        key={`${st.attempt_id}-${i}`}
                                        className="px-2.5 py-1 rounded-xl bg-emerald-950/50 border border-emerald-700/40 text-emerald-200 font-semibold"
                                      >
                                        {st.student_name}
                                        {st.student_class ? ` (${st.student_class})` : ""} • +{st.gained}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-2">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-red-400">
                                  Xato qilganlar ({wrongStudents.length})
                                </div>
                                {wrongStudents.length === 0 ? (
                                  <div className="text-slate-500 text-[11px]">
                                    Hamma to&apos;g&apos;ri javob bergan!
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {wrongStudents.map((st, i) => (
                                      <span
                                        key={`${st.attempt_id}-${i}`}
                                        className="px-2.5 py-1 rounded-xl bg-red-950/50 border border-red-700/40 text-red-200 font-semibold"
                                      >
                                        {st.student_name}
                                        {st.student_class ? ` (${st.student_class})` : ""}
                                        {st.picked_name_uz
                                          ? ` → ${st.picked_name_uz}`
                                          : st.choice
                                          ? ` → ${st.choice}`
                                          : " → Vaqt tugadi"}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModalOpen && selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-5"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-6 text-center space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white truncate">
                {selected.title}
              </h3>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-white rounded-2xl inline-block shadow-lg">
              <QRCodeSVG value={buildShareUrl(selected.code)} size={210} level="M" />
            </div>
            <div className="text-xs font-mono text-indigo-300 break-all">
              {buildShareUrl(selected.code)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
