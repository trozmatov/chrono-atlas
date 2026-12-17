import type { GdpCountrySeries } from "@/lib/gdpUtils";

export type { GdpCountrySeries };

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8010/api";

export function getWsBaseUrl(): string {
  const base = API_BASE.replace(/\/api\/?$/, "");
  if (base.startsWith("https://")) {
    return "wss://" + base.slice("https://".length);
  }
  if (base.startsWith("http://")) {
    return "ws://" + base.slice("http://".length);
  }
  return base;
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  institution: string;
  role: "researcher" | "curator" | "admin";
  preferred_lang: "uz" | "en";
}

export interface ProContactInfo {
  telegram_handle: string;
  telegram_url: string;
  phone: string;
  email: string;
  channel_handle: string;
  channel_url: string;
}

export interface PlatformAccessState {
  free_pro_enabled: boolean;
  free_pro_active: boolean;
  free_pro_until: string | null;
  remaining_seconds: number;
  server_now: string;
  promo_title_uz: string;
  promo_title_en: string;
  contact: ProContactInfo | null;
}

export function getOrCreateTrialId(): string {
  if (typeof window === "undefined") return "ssr-trial-guest";
  const key = "chronoatlas_trial_id";
  let existing = window.localStorage.getItem(key) || "";
  if (existing.length >= 8) return existing;
  const generated =
    typeof window.crypto !== "undefined" && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  window.localStorage.setItem(key, generated);
  return generated;
}

export interface PolityMeta {
  slug: string;
  name_uz: string;
  name_en: string;
  entity_type: string;
  founded_jdn: number;
  dissolved_jdn: number;
  color_hex: string;
  capital_uz: string;
  capital_en: string;
  wikidata_qid: string;
  summary_uz: string;
  summary_en: string;
}

export interface EpochIndexEntry {
  chunk_id: string;
  start_year: number;
  end_year: number;
  min_jdn: number;
  max_jdn: number;
  feature_count: number;
}

export interface EpochChunkPayload {
  chunk_id: string;
  territories: GeoJSON.FeatureCollection;
  territory_labels: GeoJSON.FeatureCollection;
}

export interface AllianceMember {
  iso: string;
  joined: number;
  left: number | null;
  role: "founder" | "member" | "observer";
}

export interface AllianceMilestone {
  year: number;
  label_uz: string;
  label_en: string;
}

export interface AllianceDef {
  id: string;
  category: "military" | "political_economic" | "regional" | "historical";
  name_uz: string;
  name_en: string;
  short_uz: string;
  short_en: string;
  description_uz: string;
  description_en: string;
  hq_uz: string;
  hq_en: string;
  color_hex: string;
  founded_year: number;
  dissolved_year: number | null;
  founded_jdn: number;
  dissolved_jdn: number;
  focus_center: [number, number];
  focus_zoom: number;
  milestones: AllianceMilestone[];
  members: AllianceMember[];
}

export interface AtlasBundle {
  epochs_index?: EpochIndexEntry[];
  initial_chunk_id?: string;
  polities_meta: PolityMeta[];
  territories: GeoJSON.FeatureCollection;
  territory_labels: GeoJSON.FeatureCollection;
  military_events: GeoJSON.FeatureCollection;
  trade_routes: GeoJSON.FeatureCollection;
  cultural_layers: GeoJSON.FeatureCollection;
  demographics_points: GeoJSON.FeatureCollection;
  alliances?: AllianceDef[];
  gdp_series?: GdpCountrySeries[];
}

export async function apiFetch<T>(
  path: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  } else if (typeof window !== "undefined") {
    headers["X-Trial-Id"] = getOrCreateTrialId();
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    let msg = `API Error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody.detail) msg = errBody.detail;
    } catch {
      // ignore parse error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}
