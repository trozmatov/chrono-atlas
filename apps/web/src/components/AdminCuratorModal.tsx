"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Crown,
  HardDrive,
  KeyRound,
  PenTool,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { formatCountdown } from "@/hooks/useProAccess";
import { apiFetch, type AuthUser, type PlatformAccessState } from "@/lib/api";
import { dateToJdn, formatJdnLabel } from "@/lib/jdn";
import { useAtlasStore } from "@/store/useAtlasStore";

interface FeedbackTicket {
  id: string;
  user_email: string;
  target_jdn: number;
  polity_slug: string | null;
  issue_description: string;
  suggested_citation: string;
  status: "open" | "reviewed" | "applied" | "rejected";
  created_at: string;
}

interface AdminCuratorModalProps {
  open: boolean;
  onClose: () => void;
  onAtlasUpdated: () => void;
}

export function AdminCuratorModal({
  open,
  onClose,
  onAtlasUpdated,
}: AdminCuratorModalProps) {
  const {
    token,
    user: currentUser,
    lang,
    adminVertices,
    setAdminDrawMode,
    clearAdminVertices,
    setPrimaryJdn,
    setSelectedPolitySlug,
  } = useAtlasStore();

  const [tab, setTab] = useState<"gis" | "tickets" | "users" | "pro">("gis");
  const [adminProStatus, setAdminProStatus] = useState<PlatformAccessState | null>(null);
  const [proEnabled, setProEnabled] = useState(true);
  const [proUntilLocal, setProUntilLocal] = useState("");
  const [promoTitleUz, setPromoTitleUz] = useState("");
  const [contactTelegram, setContactTelegram] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactChannel, setContactChannel] = useState("");
  const [proBusy, setProBusy] = useState(false);
  const [proNotice, setProNotice] = useState<string | null>(null);
  const [proError, setProError] = useState<string | null>(null);
  const [politySlug, setPolitySlug] = useState("khanate-of-khiva");
  const [nameUz, setNameUz] = useState("Xiva xonligi (Xorazm)");
  const [nameEn, setNameEn] = useState("Khanate of Khiva");
  const [startYear, setStartYear] = useState(1511);
  const [endYear, setEndYear] = useState(1920);
  const [borderType, setBorderType] = useState<
    "fixed" | "frontier_gradient" | "nomadic_sphere" | "disputed"
  >("fixed");
  const [colorHex, setColorHex] = useState("#06b6d4");
  const [sovereignSlug, setSovereignSlug] = useState("");
  const [citationTitle, setCitationTitle] = useState(
    "Bregel, Y. (2003). An Historical Atlas of Central Asia"
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [tickets, setTickets] = useState<FeedbackTicket[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [storageStatus, setStorageStatus] = useState<{
    is_persistent: boolean;
    data_dir: string;
  } | null>(null);
  const [userNotice, setUserNotice] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const [editingPassUserId, setEditingPassUserId] = useState<string | null>(null);
  const [editPassValue, setEditPassValue] = useState("");
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newInst, setNewInst] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRole, setNewRole] = useState<"researcher" | "curator" | "admin">("researcher");

  const toLocalDatetimeInput = (iso: string | null | undefined): string => {
    if (!iso) return "";
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "";
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const applyProStatusToForm = (data: PlatformAccessState) => {
    setAdminProStatus(data);
    setProEnabled(data.free_pro_enabled);
    setProUntilLocal(toLocalDatetimeInput(data.free_pro_until));
    setPromoTitleUz(data.promo_title_uz || "");
    setContactTelegram(data.contact?.telegram_handle || "");
    setContactPhone(data.contact?.phone || "");
    setContactEmail(data.contact?.email || "");
    setContactChannel(data.contact?.channel_handle || "");
  };

  const loadAdminData = async () => {
    if (!token) return;
    const [fbRes, usrRes, proRes] = await Promise.all([
      apiFetch<{ tickets: FeedbackTicket[] }>("/admin/feedback", token),
      apiFetch<{
        users: AuthUser[];
        storage?: { is_persistent: boolean; data_dir: string };
      }>("/admin/users", token),
      apiFetch<PlatformAccessState>("/admin/platform/access", token),
    ]);
    setTickets(fbRes.tickets);
    setUsers(usrRes.users);
    if (usrRes.storage) setStorageStatus(usrRes.storage);
    applyProStatusToForm(proRes);
  };

  const handleUpdateProAccess = async (
    payload: Record<string, unknown>,
    successText: string
  ) => {
    if (!token) return;
    setProBusy(true);
    setProError(null);
    setProNotice(null);
    try {
      const updated = await apiFetch<PlatformAccessState>(
        "/admin/platform/access",
        token,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      );
      applyProStatusToForm(updated);
      useAtlasStore.getState().setProAccess(updated);
      setProNotice(successText);
    } catch (err: unknown) {
      setProError(err instanceof Error ? err.message : "Sozlamalarni saqlab bo'lmadi.");
    } finally {
      setProBusy(false);
    }
  };

  useEffect(() => {
    if (open) loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleSavePolygon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const coords =
      adminVertices.length >= 3
        ? [...adminVertices, adminVertices[0]]
        : [
            [58.2, 40.5],
            [61.5, 40.8],
            [61.2, 43.4],
            [57.8, 43.2],
            [58.2, 40.5],
          ];

    const res = await apiFetch<{ territory: { area_sq_km: number } }>(
      "/admin/territories",
      token,
      {
        method: "POST",
        body: JSON.stringify({
          polity_slug: politySlug,
          name_uz: nameUz,
          name_en: nameEn,
          entity_type: "khanate",
          color_hex: colorHex,
          sovereign_slug: sovereignSlug || null,
          start_jdn: dateToJdn(startYear === 0 ? 1 : startYear, 1, 1),
          end_jdn: dateToJdn(endYear === 0 ? 1 : endYear, 12, 31),
          border_type: borderType,
          confidence: "high",
          citation_short_code: "CURATOR-GIS",
          citation_title: citationTitle,
          geometry: {
            type: "Polygon",
            coordinates: [coords],
          },
        }),
      }
    );
    clearAdminVertices();
    setAdminDrawMode(false);
    setStatusMsg(
      `✓ Saqlandi! Equal-Area maydoni: ${res.territory.area_sq_km.toLocaleString()} km²`
    );
    onAtlasUpdated();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setUserError(null);
    setUserNotice(null);
    try {
      await apiFetch("/admin/users", token, {
        method: "POST",
        body: JSON.stringify({
          email: newEmail,
          full_name: newName,
          institution: newInst,
          password: newPass,
          role: newRole,
          preferred_lang: lang,
        }),
      });
      setNewEmail("");
      setNewName("");
      setNewInst("");
      setNewPass("");
      setUserNotice("✓ Yangi a'zo muvaffaqiyatli qo'shildi.");
      await loadAdminData();
    } catch (err: unknown) {
      setUserError(err instanceof Error ? err.message : "A'zo qo'shishda xatolik yuz berdi.");
    }
  };

  const handleUpdateUserRole = async (
    targetUser: AuthUser,
    roleVal: "researcher" | "curator" | "admin"
  ) => {
    if (!token || targetUser.role === roleVal) return;
    setBusyUserId(targetUser.id);
    setUserError(null);
    setUserNotice(null);
    try {
      await apiFetch(`/admin/users/${targetUser.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ role: roleVal }),
      });
      setUserNotice(`✓ ${targetUser.full_name} roli "${roleVal}" ga o'zgartirildi.`);
      await loadAdminData();
    } catch (err: unknown) {
      setUserError(err instanceof Error ? err.message : "Rolni yangilab bo'lmadi.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPassword = async (targetUser: AuthUser) => {
    if (!token) return;
    if (editPassValue.length < 8) {
      setUserError("Parol kamida 8 ta belgidan iborat bo'lishi kerak.");
      return;
    }
    setBusyUserId(targetUser.id);
    setUserError(null);
    setUserNotice(null);
    try {
      await apiFetch(`/admin/users/${targetUser.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ password: editPassValue }),
      });
      setEditingPassUserId(null);
      setEditPassValue("");
      setUserNotice(`✓ ${targetUser.full_name} paroli yangilandi.`);
    } catch (err: unknown) {
      setUserError(err instanceof Error ? err.message : "Parolni yangilab bo'lmadi.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (targetUser: AuthUser) => {
    if (!token) return;
    setBusyUserId(targetUser.id);
    setUserError(null);
    setUserNotice(null);
    try {
      await apiFetch(`/admin/users/${targetUser.id}`, token, {
        method: "DELETE",
      });
      setConfirmDeleteUserId(null);
      setUserNotice(`✓ ${targetUser.full_name} (${targetUser.email}) o'chirildi.`);
      await loadAdminData();
    } catch (err: unknown) {
      setUserError(err instanceof Error ? err.message : "A'zoni o'chirib bo'lmadi.");
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("gis")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                tab === "gis"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              }`}
            >
              GIS Poligon Kuratori
            </button>
            <button
              type="button"
              onClick={() => setTab("tickets")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                tab === "tickets"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              }`}
            >
              Tadqiqotchi Xabarlari ({tickets.filter((x) => x.status === "open").length})
            </button>
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                tab === "users"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              }`}
            >
              Yopiq Platforma A&apos;zolari ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("pro")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                tab === "pro"
                  ? "bg-amber-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              <span>Pro &amp; Kontakt</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs">
          {tab === "gis" && (
            <form onSubmit={handleSavePolygon} className="space-y-4">
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-blue-500/40">
                <div>
                  <div className="font-semibold text-blue-700 dark:text-blue-300">
                    Xaritada nuqtalar (vertices): {adminVertices.length} ta tanlangan
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Xaritadan kamida 3 ta nuqta tanlang va yangi tarixiy chegarani saqlang.
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      clearAdminVertices();
                      setAdminDrawMode(true);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    <span>Xaritada chizish</span>
                  </button>
                </div>
              </div>

              {statusMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/50 text-emerald-800 dark:text-emerald-200 font-medium">
                  {statusMsg}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Polity Slug</label>
                  <input
                    required
                    value={politySlug}
                    onChange={(e) => setPolitySlug(e.target.value)}
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Nomi (O&apos;zbekcha)
                  </label>
                  <input
                    required
                    value={nameUz}
                    onChange={(e) => setNameUz(e.target.value)}
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Name (English)
                  </label>
                  <input
                    required
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Boshlanish yili
                  </label>
                  <input
                    type="number"
                    required
                    value={startYear}
                    onChange={(e) => setStartYear(Number(e.target.value))}
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Tugash yili</label>
                  <input
                    type="number"
                    required
                    value={endYear}
                    onChange={(e) => setEndYear(Number(e.target.value))}
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Chegara turi</label>
                  <select
                    value={borderType}
                    onChange={(e) =>
                      setBorderType(
                        e.target.value as
                          | "fixed"
                          | "frontier_gradient"
                          | "nomadic_sphere"
                          | "disputed"
                      )
                    }
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  >
                    <option value="fixed">fixed (Aniq chegara)</option>
                    <option value="frontier_gradient">frontier_gradient</option>
                    <option value="nomadic_sphere">nomadic_sphere (Ko&apos;chmanchi)</option>
                    <option value="disputed">disputed (Nizoli)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Rangi (HEX)</label>
                  <input
                    type="color"
                    value={colorHex}
                    onChange={(e) => setColorHex(e.target.value)}
                    className="w-full h-9 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Vassal bo&apos;lsa ustki imperiya slug (ixtiyoriy)
                  </label>
                  <input
                    value={sovereignSlug}
                    onChange={(e) => setSovereignSlug(e.target.value)}
                    placeholder="masalan: timurid-empire"
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Ilmiy manba (Citation)
                  </label>
                  <input
                    required
                    value={citationTitle}
                    onChange={(e) => setCitationTitle(e.target.value)}
                    className="w-full rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                GIS Override Saqlash & Equal-Area km² Hisoblash
              </button>
            </form>
          )}

          {tab === "tickets" && (
            <div className="space-y-2.5">
              {tickets.length === 0 ? (
                <div className="text-slate-500 dark:text-slate-400 py-8 text-center">
                  Hozircha xabarlar yo&apos;q.
                </div>
              ) : (
                tickets.map((tk) => (
                  <div
                    key={tk.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {tk.user_email}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-amber-700 dark:text-amber-300">
                          {formatJdnLabel(tk.target_jdn, lang)}
                        </span>
                        {tk.polity_slug && (
                          <span className="text-blue-600 dark:text-blue-400">
                            {tk.polity_slug}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-800 dark:text-slate-200">{tk.issue_description}</p>
                      {tk.suggested_citation && (
                        <div className="text-slate-500 dark:text-slate-400">
                          Manba: {tk.suggested_citation}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPrimaryJdn(tk.target_jdn);
                          if (tk.polity_slug) setSelectedPolitySlug(tk.polity_slug);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-blue-700 dark:text-blue-300"
                      >
                        Ko&apos;rish
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/admin/feedback/${tk.id}`, token, {
                            method: "PATCH",
                            body: JSON.stringify({ status: "applied" }),
                          });
                          loadAdminData();
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{tk.status}</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "users" && (
            <div className="space-y-4">
              {storageStatus && (
                <div
                  className={`flex items-start gap-2.5 p-3 rounded-xl border ${
                    storageStatus.is_persistent
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/40 text-emerald-800 dark:text-emerald-200"
                      : "bg-amber-50 dark:bg-amber-950/40 border-amber-500/40 text-amber-800 dark:text-amber-200"
                  }`}
                >
                  {storageStatus.is_persistent ? (
                    <HardDrive className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  )}
                  <div className="leading-relaxed">
                    {storageStatus.is_persistent ? (
                      <>
                        <strong>✓ Doimiy disk ulangan</strong> (<code>{storageStatus.data_dir}</code>) —
                        deploy paytida a&apos;zolar va topshiriqlar saqlanib qoladi.
                      </>
                    ) : (
                      <>
                        <strong>⚠ Vaqtinchalik disk</strong> (<code>{storageStatus.data_dir}</code>) —
                        Railway&apos;da <code>/data</code> Volume ulanmaguncha qayta deploy&apos;da yangi
                        a&apos;zolar o&apos;chib ketishi mumkin.
                      </>
                    )}
                  </div>
                </div>
              )}

              {userError && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-500/40 text-red-700 dark:text-red-200 font-medium">
                  {userError}
                </div>
              )}
              {userNotice && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 font-medium">
                  {userNotice}
                </div>
              )}

              <form
                onSubmit={handleCreateUser}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
              >
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">F.I.Sh.</label>
                  <input
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Muassasa</label>
                  <input
                    value={newInst}
                    onChange={(e) => setNewInst(e.target.value)}
                    className="w-full rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Parol (8+)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    className="w-full rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={newRole}
                    onChange={(e) =>
                      setNewRole(e.target.value as "researcher" | "curator" | "admin")
                    }
                    className="rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-slate-900 dark:text-white"
                  >
                    <option value="researcher">Researcher</option>
                    <option value="curator">Curator</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button
                    type="submit"
                    title="A'zo qo'shish"
                    className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>

              <div className="space-y-1.5">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  const isBusy = busyUserId === u.id;
                  const isEditingPass = editingPassUserId === u.id;
                  const isConfirmingDelete = confirmDeleteUserId === u.id;
                  return (
                    <div
                      key={u.id}
                      className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {u.full_name}
                          </span>
                          {isSelf && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              Siz
                            </span>
                          )}{" "}
                          <span className="text-slate-500 dark:text-slate-400">({u.email})</span>
                          {u.institution && (
                            <span className="text-slate-500 ml-2">• {u.institution}</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            disabled={isSelf || isBusy}
                            value={u.role}
                            onChange={(e) =>
                              void handleUpdateUserRole(
                                u,
                                e.target.value as "researcher" | "curator" | "admin"
                              )
                            }
                            aria-label={`${u.full_name} roli`}
                            className="uppercase text-[10px] font-bold px-2 py-1 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/30 disabled:opacity-60"
                          >
                            <option value="researcher">RESEARCHER</option>
                            <option value="curator">CURATOR</option>
                            <option value="admin">ADMIN</option>
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingPassUserId(isEditingPass ? null : u.id);
                              setEditPassValue("");
                              setConfirmDeleteUserId(null);
                            }}
                            title="Parolni yangilash"
                            className={`p-1.5 rounded border transition ${
                              isEditingPass
                                ? "bg-indigo-600 text-white border-indigo-500"
                                : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            }`}
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>

                          {!isSelf && (
                            isConfirmingDelete ? (
                              <div className="flex items-center gap-1 pl-1">
                                <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                                  O&apos;chirish?
                                </span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteUser(u)}
                                  className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-bold text-[11px] disabled:opacity-50"
                                >
                                  Ha
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-[11px]"
                                >
                                  Yo&apos;q
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setConfirmDeleteUserId(u.id);
                                  setEditingPassUserId(null);
                                }}
                                title="A'zoni o'chirish"
                                className="p-1.5 rounded bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/60 hover:bg-red-100 dark:hover:bg-red-900/60 disabled:opacity-50 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {isEditingPass && (
                        <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <input
                            type="password"
                            minLength={8}
                            value={editPassValue}
                            onChange={(e) => setEditPassValue(e.target.value)}
                            placeholder="Yangi parol (kamida 8 belgi)"
                            className="flex-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleResetPassword(u)}
                            className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold disabled:opacity-50"
                          >
                            Saqlash
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingPassUserId(null);
                              setEditPassValue("");
                            }}
                            className="px-2.5 py-1.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                          >
                            Bekor
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {tab === "pro" && (
            <div className="space-y-4">
              {adminProStatus && (
                <div
                  className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                    adminProStatus.free_pro_active
                      ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        {adminProStatus.free_pro_active
                          ? `Bepul Pro ochiq • Qoldi: ${
                              formatCountdown(adminProStatus.remaining_seconds, "uz").long
                            }`
                          : "Bepul Pro muddati yopiq (hozir Freemium + Kontakt rejimi)"}
                      </div>
                      {adminProStatus.free_pro_until && (
                        <div className="text-[11px] opacity-80 mt-0.5">
                          Tugash vaqti:{" "}
                          {new Date(adminProStatus.free_pro_until).toLocaleString("uz-UZ")}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={proBusy}
                  onClick={() =>
                    void handleUpdateProAccess(
                      { grant_days: 3 },
                      "✓ Bepul Pro kirish 3 kunga (72 soat) qayta ochildi!"
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50"
                >
                  3 kunga ochish (72 soat)
                </button>
                <button
                  type="button"
                  disabled={proBusy}
                  onClick={() =>
                    void handleUpdateProAccess(
                      { extend_hours: 24 },
                      "✓ Muddat +24 soatga uzaytirildi!"
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold disabled:opacity-50"
                >
                  +1 kun uzaytirish
                </button>
                <button
                  type="button"
                  disabled={proBusy}
                  onClick={() =>
                    void handleUpdateProAccess(
                      { free_pro_enabled: false },
                      "✓ Bepul Pro yopildi — endi Freemium va Kontakt ma'lumotlari ko'rinadi."
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-red-600/90 hover:bg-red-500 text-white font-bold disabled:opacity-50"
                >
                  Hozir yopish (Freemium)
                </button>
              </div>

              {proError && (
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/40 text-red-700 dark:text-red-300 font-semibold">
                  {proError}
                </div>
              )}
              {proNotice && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-semibold">
                  {proNotice}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const isoUntil = proUntilLocal
                    ? new Date(proUntilLocal).toISOString()
                    : null;
                  void handleUpdateProAccess(
                    {
                      free_pro_enabled: proEnabled,
                      free_pro_until: isoUntil,
                      promo_title_uz: promoTitleUz.trim() || undefined,
                      contact: {
                        telegram_handle: contactTelegram,
                        telegram_url: "",
                        phone: contactPhone,
                        email: contactEmail,
                        channel_handle: contactChannel,
                        channel_url: "",
                      },
                    },
                    "✓ Pro taymer va bog'lanish ma'lumotlari saqlandi!"
                  );
                }}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center gap-2 sm:col-span-2 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={proEnabled}
                      onChange={(e) => setProEnabled(e.target.checked)}
                      className="rounded border-slate-400"
                    />
                    <span>Bepul Pro taymer faol (o&apos;quvchilar va mehmonlar uchun ochiq)</span>
                  </label>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      Tugash sanasi va vaqti
                    </label>
                    <input
                      type="datetime-local"
                      value={proUntilLocal}
                      onChange={(e) => setProUntilLocal(e.target.value)}
                      className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      Banner sarlavhasi (O&apos;zbekcha)
                    </label>
                    <input
                      type="text"
                      value={promoTitleUz}
                      onChange={(e) => setPromoTitleUz(e.target.value)}
                      placeholder="3 kunlik bepul Pro kirish ochiq!"
                      className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    Bog&apos;lanish ma&apos;lumotlari (3 kundan keyin /pro sahifasida ko&apos;rinadi)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1">
                        Telegram Admin (@username)
                      </label>
                      <input
                        type="text"
                        value={contactTelegram}
                        onChange={(e) => setContactTelegram(e.target.value)}
                        placeholder="@username"
                        className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1">
                        Telefon raqami
                      </label>
                      <input
                        type="text"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="+998 90 ..."
                        className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1">
                        Email manzil
                      </label>
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="info@tarixiy-xarita.uz"
                        className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1">
                        Telegram kanal (@kanal)
                      </label>
                      <input
                        type="text"
                        value={contactChannel}
                        onChange={(e) => setContactChannel(e.target.value)}
                        placeholder="@chronoatlas_uz"
                        className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={proBusy}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold disabled:opacity-50"
                >
                  {proBusy ? "Saqlanmoqda..." : "Saqlash"}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
