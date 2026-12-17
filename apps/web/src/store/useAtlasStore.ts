import { create } from "zustand";
import type { AuthUser, PlatformAccessState } from "@/lib/api";
import type { GdpMetric } from "@/lib/gdpUtils";
import { dateToJdn, type DatePrecision, type Language } from "@/lib/jdn";

export type CompareMode = "none" | "split" | "swipe" | "diff";
export type ProjectionMode = "globe" | "mercator";
export type ThemeMode = "light" | "dark";
export type LayerId =
  | "polities"
  | "military"
  | "trade"
  | "demographics"
  | "culture"
  | "alliances";
export type CultureFilter = "all" | "religion" | "language";

export interface CameraState {
  lng: number;
  lat: number;
  zoom: number;
}

interface AtlasState {
  token: string | null;
  user: AuthUser | null;
  proAccess: PlatformAccessState | null;
  proAccessLoaded: boolean;
  proClockOffsetMs: number;
  lang: Language;
  theme: ThemeMode;
  projectionMode: ProjectionMode;
  primaryJdn: number;
  compareJdn: number;
  datePrecision: DatePrecision;
  compareMode: CompareMode;
  diffPolitySlug: string;
  activeLayers: LayerId[];
  cultureFilter: CultureFilter;
  selectedPolitySlug: string | null;
  selectedAllianceId: string | null;
  gdpMetric: GdpMetric;
  selectedGdpIso: string | null;
  camera: CameraState;
  pinNoteMode: boolean;
  pendingNoteCoords: { lng: number; lat: number } | null;
  adminDrawMode: boolean;
  adminVertices: [number, number][];

  setAuth: (token: string | null, user: AuthUser | null) => void;
  setProAccess: (data: PlatformAccessState) => void;
  logout: () => void;
  setLang: (lang: Language) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setProjectionMode: (mode: ProjectionMode) => void;
  setPrimaryJdn: (jdn: number) => void;
  setCompareJdn: (jdn: number) => void;
  setDatePrecision: (p: DatePrecision) => void;
  setCompareMode: (mode: CompareMode) => void;
  setDiffPolitySlug: (slug: string) => void;
  toggleLayer: (layer: LayerId) => void;
  setActiveLayers: (layers: LayerId[]) => void;
  setCultureFilter: (filter: CultureFilter) => void;
  setSelectedPolitySlug: (slug: string | null) => void;
  setSelectedAllianceId: (id: string | null) => void;
  setGdpMetric: (metric: GdpMetric) => void;
  setSelectedGdpIso: (iso: string | null) => void;
  setCamera: (cam: CameraState) => void;
  setPinNoteMode: (active: boolean) => void;
  setPendingNoteCoords: (coords: { lng: number; lat: number } | null) => void;
  setAdminDrawMode: (active: boolean) => void;
  addAdminVertex: (coord: [number, number]) => void;
  clearAdminVertices: () => void;
}

export const useAtlasStore = create<AtlasState>((set) => ({
  token: null,
  user: null,
  proAccess: null,
  proAccessLoaded: false,
  proClockOffsetMs: 0,
  lang: "uz",
  theme: "light",
  projectionMode: "globe",
  // Default start at 1402 CE (Peak of Timurid Empire, Ottoman Empire, Golden Horde, Silk Road)
  primaryJdn: dateToJdn(1402, 7, 20),
  compareJdn: dateToJdn(1378, 1, 1),
  datePrecision: "year",
  compareMode: "none",
  diffPolitySlug: "timurid-empire",
  activeLayers: ["polities", "military", "trade"],
  cultureFilter: "all",
  selectedPolitySlug: null,
  selectedAllianceId: null,
  gdpMetric: "gdp_b",
  selectedGdpIso: null,
  camera: { lng: 62.5, lat: 38.5, zoom: 3.3 },
  pinNoteMode: false,
  pendingNoteCoords: null,
  adminDrawMode: false,
  adminVertices: [],

  setAuth: (token, user) =>
    set((state) => ({
      token,
      user,
      lang: user?.preferred_lang || state.lang,
    })),
  setProAccess: (data) => {
    const parsedNow = Date.parse(data.server_now);
    const offset = Number.isFinite(parsedNow) ? parsedNow - Date.now() : 0;
    set({
      proAccess: data,
      proAccessLoaded: true,
      proClockOffsetMs: offset,
    });
  },
  logout: () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("chronoatlas_token");
    }
    set({ token: null, user: null });
  },
  setLang: (lang) => set({ lang }),
  setTheme: (theme) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("chronoatlas_theme", theme);
      document.documentElement.classList.toggle("dark", theme === "dark");
    }
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === "light" ? "dark" : "light";
      if (typeof window !== "undefined") {
        window.localStorage.setItem("chronoatlas_theme", next);
        document.documentElement.classList.toggle("dark", next === "dark");
      }
      return { theme: next };
    }),
  setProjectionMode: (projectionMode) => set({ projectionMode }),
  setPrimaryJdn: (primaryJdn) => set({ primaryJdn }),
  setCompareJdn: (compareJdn) => set({ compareJdn }),
  setDatePrecision: (datePrecision) => set({ datePrecision }),
  setCompareMode: (compareMode) => set({ compareMode }),
  setDiffPolitySlug: (diffPolitySlug) => set({ diffPolitySlug }),
  toggleLayer: (layer) =>
    set((state) => ({
      activeLayers: state.activeLayers.includes(layer)
        ? state.activeLayers.filter((l) => l !== layer)
        : [...state.activeLayers, layer],
    })),
  setActiveLayers: (activeLayers) => set({ activeLayers }),
  setCultureFilter: (cultureFilter) => set({ cultureFilter }),
  setSelectedPolitySlug: (selectedPolitySlug) => set({ selectedPolitySlug }),
  setSelectedAllianceId: (selectedAllianceId) => set({ selectedAllianceId }),
  setGdpMetric: (gdpMetric) => set({ gdpMetric }),
  setSelectedGdpIso: (selectedGdpIso) => set({ selectedGdpIso }),
  setCamera: (camera) => set({ camera }),
  setPinNoteMode: (pinNoteMode) => set({ pinNoteMode }),
  setPendingNoteCoords: (pendingNoteCoords) =>
    set({ pendingNoteCoords, pinNoteMode: false }),
  setAdminDrawMode: (adminDrawMode) => set({ adminDrawMode }),
  addAdminVertex: (coord) =>
    set((state) => ({ adminVertices: [...state.adminVertices, coord] })),
  clearAdminVertices: () => set({ adminVertices: [] }),
}));
