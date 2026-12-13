"use client";

import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Lock,
  RefreshCw,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import type {
  AssignmentAttemptStatus,
  AssignmentCompletionReason,
  QuizAssignmentAttemptRow,
  QuizAssignmentSummary,
} from "@/lib/quizTypes";

function AttemptStatusBadge({
  status,
  reason,
}: {
  status: AssignmentAttemptStatus;
  reason: AssignmentCompletionReason;
}) {
  if (status === "paused") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 font-bold text-[10px]">
        Pauzada
      </span>
    );
  }
  if (status !== "completed") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-bold text-[10px]">
        Jarayonda
      </span>
    );
  }
  if (reason === "early_exit") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 font-bold text-[10px]">
        Muddatidan avval
      </span>
    );
  }
  if (reason === "abandoned") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-300 font-bold text-[10px]">
        Chiqib ketgan
      </span>
    );
  }
  if (reason === "expired" || reason === "closed" || reason === "teacher_closed") {
    return (
      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200 font-bold text-[10px]">
        {reason === "expired"
          ? "Muddat tugagan"
          : reason === "closed"
          ? "Topshiriq yopilgan"
          : "Yakunlangan"}
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold text-[10px]">
      Tugatgan
    </span>
  );
}

interface AssignmentsManagerProps {
  token: string;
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

export function AssignmentsManager({
  token,
  assignments,
  selectedId,
  onSelectId,
  onRefreshList,
  onCreateNewClick,
}: AssignmentsManagerProps) {
  const [attempts, setAttempts] = useState<QuizAssignmentAttemptRow[]>([]);
  const [loadingReport, setLoadingReport] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmDeleteAttemptId, setConfirmDeleteAttemptId] = useState<string | null>(null);
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);

  const selected =
    assignments.find((a) => a.id === selectedId) || assignments[0] || null;

  const loadReport = async (assignmentId: string) => {
    setLoadingReport(true);
    try {
      const res = await apiFetch<{
        assignment: QuizAssignmentSummary;
        attempts: QuizAssignmentAttemptRow[];
      }>(`/quiz/assignments/${assignmentId}`, token);
      setAttempts(res.attempts || []);
    } catch {
      setAttempts([]);
    } finally {
      setLoadingReport(false);
    }
  };

  useEffect(() => {
    if (!selected) {
      setAttempts([]);
      return;
    }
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
      await Promise.all([loadReport(assignmentId), onRefreshList()]);
    } finally {
      setBusyAttemptId(null);
    }
  };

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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: List of Teacher's Assignments */}
      <div className="lg:col-span-5 space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Topshiriqlar ({assignments.length})
          </h3>
          <button
            type="button"
            onClick={() => void onRefreshList()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Yangilash</span>
          </button>
        </div>

        <div className="space-y-2.5 max-h-[68vh] overflow-y-auto pr-1">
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
                className={`w-full text-left p-4 rounded-2xl border-2 transition space-y-2 ${
                  active
                    ? "bg-slate-900 border-emerald-500 shadow-lg shadow-emerald-500/10"
                    : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-black text-base text-white truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {item.region_name_uz} • {item.subregion_name_uz}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${statusLabel.cls}`}
                  >
                    {statusLabel.text}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300 pt-1">
                  <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 font-mono font-bold text-indigo-300">
                    {item.code}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800">
                    {item.answer_mode === "markers" ? "4 nuqta (A/B/C/D)" : "Xaritadan bosish"}
                  </span>
                  <span className="flex items-center gap-1 text-emerald-300 font-bold ml-auto">
                    <Users className="w-3.5 h-3.5" />
                    {item.completed_count} topshirgan
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Selected Assignment Link, Controls & Submissions Table */}
      {selected && (
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-6 shadow-2xl">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-2xl font-black text-white">{selected.title}</h2>
              </div>
              <p className="text-xs text-slate-400">
                {selected.region_name_uz} • {selected.subregion_name_uz} •{" "}
                {selected.answer_mode === "markers"
                  ? "4 ta nuqtadan tanlash"
                  : "Xaritadan bevosita bosish"}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-300">
                <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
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

            <div className="p-2.5 bg-white rounded-2xl shrink-0 shadow">
              <QRCodeSVG value={buildShareUrl(selected.code)} size={88} level="M" />
            </div>
          </div>

          {/* Share Link Bar */}
          <div className="space-y-2">
            <label className="block text-[11px] uppercase tracking-wider font-bold text-slate-400">
              O&apos;quvchilar uchun topshiriq havolasi (Telegram / Kundalik / Guruhga tashlang)
            </label>
            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-2xl p-2 pl-3.5">
              <span className="text-xs sm:text-sm text-indigo-300 font-mono truncate flex-1">
                {buildShareUrl(selected.code)}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(selected.code)}
                className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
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

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadReport(selected.id)}
              disabled={loadingReport}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingReport ? "animate-spin" : ""}`} />
              <span>Natijalarni yangilash</span>
            </button>

            <a
              href={`${API_BASE}/quiz/assignments/${selected.id}/export.csv?token=${encodeURIComponent(
                token
              )}`}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV Yuklab olish</span>
            </a>

            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleToggleClosed(selected)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition ${
                selected.is_closed
                  ? "bg-indigo-600/20 border-indigo-500/50 text-indigo-300 hover:bg-indigo-600/30"
                  : "bg-amber-600/20 border-amber-500/50 text-amber-300 hover:bg-amber-600/30"
              }`}
            >
              {selected.is_closed ? (
                <>
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Qayta ochish</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Topshiriqni yopish</span>
                </>
              )}
            </button>

            {confirmDeleteId === selected.id ? (
              <div className="flex items-center gap-1.5 ml-auto">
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
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-950/70 hover:bg-red-900 border border-red-700/50 text-xs font-bold text-red-200 ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>O&apos;chirish</span>
              </button>
            )}
          </div>

          {/* Submissions Table */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold uppercase tracking-wider">
                O&apos;quvchilar natijalari ({attempts.length})
              </span>
              <span>O&apos;rtacha aniqlik: {selected.avg_accuracy}%</span>
            </div>

            {attempts.length === 0 ? (
              <div className="rounded-2xl bg-slate-950 border border-slate-800 p-8 text-center text-xs text-slate-400">
                Hali birorta o&apos;quvchi topshirig&apos;ini boshlamagan. Yuqoridagi havolani ulashing!
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">#</th>
                      <th className="py-2.5 px-3 font-bold">Ism-familiya</th>
                      <th className="py-2.5 px-3 font-bold">Sinf</th>
                      <th className="py-2.5 px-3 font-bold">Ball</th>
                      <th className="py-2.5 px-3 font-bold">To&apos;g&apos;ri</th>
                      <th className="py-2.5 px-3 font-bold">Progress</th>
                      <th className="py-2.5 px-3 font-bold">Holat</th>
                      <th className="py-2.5 px-3 font-bold text-right">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {attempts.map((r) => {
                      const isRowBusy = busyAttemptId === r.attempt_id;
                      const isUnfinished = r.status === "in_progress" || r.status === "paused";
                      return (
                        <tr key={r.attempt_id} className="hover:bg-slate-900/40">
                          <td className="py-2.5 px-3 font-black text-slate-300">{r.rank}</td>
                          <td className="py-2.5 px-3 font-bold text-white">{r.student_name}</td>
                          <td className="py-2.5 px-3 text-slate-300">{r.student_class || "—"}</td>
                          <td className="py-2.5 px-3 font-black text-indigo-300">{r.score}</td>
                          <td className="py-2.5 px-3 text-emerald-300 font-semibold">
                            {r.correct_count}/{r.total_questions} ({r.accuracy}%)
                          </td>
                          <td className="py-2.5 px-3 text-slate-300 font-mono">
                            {r.answered_count ?? r.correct_count}/{r.total_questions}
                          </td>
                          <td className="py-2.5 px-3">
                            <AttemptStatusBadge status={r.status} reason={r.completion_reason || ""} />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isUnfinished && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => void handleForceFinishAttempt(selected.id, r.attempt_id)}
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
                                    onClick={() => void handleDeleteAttempt(selected.id, r.attempt_id)}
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
                                  onClick={() => setConfirmDeleteAttemptId(r.attempt_id)}
                                  title="Urinishni o'chirish"
                                  className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 border border-red-800/60 text-red-300 disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
