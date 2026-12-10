"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, PenTool, UserPlus, X } from "lucide-react";
import { apiFetch, type AuthUser } from "@/lib/api";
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
    lang,
    adminVertices,
    setAdminDrawMode,
    clearAdminVertices,
    setPrimaryJdn,
    setSelectedPolitySlug,
  } = useAtlasStore();

  const [tab, setTab] = useState<"gis" | "tickets" | "users">("gis");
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
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newInst, setNewInst] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRole, setNewRole] = useState<"researcher" | "curator" | "admin">("researcher");

  const loadAdminData = async () => {
    if (!token) return;
    const [fbRes, usrRes] = await Promise.all([
      apiFetch<{ tickets: FeedbackTicket[] }>("/admin/feedback", token),
      apiFetch<{ users: AuthUser[] }>("/admin/users", token),
    ]);
    setTickets(fbRes.tickets);
    setUsers(usrRes.users);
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
    loadAdminData();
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
              <form
                onSubmit={handleCreateUser}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-5 gap-2.5 items-end"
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
                    className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>

              <div className="space-y-1.5">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {u.full_name}
                      </span>{" "}
                      <span className="text-slate-500 dark:text-slate-400">({u.email})</span>
                      {u.institution && (
                        <span className="text-slate-500 ml-2">• {u.institution}</span>
                      )}
                    </div>
                    <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                      {u.role}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
