"use client";

import React, { useEffect, useState } from "react";
import { Bookmark, Download, MapPin, Trash2, X } from "lucide-react";
import { useProAccess } from "@/hooks/useProAccess";
import { apiFetch, type AtlasBundle } from "@/lib/api";
import {
  exportActiveCsv,
  exportActiveGeoJson,
  exportActiveSvg,
  exportMapCanvasPng,
} from "@/lib/exporters";
import { formatJdnLabel } from "@/lib/jdn";
import { t } from "@/lib/i18n";
import {
  useAtlasStore,
  type CameraState,
  type CompareMode,
  type LayerId,
} from "@/store/useAtlasStore";

interface SavedBookmark {
  id: string;
  title: string;
  primary_jdn: number;
  compare_jdn: number | null;
  compare_mode: CompareMode;
  active_layers: LayerId[];
  camera_state: CameraState;
}

export interface SavedNote {
  id: string;
  title: string;
  body: string;
  target_jdn: number;
  lng: number;
  lat: number;
}

interface WorkspaceModalProps {
  open: boolean;
  onClose: () => void;
  bundle: AtlasBundle | null;
  notes: SavedNote[];
  onRefreshNotes: () => void;
}

export function WorkspaceModal({
  open,
  onClose,
  bundle,
  notes,
  onRefreshNotes,
}: WorkspaceModalProps) {
  const {
    token,
    lang,
    theme,
    primaryJdn,
    compareJdn,
    compareMode,
    activeLayers,
    camera,
    pendingNoteCoords,
    setPrimaryJdn,
    setCompareJdn,
    setCompareMode,
    setActiveLayers,
    setCamera,
    setPinNoteMode,
    setPendingNoteCoords,
  } = useAtlasStore();

  const { freeProActive } = useProAccess();
  const canPersist = Boolean(token || freeProActive);
  const [tab, setTab] = useState<"bookmarks" | "notes" | "export">("bookmarks");
  const [bookmarks, setBookmarks] = useState<SavedBookmark[]>([]);
  const [bmTitle, setBmTitle] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  const loadBookmarks = async () => {
    if (!canPersist) return;
    const res = await apiFetch<{ bookmarks: SavedBookmark[] }>("/workspace/bookmarks", token);
    setBookmarks(res.bookmarks);
  };

  useEffect(() => {
    if (open) {
      loadBookmarks();
      if (pendingNoteCoords) setTab("notes");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingNoteCoords]);

  if (!open) return null;

  const handleSaveBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPersist || !bmTitle.trim()) return;
    await apiFetch("/workspace/bookmarks", token, {
      method: "POST",
      body: JSON.stringify({
        title: bmTitle,
        primary_jdn: primaryJdn,
        compare_jdn: compareMode !== "none" ? compareJdn : null,
        compare_mode: compareMode,
        active_layers: activeLayers,
        camera_state: camera,
      }),
    });
    setBmTitle("");
    loadBookmarks();
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPersist || !noteTitle.trim() || !noteBody.trim()) return;
    const coords = pendingNoteCoords || { lng: camera.lng, lat: camera.lat };
    await apiFetch("/workspace/notes", token, {
      method: "POST",
      body: JSON.stringify({
        title: noteTitle,
        body: noteBody,
        target_jdn: primaryJdn,
        lng: coords.lng,
        lat: coords.lat,
      }),
    });
    setNoteTitle("");
    setNoteBody("");
    setPendingNoteCoords(null);
    onRefreshNotes();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {(["bookmarks", "notes", "export"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  tab === k
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {k === "bookmarks"
                  ? t(lang, "bookmarksTab")
                  : k === "notes"
                  ? t(lang, "notesTab")
                  : t(lang, "exportTab")}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {tab === "bookmarks" && (
            <>
              <form onSubmit={handleSaveBookmark} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={bmTitle}
                  onChange={(e) => setBmTitle(e.target.value)}
                  placeholder={
                    lang === "uz"
                      ? "Masalan: Temuriylar va Usmonlilar Anqara jangi arafasida (1402)"
                      : "e.g., Timurid vs Ottoman Empire before Battle of Ankara (1402)"
                  }
                  className="flex-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>{t(lang, "saveCurrentView")}</span>
                </button>
              </form>

              <div className="space-y-2">
                {bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white text-sm">
                        {bm.title}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatJdnLabel(bm.primary_jdn, lang)} • Mode: {bm.compare_mode}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPrimaryJdn(bm.primary_jdn);
                          if (bm.compare_jdn) setCompareJdn(bm.compare_jdn);
                          setCompareMode(bm.compare_mode);
                          setActiveLayers(bm.active_layers);
                          setCamera(bm.camera_state);
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-blue-600/15 border border-blue-500/40 text-blue-700 dark:text-blue-300 font-semibold"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/workspace/bookmarks/${bm.id}`, token, {
                            method: "DELETE",
                          });
                          loadBookmarks();
                        }}
                        className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === "notes" && (
            <>
              <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 rounded-xl">
                <div className="text-slate-700 dark:text-slate-300">
                  {pendingNoteCoords
                    ? `Koordinata tanlandi: [${pendingNoteCoords.lng}, ${pendingNoteCoords.lat}]`
                    : lang === "uz"
                    ? "Xaritadan aniq koordinatani tanlashingiz yoki joriy markazga saqlashingiz mumkin."
                    : "Pick exact coordinate on map or attach note to current viewport center."}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPinNoteMode(true);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{t(lang, "pinNoteOnMap")}</span>
                </button>
              </div>

              <form onSubmit={handleSaveNote} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder={lang === "uz" ? "Eslatma sarlavhasi..." : "Research note title..."}
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                />
                <textarea
                  required
                  rows={3}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder={
                    lang === "uz"
                      ? "Tadqiqot qaydnomasi va manba izohi..."
                      : "Detailed historiographical note & archival reference..."
                  }
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                >
                  Save Geo-Note ({formatJdnLabel(primaryJdn, lang)})
                </button>
              </form>

              <div className="space-y-2">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-amber-700 dark:text-amber-300 text-sm">
                        {n.title}
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 mt-1">{n.body}</p>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {formatJdnLabel(n.target_jdn, lang)} • [{n.lng}, {n.lat}]
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPrimaryJdn(n.target_jdn);
                          setCamera({ lng: n.lng, lat: n.lat, zoom: 4.5 });
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-blue-700 dark:text-blue-300"
                      >
                        Go
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/workspace/notes/${n.id}`, token, {
                            method: "DELETE",
                          });
                          onRefreshNotes();
                        }}
                        className="p-1.5 rounded bg-slate-200 dark:bg-slate-800 text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === "export" && bundle && (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => exportMapCanvasPng(primaryJdn, lang)}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left space-y-1 transition"
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                  <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>PNG Nashr Snapshot</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Joriy 2D/3D xarita tasvirini sana va ChronoAtlas tamg&apos;asi bilan yuklab olish.
                </p>
              </button>

              <button
                type="button"
                onClick={() => exportActiveSvg(bundle, primaryJdn, lang, theme)}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left space-y-1 transition"
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                  <Download className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>SVG Vektor Xarita</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Ilmiy maqola va kitoblarda Illustrator / Inkscape orqali tahrirlash uchun.
                </p>
              </button>

              <button
                type="button"
                onClick={() => exportActiveGeoJson(bundle, primaryJdn)}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left space-y-1 transition"
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>GeoJSON (QGIS / PostGIS)</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Tanlangan davrdagi barcha faol poligonlar va atributlarni GIS tahlil uchun eksport qilish.
                </p>
              </button>

              <button
                type="button"
                onClick={() => exportActiveCsv(bundle, primaryJdn, lang)}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left space-y-1 transition"
              >
                <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
                  <Download className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span>CSV Jadval (km² & Siyosat)</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Excel, Python yoki R muhitida statistik tahlil qilish uchun haqiqiy maydonlar jadvali.
                </p>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
