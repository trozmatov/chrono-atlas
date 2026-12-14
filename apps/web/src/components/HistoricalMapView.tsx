"use client";

import React, { useEffect, useRef } from "react";
import maplibregl, {
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  apiFetch,
  type AllianceDef,
  type AtlasBundle,
  type EpochChunkPayload,
  type EpochIndexEntry,
} from "@/lib/api";
import {
  buildEnhancedMilitaryData,
  createCampaignChevronImage,
  createCampaignTipImage,
} from "@/lib/campaignCurves";
import {
  buildGdpYearSnapshots,
  formatGdpUsd,
  formatPerCapita,
  getGdpChoroplethColor,
  type GdpCountrySeries,
  type GdpMetric,
} from "@/lib/gdpUtils";
import {
  CARTOGRAPHY_PALETTES,
  createHistoricalBasemapStyle,
} from "@/lib/historicalBasemap";
import { formatJdnLabel, jdnToDate, type DatePrecision, type Language } from "@/lib/jdn";
import {
  useAtlasStore,
  type CameraState,
  type CultureFilter,
  type LayerId,
  type ProjectionMode,
  type ThemeMode,
} from "@/store/useAtlasStore";

interface ResearchNotePin {
  id: string;
  title: string;
  body: string;
  target_jdn: number;
  lng: number;
  lat: number;
}

export interface FocusedMilitaryEvent {
  id: string;
  lng: number;
  lat: number;
  name_uz: string;
  name_en: string;
  outcome_uz: string;
  outcome_en: string;
  belligerents: string;
  event_type: string;
  seq: number;
}

interface HistoricalMapViewProps {
  instanceId: string;
  jdn: number;
  datePrecision: DatePrecision;
  lang: Language;
  projectionMode: ProjectionMode;
  activeLayers: LayerId[];
  bundle: AtlasBundle | null;
  diffGeoJson?: GeoJSON.FeatureCollection | null;
  notes?: ResearchNotePin[];
  adminVertices?: [number, number][];
  selectedPolitySlug: string | null;
  focusedMilitaryEvent?: FocusedMilitaryEvent | null;
  camera: CameraState;
  onCameraMove?: (cam: CameraState) => void;
  onSelectPolity?: (slug: string) => void;
  onEmptyClick?: () => void;
  onMapCoordinateClick?: (coords: { lng: number; lat: number }) => boolean;
  badgeText?: string;
}

// Shared in-memory epoch cache so Split-Screen, Swipe, and Timeline scrubbing never re-fetch chunks
const epochChunkCache = new Map<
  string,
  { territories: GeoJSON.FeatureCollection; territory_labels: GeoJSON.FeatureCollection }
>();
const inflightEpochs = new Map<
  string,
  Promise<{ territories: GeoJSON.FeatureCollection; territory_labels: GeoJSON.FeatureCollection }>
>();

function resolveChunkId(jdn: number, epochs?: EpochIndexEntry[]): string | null {
  if (!epochs || epochs.length === 0) return null;
  for (const ep of epochs) {
    if (jdn >= ep.min_jdn && jdn <= ep.max_jdn) {
      return ep.chunk_id;
    }
  }
  if (jdn < epochs[0].min_jdn) return epochs[0].chunk_id;
  return epochs[epochs.length - 1].chunk_id;
}

function jdnFilter(jdn: number, extra?: ExpressionSpecification): FilterSpecification {
  const base: FilterSpecification = [
    "all",
    ["<=", ["get", "start_jdn"], jdn],
    [">=", ["get", "end_jdn"], jdn],
  ];
  if (extra) {
    return ["all", ["<=", ["get", "start_jdn"], jdn], [">=", ["get", "end_jdn"], jdn], extra];
  }
  return base;
}

function buildCulturalLabelPoints(
  fc?: GeoJSON.FeatureCollection | null
): GeoJSON.FeatureCollection {
  if (!fc || !Array.isArray(fc.features)) {
    return { type: "FeatureCollection", features: [] };
  }
  const pts: GeoJSON.Feature[] = [];
  for (const f of fc.features) {
    const p = (f.properties || {}) as Record<string, unknown>;
    const lng = Number(p.label_lng);
    const lat = Number(p.label_lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    pts.push({
      type: "Feature",
      properties: {
        id: p.id,
        category: p.category,
        short_uz: p.short_uz || p.name_uz || "",
        short_en: p.short_en || p.name_en || "",
        name_uz: p.name_uz || "",
        name_en: p.name_en || "",
        color_hex: p.color_hex || "#8b5cf6",
        start_jdn: p.start_jdn,
        end_jdn: p.end_jdn,
      },
      geometry: { type: "Point", coordinates: [lng, lat] },
    });
  }
  return { type: "FeatureCollection", features: pts };
}

function formatHistoricalYear(year: number | undefined, isUz: boolean): string {
  if (typeof year !== "number" || !Number.isFinite(year)) return "";
  if (year < 0) return isUz ? `mil. avv. ${Math.abs(year)}` : `${Math.abs(year)} BCE`;
  return isUz ? `${year}-yil` : `${year} CE`;
}

let cachedWorldCountries: Map<string, GeoJSON.Feature> | null = null;
let inflightWorldCountries: Promise<Map<string, GeoJSON.Feature>> | null = null;

async function loadWorldCountries(): Promise<Map<string, GeoJSON.Feature>> {
  if (cachedWorldCountries) return cachedWorldCountries;
  if (!inflightWorldCountries) {
    inflightWorldCountries = fetch("/quiz/world.geojson")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load world countries");
        return res.json() as Promise<GeoJSON.FeatureCollection>;
      })
      .then((fc) => {
        const map = new Map<string, GeoJSON.Feature>();
        for (const f of fc.features || []) {
          const iso = String(f.properties?.id || "");
          if (iso) map.set(iso, f);
        }
        cachedWorldCountries = map;
        return map;
      })
      .finally(() => {
        inflightWorldCountries = null;
      });
  }
  return inflightWorldCountries;
}

function isMemberActiveAtYear(
  joined: number,
  left: number | null,
  dissolvedYear: number | null,
  currentYear: number
): boolean {
  if (joined > currentYear) return false;
  if (left === null) return true;
  if (dissolvedYear !== null && left === dissolvedYear) {
    return currentYear <= left;
  }
  return currentYear < left;
}

function buildAlliancesGeoJson(
  alliances: AllianceDef[] | undefined,
  worldMap: Map<string, GeoJSON.Feature> | null,
  currentYear: number,
  selectedAllianceId: string | null
): {
  polygons: GeoJSON.FeatureCollection;
  labels: GeoJSON.FeatureCollection;
} {
  if (!alliances || alliances.length === 0 || !worldMap) {
    return {
      polygons: { type: "FeatureCollection", features: [] },
      labels: { type: "FeatureCollection", features: [] },
    };
  }

  const targets = selectedAllianceId
    ? alliances.filter((a) => a.id === selectedAllianceId)
    : alliances.filter(
        (a) =>
          a.category === "military" &&
          a.founded_year <= currentYear &&
          currentYear <= (a.dissolved_year ?? 2026)
      );

  const features: GeoJSON.Feature[] = [];
  const labelFeatures: GeoJSON.Feature[] = [];
  const labeledIsos = new Set<string>();

  for (const al of targets) {
    const byIso = new Map<string, typeof al.members>();
    for (const mem of al.members) {
      const arr = byIso.get(mem.iso) || [];
      arr.push(mem);
      byIso.set(mem.iso, arr);
    }

    for (const [iso, entries] of byIso.entries()) {
      const country = worldMap.get(iso);
      if (!country) continue;

      const activeEntry = entries.find((m) =>
        isMemberActiveAtYear(m.joined, m.left, al.dissolved_year, currentYear)
      );

      let chosen = activeEntry;
      let status: "new_wave" | "founder" | "member" | "observer" | "exited" = "member";

      if (chosen) {
        if (selectedAllianceId && chosen.joined === currentYear && currentYear !== al.founded_year) {
          status = "new_wave";
        } else if (chosen.role === "observer") {
          status = "observer";
        } else if (chosen.role === "founder") {
          status = "founder";
        } else {
          status = "member";
        }
      } else if (selectedAllianceId) {
        const exitedCandidates = entries
          .filter((m) => m.joined <= currentYear && m.left !== null && currentYear >= m.left)
          .sort((a, b) => (b.left ?? 0) - (a.left ?? 0));
        if (exitedCandidates.length > 0) {
          chosen = exitedCandidates[0];
          status = "exited";
        }
      }

      if (!chosen) continue;

      const countryNameUz = String(country.properties?.name_uz || iso);
      features.push({
        type: "Feature",
        properties: {
          alliance_id: al.id,
          alliance_name_uz: al.name_uz,
          alliance_name_en: al.name_en,
          alliance_short_uz: al.short_uz,
          alliance_short_en: al.short_en,
          hq_uz: al.hq_uz,
          hq_en: al.hq_en,
          color_hex: al.color_hex,
          iso,
          country_name_uz: countryNameUz,
          joined: chosen.joined,
          left: chosen.left ?? "",
          role: chosen.role,
          status,
        },
        geometry: country.geometry,
      });

      if (!labeledIsos.has(iso)) {
        const cLng = Number(country.properties?.lng);
        const cLat = Number(country.properties?.lat);
        if (Number.isFinite(cLng) && Number.isFinite(cLat)) {
          labeledIsos.add(iso);
          labelFeatures.push({
            type: "Feature",
            properties: {
              iso,
              country_name_uz: countryNameUz,
              status,
              area_sq_km: Number(country.properties?.area_sq_km || 0),
            },
            geometry: { type: "Point", coordinates: [cLng, cLat] },
          });
        }
      }
    }
  }

  return {
    polygons: { type: "FeatureCollection", features },
    labels: { type: "FeatureCollection", features: labelFeatures },
  };
}

function buildGdpChoroplethGeoJson(
  series: GdpCountrySeries[] | undefined,
  worldMap: Map<string, GeoJSON.Feature> | null,
  currentYear: number,
  metric: GdpMetric,
  selectedIso: string | null,
  lang: Language
): {
  polygons: GeoJSON.FeatureCollection;
  labels: GeoJSON.FeatureCollection;
} {
  if (!series || series.length === 0 || !worldMap || currentYear < 1820) {
    return {
      polygons: { type: "FeatureCollection", features: [] },
      labels: { type: "FeatureCollection", features: [] },
    };
  }

  const snapshots = buildGdpYearSnapshots(series, currentYear, metric);
  const polyFeatures: GeoJSON.Feature[] = [];
  const labelFeatures: GeoJSON.Feature[] = [];

  for (const snap of snapshots) {
    const country = worldMap.get(snap.iso);
    if (!country) continue;
    const isSelected = snap.iso === selectedIso;
    const val = metric === "gdp_b" ? snap.gdp_b : snap.per_capita;
    const formatted =
      metric === "gdp_b" ? formatGdpUsd(snap.gdp_b) : formatPerCapita(snap.per_capita);
    const title = lang === "uz" ? snap.name_uz : snap.name_en;
    const labelText = `${title}\n${formatted}`;

    polyFeatures.push({
      type: "Feature",
      properties: {
        iso: snap.iso,
        name_uz: snap.name_uz,
        name_en: snap.name_en,
        gdp_b: snap.gdp_b,
        per_capita: snap.per_capita,
        pop_m: snap.pop_m,
        rank: snap.rank,
        growth_10y_pct: snap.growth_10y_pct,
        year: currentYear,
        fill_color: isSelected ? "#f59e0b" : getGdpChoroplethColor(val, metric),
        is_selected: isSelected,
      },
      geometry: country.geometry,
    });

    labelFeatures.push({
      type: "Feature",
      properties: {
        iso: snap.iso,
        rank: snap.rank,
        is_selected: isSelected,
        label_text: labelText,
      },
      geometry: {
        type: "Point",
        coordinates: snap.center,
      },
    });
  }

  return {
    polygons: { type: "FeatureCollection", features: polyFeatures },
    labels: { type: "FeatureCollection", features: labelFeatures },
  };
}

function registerCampaignArrowImages(map: maplibregl.Map, activeTheme: ThemeMode): void {
  const halo = activeTheme === "light" ? "#fffbeb" : "#0f172a";
  const fill = activeTheme === "light" ? "#dc2626" : "#f97316";

  const chevron = createCampaignChevronImage(halo, fill);
  if (chevron) {
    if (map.hasImage("campaign-chevron")) map.removeImage("campaign-chevron");
    map.addImage("campaign-chevron", chevron, { pixelRatio: 2 });
  }

  const tip = createCampaignTipImage(halo, fill);
  if (tip) {
    if (map.hasImage("campaign-tip")) map.removeImage("campaign-tip");
    map.addImage("campaign-tip", tip, { pixelRatio: 2 });
  }
}

export function HistoricalMapView({
  instanceId,
  jdn,
  datePrecision,
  lang,
  projectionMode,
  activeLayers,
  bundle,
  diffGeoJson,
  notes = [],
  adminVertices = [],
  selectedPolitySlug,
  focusedMilitaryEvent,
  camera,
  onCameraMove,
  onSelectPolity,
  onEmptyClick,
  onMapCoordinateClick,
  badgeText,
}: HistoricalMapViewProps) {
  const token = useAtlasStore((s) => s.token);
  const theme = useAtlasStore((s) => s.theme);
  const cultureFilter = useAtlasStore((s) => s.cultureFilter);
  const selectedAllianceId = useAtlasStore((s) => s.selectedAllianceId);
  const gdpMetric = useAtlasStore((s) => s.gdpMetric);
  const selectedGdpIso = useAtlasStore((s) => s.selectedGdpIso);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const suppressMoveRef = useRef(false);
  const loadedChunkIdRef = useRef<string | null>(null);
  const activePopupRef = useRef<maplibregl.Popup | null>(null);
  const popupOwnerLayerRef = useRef<
    "military" | "culture" | "trade" | "demographics" | "alliances" | null
  >(null);

  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const diffRef = useRef(diffGeoJson);
  diffRef.current = diffGeoJson;
  const latestStateRef = useRef({
    jdn,
    activeLayers,
    cultureFilter,
    selectedAllianceId,
    gdpMetric,
    selectedGdpIso,
    lang,
    theme,
    selectedPolitySlug,
    projectionMode,
    notes,
    adminVertices,
  });
  latestStateRef.current = {
    jdn,
    activeLayers,
    cultureFilter,
    selectedAllianceId,
    gdpMetric,
    selectedGdpIso,
    lang,
    theme,
    selectedPolitySlug,
    projectionMode,
    notes,
    adminVertices,
  };

  const coordClickRef = useRef(onMapCoordinateClick);
  coordClickRef.current = onMapCoordinateClick;
  const selectPolityRef = useRef(onSelectPolity);
  selectPolityRef.current = onSelectPolity;
  const emptyClickRef = useRef(onEmptyClick);
  emptyClickRef.current = onEmptyClick;
  const cameraMoveRef = useRef(onCameraMove);
  cameraMoveRef.current = onCameraMove;

  const ensureEpochChunkForMap = async (map: maplibregl.Map, targetJdn: number) => {
    const curBundle = bundleRef.current;
    if (!curBundle) return;

    const targetChunkId = resolveChunkId(targetJdn, curBundle.epochs_index);
    if (!targetChunkId) return;

    if (loadedChunkIdRef.current === targetChunkId && epochChunkCache.has(targetChunkId)) {
      return;
    }

    let payload = epochChunkCache.get(targetChunkId);
    if (!payload) {
      let pending = inflightEpochs.get(targetChunkId);
      if (!pending) {
        pending = apiFetch<EpochChunkPayload>(
          `/atlas/epochs/${targetChunkId}`,
          tokenRef.current
        ).then((res) => {
          const entry = {
            territories: res.territories,
            territory_labels: res.territory_labels,
          };
          epochChunkCache.set(targetChunkId, entry);
          inflightEpochs.delete(targetChunkId);
          return entry;
        });
        inflightEpochs.set(targetChunkId, pending);
      }
      try {
        payload = await pending;
      } catch {
        inflightEpochs.delete(targetChunkId);
        return;
      }
    }

    if (!mapRef.current || !readyRef.current) return;
    // Verify the user is still in this epoch chunk before swapping GeoJSON source
    const latestWanted = resolveChunkId(
      latestStateRef.current.jdn,
      bundleRef.current?.epochs_index
    );
    if (latestWanted && latestWanted !== targetChunkId) return;

    (map.getSource("territories") as GeoJSONSource | undefined)?.setData(payload.territories);
    (map.getSource("territory-labels") as GeoJSONSource | undefined)?.setData(
      payload.territory_labels
    );
    loadedChunkIdRef.current = targetChunkId;
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: createHistoricalBasemapStyle(latestStateRef.current.theme),
      center: [camera.lng, camera.lat],
      zoom: camera.zoom,
      attributionControl: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });

    mapRef.current = map;

    map.on("load", () => {
      map.setProjection({ type: latestStateRef.current.projectionMode });

      const liveBundle = bundleRef.current;
      if (liveBundle?.initial_chunk_id) {
        epochChunkCache.set(liveBundle.initial_chunk_id, {
          territories: liveBundle.territories,
          territory_labels: liveBundle.territory_labels,
        });
        loadedChunkIdRef.current = liveBundle.initial_chunk_id;
      }

      const emptyFc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
      map.addSource("territories", { type: "geojson", data: liveBundle?.territories || emptyFc });
      map.addSource("territory-labels", {
        type: "geojson",
        data: liveBundle?.territory_labels || emptyFc,
      });
      map.addSource("cultural", { type: "geojson", data: liveBundle?.cultural_layers || emptyFc });
      map.addSource("cultural-labels", {
        type: "geojson",
        data: buildCulturalLabelPoints(liveBundle?.cultural_layers),
      });
      map.addSource("trade", { type: "geojson", data: liveBundle?.trade_routes || emptyFc });
      const enhancedMil = buildEnhancedMilitaryData(liveBundle?.military_events || emptyFc);
      map.addSource("military", { type: "geojson", data: enhancedMil.military });
      map.addSource("military-campaign-decor", {
        type: "geojson",
        data: enhancedMil.campaignDecor,
      });
      registerCampaignArrowImages(map, latestStateRef.current.theme);
      map.addSource("demographics", {
        type: "geojson",
        data: liveBundle?.demographics_points || emptyFc,
      });
      map.addSource("spatial-diff", { type: "geojson", data: diffRef.current || emptyFc });
      map.addSource("alliances", { type: "geojson", data: emptyFc });
      map.addSource("alliance-labels", { type: "geojson", data: emptyFc });
      map.addSource("gdp-choropleth", { type: "geojson", data: emptyFc });
      map.addSource("gdp-labels", { type: "geojson", data: emptyFc });
      map.addSource("research-notes", { type: "geojson", data: emptyFc });
      map.addSource("admin-draw", { type: "geojson", data: emptyFc });

      // 1. Cultural layer (Religion = solid subtle border, Language = dashed border)
      map.addLayer({
        id: "culture-fill",
        type: "fill",
        source: "cultural",
        paint: {
          "fill-color": ["get", "color_hex"],
          "fill-opacity": 0.22,
        },
      });
      map.addLayer({
        id: "culture-outline-religion",
        type: "line",
        source: "cultural",
        paint: {
          "line-color": ["get", "color_hex"],
          "line-width": 1.5,
          "line-opacity": 0.72,
        },
      });
      map.addLayer({
        id: "culture-outline-language",
        type: "line",
        source: "cultural",
        paint: {
          "line-color": ["get", "color_hex"],
          "line-width": 1.6,
          "line-dasharray": [4, 2.5],
          "line-opacity": 0.78,
        },
      });

      // 2. Polity Territories — Coastline-accurate Cliopatria polygons
      map.addLayer({
        id: "polities-fill",
        type: "fill",
        source: "territories",
        paint: {
          "fill-color": ["get", "color_hex"],
          "fill-opacity": [
            "case",
            ["==", ["get", "border_type"], "nomadic_sphere"],
            0.3,
            ["!=", ["get", "sovereign_slug"], ""],
            0.36,
            0.46,
          ],
        },
      });

      // Natural Lakes & Rivers Overlay above empire fills so Aral Sea, Balkhash, Issyk-Kul,
      // Baikal, Amu Darya, Syr Darya, Nile & Tigris remain crisp physical water features!
      map.addLayer({
        id: "overlay-natural-rivers",
        type: "line",
        source: "ne-rivers",
        paint: {
          "line-color": "#1d385c",
          "line-width": 1.0,
          "line-opacity": 0.72,
        },
      });
      map.addLayer({
        id: "overlay-natural-lakes-fill",
        type: "fill",
        source: "ne-lakes",
        paint: {
          "fill-color": "#081221",
        },
      });
      map.addLayer({
        id: "overlay-natural-lakes-line",
        type: "line",
        source: "ne-lakes",
        paint: {
          "line-color": "#283b57",
          "line-width": 0.9,
        },
      });

      // Fuzzy / Nomadic & Frontier Gradient Halo
      map.addLayer({
        id: "polities-nomadic-halo",
        type: "line",
        source: "territories",
        paint: {
          "line-color": ["get", "color_hex"],
          "line-width": 7,
          "line-blur": 6,
          "line-opacity": 0.8,
        },
      });

      // Fixed State Borders
      map.addLayer({
        id: "polities-fixed-border",
        type: "line",
        source: "territories",
        paint: {
          "line-color": ["get", "color_hex"],
          "line-width": [
            "case",
            ["==", ["get", "polity_slug"], latestStateRef.current.selectedPolitySlug || ""],
            3.2,
            1.5,
          ],
          "line-opacity": 0.95,
        },
      });

      // Vassal / Autonomous Ulus Dashed Suzerain Border
      map.addLayer({
        id: "polities-vassal-border",
        type: "line",
        source: "territories",
        paint: {
          "line-color": [
            "case",
            ["!=", ["get", "sovereign_color"], ""],
            ["get", "sovereign_color"],
            "#f8fafc",
          ],
          "line-width": 2.2,
          "line-dasharray": [2, 2],
        },
      });

      // Alliances & International Blocs (uniform member fill + crisp country borders + gold wave highlight)
      map.addLayer({
        id: "alliances-fill",
        type: "fill",
        source: "alliances",
        paint: {
          "fill-color": [
            "case",
            ["==", ["get", "status"], "exited"],
            "#ef4444",
            ["get", "color_hex"],
          ],
          "fill-opacity": [
            "match",
            ["get", "status"],
            "observer",
            0.22,
            "exited",
            0.06,
            0.78,
          ],
        },
      });
      map.addLayer({
        id: "alliances-outline",
        type: "line",
        source: "alliances",
        filter: ["in", ["get", "status"], ["literal", ["founder", "member"]]],
        paint: {
          "line-color": "#ffffff",
          "line-width": 1.1,
          "line-opacity": 0.75,
        },
      });
      map.addLayer({
        id: "alliances-new-wave-outline",
        type: "line",
        source: "alliances",
        filter: ["==", ["get", "status"], "new_wave"],
        paint: {
          "line-color": "#facc15",
          "line-width": 2.8,
          "line-opacity": 0.98,
        },
      });
      map.addLayer({
        id: "alliances-dashed",
        type: "line",
        source: "alliances",
        filter: ["in", ["get", "status"], ["literal", ["observer", "exited"]]],
        paint: {
          "line-color": [
            "case",
            ["==", ["get", "status"], "exited"],
            "#dc2626",
            ["get", "color_hex"],
          ],
          "line-width": 1.8,
          "line-dasharray": [4, 2.5],
          "line-opacity": 0.9,
        },
      });

      // 2c. Live Country GDP Evolution Choropleth Layer (1820-2025)
      map.addLayer({
        id: "gdp-fill",
        type: "fill",
        source: "gdp-choropleth",
        paint: {
          "fill-color": ["get", "fill_color"],
          "fill-opacity": 0.78,
        },
      });
      map.addLayer({
        id: "gdp-outline",
        type: "line",
        source: "gdp-choropleth",
        paint: {
          "line-color": "#ffffff",
          "line-width": ["case", ["==", ["get", "is_selected"], true], 2.6, 0.9],
          "line-opacity": 0.85,
        },
      });
      map.addLayer({
        id: "gdp-labels",
        type: "symbol",
        source: "gdp-labels",
        minzoom: 2.1,
        layout: {
          "text-field": ["get", "label_text"],
          "text-font": ["Open Sans Bold"],
          "text-size": ["case", ["==", ["get", "is_selected"], true], 12, 10],
          "text-max-width": 10,
          "text-allow-overlap": false,
          "symbol-sort-key": ["get", "rank"],
        },
        paint: {
          "text-color": "#064e3b",
          "text-halo-color": "#f8fafc",
          "text-halo-width": 1.6,
        },
      });

      // Spatial Diff Overlay (Gained = Green, Lost = Red, Retained = Blue)
      map.addLayer({
        id: "spatial-diff-fill",
        type: "fill",
        source: "spatial-diff",
        paint: {
          "fill-color": [
            "match",
            ["get", "diff_type"],
            "gained",
            "#22c55e",
            "lost",
            "#ef4444",
            "retained",
            "#3b82f6",
            "#94a3b8",
          ],
          "fill-opacity": 0.52,
        },
      });
      map.addLayer({
        id: "spatial-diff-line",
        type: "line",
        source: "spatial-diff",
        paint: {
          "line-color": [
            "match",
            ["get", "diff_type"],
            "gained",
            "#4ade80",
            "lost",
            "#f87171",
            "retained",
            "#60a5fa",
            "#cbd5e1",
          ],
          "line-width": 2.0,
        },
      });

      // 3. Trade Routes
      map.addLayer({
        id: "trade-lines",
        type: "line",
        source: "trade",
        paint: {
          "line-color": [
            "match",
            ["get", "route_type"],
            "maritime",
            "#38bdf8",
            "#fbbf24",
          ],
          "line-width": 2.4,
          "line-dasharray": [3, 2],
          "line-opacity": 0.9,
        },
      });

      // 4. Demographics Proportional Circles
      map.addLayer({
        id: "demographics-circles",
        type: "circle",
        source: "demographics",
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["get", "population_est"],
            100_000,
            6,
            500_000,
            10,
            2_000_000,
            15,
            10_000_000,
            21,
            30_000_000,
            27,
          ],
          "circle-color": "#10b981",
          "circle-opacity": 0.42,
          "circle-stroke-color": "#059669",
          "circle-stroke-width": 1.8,
        },
      });

      // 5. Military Campaign Curved Vectors, Directional Arrows & Battle Points
      const initTheme = latestStateRef.current.theme;
      const campaignHalo = initTheme === "light" ? "#fffbeb" : "#0f172a";
      const campaignColor = initTheme === "light" ? "#dc2626" : "#f97316";

      map.addLayer({
        id: "military-campaigns-casing",
        type: "line",
        source: "military",
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": campaignHalo,
          "line-width": 6.2,
          "line-opacity": 0.72,
        },
      });

      map.addLayer({
        id: "military-campaigns",
        type: "line",
        source: "military",
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": campaignColor,
          "line-width": 3.2,
          "line-opacity": 0.94,
        },
      });

      map.addLayer({
        id: "military-campaigns-arrows",
        type: "symbol",
        source: "military",
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 95,
          "icon-image": "campaign-chevron",
          "icon-size": 0.75,
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });

      map.addLayer({
        id: "military-campaigns-origins",
        type: "circle",
        source: "military-campaign-decor",
        paint: {
          "circle-radius": 4.2,
          "circle-color": "#ffffff",
          "circle-stroke-color": campaignColor,
          "circle-stroke-width": 2.2,
        },
      });

      map.addLayer({
        id: "military-campaigns-tips",
        type: "symbol",
        source: "military-campaign-decor",
        layout: {
          "icon-image": "campaign-tip",
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-offset": [0, 10],
          "icon-size": 0.88,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });

      map.addLayer({
        id: "military-battles",
        type: "circle",
        source: "military",
        paint: {
          "circle-radius": 6.5,
          "circle-color": "#ef4444",
          "circle-stroke-color": "#fef2f2",
          "circle-stroke-width": 2,
        },
      });

      map.addLayer({
        id: "military-battle-labels",
        type: "symbol",
        source: "military",
        minzoom: 3.4,
        layout: {
          "text-field": ["get", latestStateRef.current.lang === "uz" ? "name_uz" : "name_en"],
          "text-font": ["Open Sans Regular"],
          "text-size": 11,
          "text-offset": [0, 1.1],
          "text-anchor": "top",
          "text-max-width": 11,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#fecaca",
          "text-halo-color": "#081221",
          "text-halo-width": 1.6,
        },
      });

      // 6. Polity Labels — Dynamic zoom-responsive + area-weighted typography
      map.addLayer({
        id: "polity-labels",
        type: "symbol",
        source: "territory-labels",
        layout: {
          "text-field": ["get", latestStateRef.current.lang === "uz" ? "name_uz" : "name_en"],
          "text-font": ["Open Sans Regular"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            1.5,
            [
              "interpolate",
              ["linear"],
              ["get", "area_sq_km"],
              20_000,
              9,
              500_000,
              11,
              3_000_000,
              13,
            ],
            3.5,
            [
              "interpolate",
              ["linear"],
              ["get", "area_sq_km"],
              20_000,
              12,
              500_000,
              14.5,
              3_000_000,
              17.5,
            ],
            5.5,
            [
              "interpolate",
              ["linear"],
              ["get", "area_sq_km"],
              20_000,
              15.5,
              500_000,
              18.5,
              3_000_000,
              22,
            ],
            8,
            [
              "interpolate",
              ["linear"],
              ["get", "area_sq_km"],
              20_000,
              19,
              500_000,
              22.5,
              3_000_000,
              26,
            ],
          ],
          "text-letter-spacing": 0.03,
          "text-max-width": 12,
          "text-padding": 6,
          "text-allow-overlap": false,
          "symbol-sort-key": ["-", 0, ["get", "area_sq_km"]],
        },
        paint: {
          "text-color": "#f8fafc",
          "text-halo-color": "#081221",
          "text-halo-width": 2.2,
          "text-halo-blur": 0.4,
        },
      });

      // 6b. Cultural & Linguistic Sphere Labels
      map.addLayer({
        id: "culture-labels",
        type: "symbol",
        source: "cultural-labels",
        layout: {
          "text-field": ["get", latestStateRef.current.lang === "uz" ? "short_uz" : "short_en"],
          "text-font": ["Open Sans Regular"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            1.5,
            10.5,
            4,
            13.5,
            7,
            16,
          ],
          "text-max-width": 11,
          "text-padding": 8,
          "text-allow-overlap": false,
          "text-letter-spacing": 0.02,
        },
        paint: {
          "text-color": "#1e293b",
          "text-halo-color": "#f8fafc",
          "text-halo-width": 2.0,
          "text-halo-blur": 0.3,
        },
      });

      // 6c. Alliance Member Country Labels
      map.addLayer({
        id: "alliance-labels",
        type: "symbol",
        source: "alliance-labels",
        layout: {
          "text-field": ["get", "country_name_uz"],
          "text-font": ["Open Sans Regular"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            2,
            9.5,
            4,
            12,
            7,
            14.5,
          ],
          "symbol-sort-key": ["-", 0, ["get", "area_sq_km"]],
          "text-max-width": 9,
          "text-padding": 3,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#ffffff",
          "text-halo-color": "#0f172a",
          "text-halo-width": 1.8,
          "text-halo-blur": 0.3,
        },
      });

      // 7. Researcher Geo-Notes Pins
      map.addLayer({
        id: "notes-pins",
        type: "circle",
        source: "research-notes",
        paint: {
          "circle-radius": 7,
          "circle-color": "#eab308",
          "circle-stroke-color": "#0f172a",
          "circle-stroke-width": 2,
        },
      });

      // 8. Admin GIS Draw Preview
      map.addLayer({
        id: "admin-draw-fill",
        type: "fill",
        source: "admin-draw",
        paint: {
          "fill-color": "#38bdf8",
          "fill-opacity": 0.3,
        },
      });
      map.addLayer({
        id: "admin-draw-line",
        type: "line",
        source: "admin-draw",
        paint: {
          "line-color": "#38bdf8",
          "line-width": 2.5,
        },
      });

      readyRef.current = true;
      applyThemeColors(map, latestStateRef.current.theme);
      applyFiltersAndVisibility(map);
      void ensureEpochChunkForMap(map, latestStateRef.current.jdn);
    });

    map.on("moveend", () => {
      if (suppressMoveRef.current || !cameraMoveRef.current) return;
      const c = map.getCenter();
      cameraMoveRef.current({
        lng: Number(c.lng.toFixed(4)),
        lat: Number(c.lat.toFixed(4)),
        zoom: Number(map.getZoom().toFixed(2)),
      });
    });

    map.on("mousemove", (e) => {
      const hoverHits = map.queryRenderedFeatures(e.point, {
        layers: [
          "military-battles",
          "military-campaigns",
          "military-campaigns-casing",
          "military-campaigns-tips",
          "demographics-circles",
          "gdp-fill",
          "trade-lines",
          "alliances-fill",
          "polities-fill",
          "culture-fill",
        ],
      });
      map.getCanvas().style.cursor = hoverHits.length > 0 ? "pointer" : "";
    });

    map.on("click", (e) => {
      if (coordClickRef.current) {
        const consumed = coordClickRef.current({
          lng: Number(e.lngLat.lng.toFixed(4)),
          lat: Number(e.lngLat.lat.toFixed(4)),
        });
        if (consumed) return;
      }

      const battleFeatures = map.queryRenderedFeatures(e.point, {
        layers: ["military-battles"],
      });
      if (battleFeatures.length > 0) {
        const bp = battleFeatures[0].properties || {};
        const title =
          latestStateRef.current.lang === "uz"
            ? bp.name_uz || bp.name_en
            : bp.name_en || bp.name_uz;
        const outcome =
          latestStateRef.current.lang === "uz"
            ? bp.outcome_uz || bp.outcome_en || ""
            : bp.outcome_en || bp.outcome_uz || "";
        let bellStr = "";
        try {
          const parsed = JSON.parse(String(bp.belligerents || "[]"));
          if (Array.isArray(parsed) && parsed.length > 0) {
            bellStr = `<div style="margin-top:3px;font-size:11px;color:#b91c1c;font-weight:600">${parsed.join(
              " vs "
            )}</div>`;
          }
        } catch {
          // ignore
        }
        activePopupRef.current?.remove();
        popupOwnerLayerRef.current = "military";
        activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "310px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="color:#0f172a;font-size:12px;line-height:1.4">
              <strong>⚔️ ${title}</strong>${bellStr}
              <div style="color:#475569;margin-top:3px">${outcome}</div>
            </div>`
          )
          .addTo(map);
        return;
      }

      const campaignFeatures = map.queryRenderedFeatures(e.point, {
        layers: ["military-campaigns", "military-campaigns-casing", "military-campaigns-tips"],
      });
      if (campaignFeatures.length > 0) {
        const cp = campaignFeatures[0].properties || {};
        const title =
          latestStateRef.current.lang === "uz"
            ? cp.name_uz || cp.name_en
            : cp.name_en || cp.name_uz;
        const outcome =
          latestStateRef.current.lang === "uz"
            ? cp.outcome_uz || cp.outcome_en || ""
            : cp.outcome_en || cp.outcome_uz || "";
        activePopupRef.current?.remove();
        popupOwnerLayerRef.current = "military";
        activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "300px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="color:#0f172a;font-size:12px;line-height:1.4">
              <strong>🚩 ${title}</strong>
              <div style="color:#475569;margin-top:3px">${outcome}</div>
            </div>`
          )
          .addTo(map);
        return;
      }

      const demoFeatures = map.queryRenderedFeatures(e.point, {
        layers: ["demographics-circles"],
      });
      if (demoFeatures.length > 0) {
        const dp = demoFeatures[0].properties || {};
        const isUz = latestStateRef.current.lang === "uz";
        const title = isUz ? dp.name_uz || dp.name_en : dp.name_en || dp.name_uz;
        const popVal = Number(dp.population_est || 0).toLocaleString();
        const gdpVal = Number(dp.gdp_millions || 0).toLocaleString();
        const urbVal = dp.urbanization_rate ?? 0;
        activePopupRef.current?.remove();
        popupOwnerLayerRef.current = "demographics";
        activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "280px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="color:#0f172a;font-size:12px;line-height:1.45">
              <strong>🏙️ ${title}</strong>
              <div style="margin-top:4px;color:#334155">
                <div>${isUz ? "Aholisi" : "Population"}: <strong>${popVal}</strong></div>
                <div>${isUz ? "YaIM" : "Est. GDP"}: <strong>$${gdpVal}M</strong></div>
                <div>${isUz ? "Urbanizatsiya" : "Urbanization"}: <strong>${urbVal}%</strong></div>
              </div>
            </div>`
          )
          .addTo(map);
        return;
      }

      const tradeFeatures = map.queryRenderedFeatures(e.point, {
        layers: ["trade-lines"],
      });
      if (tradeFeatures.length > 0) {
        const tp = tradeFeatures[0].properties || {};
        const isUz = latestStateRef.current.lang === "uz";
        const title = isUz ? tp.name_uz || tp.name_en : tp.name_en || tp.name_uz;
        const goods = isUz ? tp.commodities_uz : tp.commodities_en;
        const kindLabel =
          tp.route_type === "maritime"
            ? isUz
              ? "Dengiz yo'li"
              : "Maritime Route"
            : isUz
            ? "Quruqlik yo'li"
            : "Overland Route";
        activePopupRef.current?.remove();
        popupOwnerLayerRef.current = "trade";
        activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "300px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="color:#0f172a;font-size:12px;line-height:1.45">
              <strong>🐪 ${title}</strong>
              <div style="font-size:11px;color:#b45309;font-weight:600;margin-top:2px">${kindLabel}</div>
              ${goods ? `<div style="color:#475569;margin-top:3px">${goods}</div>` : ""}
            </div>`
          )
          .addTo(map);
        return;
      }

      const allianceFeatures = map.queryRenderedFeatures(e.point, {
        layers: ["alliances-fill"],
      });
      if (allianceFeatures.length > 0) {
        const seen = new Set<string>();
        const uniqueAlliances = allianceFeatures.filter((af) => {
          const aid = String(af.properties?.alliance_id || "");
          if (!aid || seen.has(aid)) return false;
          seen.add(aid);
          return true;
        });
        if (uniqueAlliances.length > 0) {
          const isUz = latestStateRef.current.lang === "uz";
          const countryName = String(
            uniqueAlliances[0].properties?.country_name_uz ||
              uniqueAlliances[0].properties?.iso ||
              ""
          );
          const cardsHtml = uniqueAlliances
            .map((af) => {
              const ap = af.properties || {};
              const colorHex = String(ap.color_hex || "#2563eb");
              const title = isUz
                ? ap.alliance_name_uz || ap.alliance_name_en
                : ap.alliance_name_en || ap.alliance_name_uz;
              const hq = isUz ? ap.hq_uz || ap.hq_en : ap.hq_en || ap.hq_uz;
              const statusKey = String(ap.status || "member");
              let statusLabel = isUz ? "A'zo davlat" : "Member state";
              let statusColor = colorHex;
              if (statusKey === "new_wave") {
                statusLabel = isUz ? "✨ Yangi qo'shilgan!" : "✨ Newly joined!";
              } else if (statusKey === "founder") {
                statusLabel = isUz ? "Asoschi a'zo" : "Founding member";
              } else if (statusKey === "observer") {
                statusLabel = isUz ? "Kuzatuvchi" : "Observer";
              } else if (statusKey === "exited") {
                statusLabel = isUz ? "Chiqib ketgan" : "Withdrawn";
                statusColor = "#dc2626";
              }
              const joinedStr = formatHistoricalYear(Number(ap.joined), isUz);
              const leftNum = ap.left !== "" && ap.left !== undefined ? Number(ap.left) : NaN;
              const leftStr = Number.isFinite(leftNum) ? formatHistoricalYear(leftNum, isUz) : "";
              const spanStr =
                statusKey === "exited" && leftStr
                  ? `${joinedStr} – ${leftStr}`
                  : isUz
                  ? `Qo'shilgan: ${joinedStr}`
                  : `Joined: ${joinedStr}`;
              return `<div style="padding:5px 0;border-bottom:1px solid #e2e8f0">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:2px">
                  <span style="font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;background:${statusColor}22;color:${statusColor}">${statusLabel}</span>
                  <span style="font-size:10px;color:#64748b">${spanStr}</span>
                </div>
                <div style="font-weight:700;color:#0f172a;font-size:12px">${title}</div>
                ${hq ? `<div style="color:#475569;font-size:11px;margin-top:1px">${isUz ? "Markazi" : "HQ"}: ${hq}</div>` : ""}
              </div>`;
            })
            .join("");

          activePopupRef.current?.remove();
          popupOwnerLayerRef.current = "alliances";
          activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "330px" })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="color:#0f172a;font-size:12px;line-height:1.4;max-height:270px;overflow-y:auto">
                <div style="font-weight:800;font-size:13px;margin-bottom:4px;color:#0f172a">🤝 ${countryName}</div>
                ${cardsHtml}
              </div>`
            )
            .addTo(map);
          return;
        }
      }

      const gdpFeatures = map.queryRenderedFeatures(e.point, {
        layers: ["gdp-fill"],
      });
      if (gdpFeatures.length > 0) {
        const gp = gdpFeatures[0].properties || {};
        const iso = String(gp.iso || "");
        if (iso) {
          useAtlasStore.getState().setSelectedGdpIso(iso);
        }
        const isUz = latestStateRef.current.lang === "uz";
        const title = isUz ? gp.name_uz || gp.name_en : gp.name_en || gp.name_uz;
        const yr = gp.year ?? jdnToDate(latestStateRef.current.jdn).year;
        const gdpStr = formatGdpUsd(Number(gp.gdp_b || 0));
        const pcStr = formatPerCapita(Number(gp.per_capita || 0));
        const popNum = Number(gp.pop_m || 0);
        const popStr = popNum >= 1 ? `${popNum.toFixed(1)}M` : `${Math.round(popNum * 1000)}K`;
        const g10 = gp.growth_10y_pct !== null && gp.growth_10y_pct !== undefined ? Number(gp.growth_10y_pct) : null;
        const gHtml =
          g10 !== null && Number.isFinite(g10)
            ? `<div>${isUz ? "10 yillik o'zgarish" : "10y change"}: <strong style="color:${g10 >= 0 ? "#059669" : "#dc2626"}">${g10 >= 0 ? "+" : ""}${g10.toFixed(1)}%</strong></div>`
            : "";

        activePopupRef.current?.remove();
        popupOwnerLayerRef.current = "demographics";
        activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "300px" })
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="color:#0f172a;font-size:12px;line-height:1.45">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:3px">
                <strong>📊 ${title} (${yr})</strong>
                <span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:#10b98122;color:#047857">#${gp.rank}</span>
              </div>
              <div style="color:#334155">
                <div>${isUz ? "Umumiy YaIM" : "Nominal GDP"}: <strong>${gdpStr}</strong></div>
                <div>${isUz ? "Jon boshiga" : "GDP / capita"}: <strong>${pcStr}</strong></div>
                <div>${isUz ? "Aholisi" : "Population"}: <strong>${popStr}</strong></div>
                ${gHtml}
              </div>
            </div>`
          )
          .addTo(map);
        return;
      }

      const features = map.queryRenderedFeatures(e.point, {
        layers: ["polities-fill"],
      });
      if (features.length > 0 && selectPolityRef.current) {
        const slug = features[0].properties?.polity_slug;
        if (slug) selectPolityRef.current(String(slug));
      } else if (emptyClickRef.current) {
        emptyClickRef.current();
      }

      const cultureFeatures = map.queryRenderedFeatures(e.point, {
        layers: ["culture-fill"],
      });
      if (cultureFeatures.length > 0) {
        const seen = new Set<string>();
        const uniqueZones = cultureFeatures.filter((cf) => {
          const cid = String(cf.properties?.id || "");
          if (!cid || seen.has(cid)) return false;
          seen.add(cid);
          return true;
        });
        if (uniqueZones.length > 0) {
          const isUz = latestStateRef.current.lang === "uz";
          const cardsHtml = uniqueZones
            .map((cf) => {
              const cp = cf.properties || {};
              const isRel = cp.category === "religion";
              const badge = isRel
                ? isUz
                  ? "🕌 Din"
                  : "Religion"
                : isUz
                ? "🗣️ Til areali"
                : "Language";
              const title = isUz ? cp.name_uz || cp.name_en : cp.name_en || cp.name_uz;
              const desc = isUz
                ? cp.description_uz || cp.description_en || ""
                : cp.description_en || cp.description_uz || "";
              const startStr = formatHistoricalYear(Number(cp.start_year), isUz);
              const endStr = formatHistoricalYear(Number(cp.end_year), isUz);
              const spanStr = startStr && endStr ? `${startStr} – ${endStr}` : "";
              const colorHex = String(cp.color_hex || "#8b5cf6");
              return `<div style="padding:5px 0;border-bottom:1px solid #e2e8f0">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:2px">
                  <span style="display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;background:${colorHex}22;color:${colorHex}">${badge}</span>
                  ${spanStr ? `<span style="font-size:10px;color:#64748b">${spanStr}</span>` : ""}
                </div>
                <div style="font-weight:700;color:#0f172a;font-size:12px">${title}</div>
                ${desc ? `<div style="color:#475569;font-size:11px;margin-top:2px">${desc}</div>` : ""}
              </div>`;
            })
            .join("");
          activePopupRef.current?.remove();
          popupOwnerLayerRef.current = "culture";
          activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "330px" })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="color:#0f172a;font-size:12px;line-height:1.4;max-height:260px;overflow-y:auto">${cardsHtml}</div>`
            )
            .addTo(map);
          return;
        }
      }

      if (features.length === 0) {
        activePopupRef.current?.remove();
        activePopupRef.current = null;
        popupOwnerLayerRef.current = null;
      }
    });

    return () => {
      activePopupRef.current?.remove();
      activePopupRef.current = null;
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceId]);

  const applyThemeColors = (map: maplibregl.Map, activeTheme: ThemeMode) => {
    const p = CARTOGRAPHY_PALETTES[activeTheme];
    if (map.getLayer("ocean-background")) {
      map.setPaintProperty("ocean-background", "background-color", p.ocean);
    }
    if (map.getLayer("physical-landmass")) {
      map.setPaintProperty("physical-landmass", "fill-color", p.land);
    }
    if (map.getLayer("physical-coastlines")) {
      map.setPaintProperty("physical-coastlines", "line-color", p.coastline);
    }
    if (map.getLayer("base-rivers")) {
      map.setPaintProperty("base-rivers", "line-color", p.river);
    }
    if (map.getLayer("base-natural-lakes")) {
      map.setPaintProperty("base-natural-lakes", "fill-color", p.ocean);
    }
    if (map.getLayer("overlay-natural-rivers")) {
      map.setPaintProperty("overlay-natural-rivers", "line-color", p.river);
    }
    if (map.getLayer("overlay-natural-lakes-fill")) {
      map.setPaintProperty("overlay-natural-lakes-fill", "fill-color", p.ocean);
    }
    if (map.getLayer("overlay-natural-lakes-line")) {
      map.setPaintProperty("overlay-natural-lakes-line", "line-color", p.coastline);
    }
    if (map.getLayer("trade-lines")) {
      map.setPaintProperty("trade-lines", "line-color", [
        "match",
        ["get", "route_type"],
        "maritime",
        p.maritimeRoute,
        p.overlandRoute,
      ]);
    }
    if (map.getLayer("polity-labels")) {
      map.setPaintProperty("polity-labels", "text-color", p.labelText);
      map.setPaintProperty("polity-labels", "text-halo-color", p.labelHalo);
    }
    if (map.getLayer("culture-labels")) {
      map.setPaintProperty(
        "culture-labels",
        "text-color",
        activeTheme === "light" ? "#1e1b4b" : "#e2e8f0"
      );
      map.setPaintProperty("culture-labels", "text-halo-color", p.labelHalo);
    }
    if (map.getLayer("military-campaigns-casing")) {
      map.setPaintProperty(
        "military-campaigns-casing",
        "line-color",
        activeTheme === "light" ? "#fffbeb" : "#0f172a"
      );
    }
    if (map.getLayer("military-campaigns")) {
      map.setPaintProperty(
        "military-campaigns",
        "line-color",
        activeTheme === "light" ? "#dc2626" : "#f97316"
      );
    }
    if (map.getLayer("military-campaigns-origins")) {
      map.setPaintProperty(
        "military-campaigns-origins",
        "circle-stroke-color",
        activeTheme === "light" ? "#dc2626" : "#f97316"
      );
    }
    registerCampaignArrowImages(map, activeTheme);
    if (map.getLayer("military-battle-labels")) {
      map.setPaintProperty(
        "military-battle-labels",
        "text-color",
        activeTheme === "light" ? "#991b1b" : "#fecaca"
      );
      map.setPaintProperty("military-battle-labels", "text-halo-color", p.labelHalo);
    }
    if (map.getLayer("alliances-outline")) {
      map.setPaintProperty(
        "alliances-outline",
        "line-color",
        activeTheme === "light" ? "#ffffff" : "#0f172a"
      );
    }
    if (map.getLayer("gdp-outline")) {
      map.setPaintProperty(
        "gdp-outline",
        "line-color",
        activeTheme === "light" ? "#ffffff" : "#0f172a"
      );
    }
    if (map.getLayer("gdp-labels")) {
      map.setPaintProperty(
        "gdp-labels",
        "text-color",
        activeTheme === "light" ? "#064e3b" : "#ecfdf5"
      );
      map.setPaintProperty("gdp-labels", "text-halo-color", p.labelHalo);
    }
    if (map.getLayer("polities-vassal-border")) {
      map.setPaintProperty("polities-vassal-border", "line-color", [
        "case",
        ["!=", ["get", "sovereign_color"], ""],
        ["get", "sovereign_color"],
        p.vassalFallback,
      ]);
    }
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    applyThemeColors(map, theme);
  }, [theme]);

  const applyFiltersAndVisibility = (map: maplibregl.Map) => {
    const cur = latestStateRef.current;
    const curDiff = diffRef.current;
    const currentYear = jdnToDate(cur.jdn).year;
    const showAlliances = cur.activeLayers.includes("alliances") && !curDiff;
    const showDemo = cur.activeLayers.includes("demographics");
    const showGdpChoropleth =
      showDemo &&
      !showAlliances &&
      !curDiff &&
      currentYear >= 1820 &&
      (bundleRef.current?.gdp_series?.length ?? 0) > 0;
    const showPolities =
      cur.activeLayers.includes("polities") && !curDiff && !showAlliances && !showGdpChoropleth;
    const showMilitary = cur.activeLayers.includes("military");
    const showTrade = cur.activeLayers.includes("trade");
    const showCulture = cur.activeLayers.includes("culture");
    const cFilter: CultureFilter = cur.cultureFilter || "all";

    if (
      popupOwnerLayerRef.current &&
      !cur.activeLayers.includes(popupOwnerLayerRef.current)
    ) {
      activePopupRef.current?.remove();
      activePopupRef.current = null;
      popupOwnerLayerRef.current = null;
    }

    const setVis = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    };

    setVis("polities-fill", showPolities);
    setVis("polities-nomadic-halo", showPolities);
    setVis("polities-fixed-border", showPolities);
    setVis("polities-vassal-border", showPolities);
    setVis("polity-labels", showPolities);

    setVis("alliances-fill", showAlliances);
    setVis("alliances-outline", showAlliances);
    setVis("alliances-new-wave-outline", showAlliances);
    setVis("alliances-dashed", showAlliances);
    setVis("alliance-labels", showAlliances);

    if (showAlliances && bundleRef.current?.alliances) {
      const currentYear = jdnToDate(cur.jdn).year;
      if (cachedWorldCountries) {
        const built = buildAlliancesGeoJson(
          bundleRef.current.alliances,
          cachedWorldCountries,
          currentYear,
          cur.selectedAllianceId
        );
        (map.getSource("alliances") as GeoJSONSource | undefined)?.setData(built.polygons);
        (map.getSource("alliance-labels") as GeoJSONSource | undefined)?.setData(built.labels);
      } else {
        void loadWorldCountries().then((worldMap) => {
          if (!readyRef.current || !mapRef.current) return;
          const latest = latestStateRef.current;
          const yr = jdnToDate(latest.jdn).year;
          const built = buildAlliancesGeoJson(
            bundleRef.current?.alliances,
            worldMap,
            yr,
            latest.selectedAllianceId
          );
          (mapRef.current.getSource("alliances") as GeoJSONSource | undefined)?.setData(
            built.polygons
          );
          (mapRef.current.getSource("alliance-labels") as GeoJSONSource | undefined)?.setData(
            built.labels
          );
        });
      }
    }

    setVis("spatial-diff-fill", Boolean(curDiff));
    setVis("spatial-diff-line", Boolean(curDiff));

    setVis("military-campaigns-casing", showMilitary);
    setVis("military-campaigns", showMilitary);
    setVis("military-campaigns-arrows", showMilitary);
    setVis("military-campaigns-origins", showMilitary);
    setVis("military-campaigns-tips", showMilitary);
    setVis("military-battles", showMilitary);
    setVis("military-battle-labels", showMilitary);
    setVis("trade-lines", showTrade);
    setVis("demographics-circles", showDemo);
    setVis("gdp-fill", showGdpChoropleth);
    setVis("gdp-outline", showGdpChoropleth);
    setVis("gdp-labels", showGdpChoropleth);

    if (showGdpChoropleth && bundleRef.current?.gdp_series) {
      if (cachedWorldCountries) {
        const built = buildGdpChoroplethGeoJson(
          bundleRef.current.gdp_series,
          cachedWorldCountries,
          currentYear,
          cur.gdpMetric,
          cur.selectedGdpIso,
          cur.lang
        );
        (map.getSource("gdp-choropleth") as GeoJSONSource | undefined)?.setData(built.polygons);
        (map.getSource("gdp-labels") as GeoJSONSource | undefined)?.setData(built.labels);
      } else {
        void loadWorldCountries().then((worldMap) => {
          if (!readyRef.current || !mapRef.current) return;
          const latest = latestStateRef.current;
          const yr = jdnToDate(latest.jdn).year;
          const built = buildGdpChoroplethGeoJson(
            bundleRef.current?.gdp_series,
            worldMap,
            yr,
            latest.gdpMetric,
            latest.selectedGdpIso,
            latest.lang
          );
          (mapRef.current.getSource("gdp-choropleth") as GeoJSONSource | undefined)?.setData(
            built.polygons
          );
          (mapRef.current.getSource("gdp-labels") as GeoJSONSource | undefined)?.setData(
            built.labels
          );
        });
      }
    }
    setVis("culture-fill", showCulture);
    setVis(
      "culture-outline-religion",
      showCulture && (cFilter === "all" || cFilter === "religion")
    );
    setVis(
      "culture-outline-language",
      showCulture && (cFilter === "all" || cFilter === "language")
    );
    setVis("culture-labels", showCulture);

    // 60 FPS GPU JDN Filters
    map.setFilter("polities-fill", jdnFilter(cur.jdn));
    map.setFilter(
      "polities-nomadic-halo",
      jdnFilter(cur.jdn, [
        "in",
        ["get", "border_type"],
        ["literal", ["nomadic_sphere", "frontier_gradient"]],
      ])
    );
    map.setFilter(
      "polities-fixed-border",
      jdnFilter(cur.jdn, ["==", ["get", "border_type"], "fixed"])
    );
    map.setFilter(
      "polities-vassal-border",
      jdnFilter(cur.jdn, ["!=", ["get", "sovereign_slug"], ""])
    );
    map.setFilter("polity-labels", jdnFilter(cur.jdn));

    const cultureExtra: ExpressionSpecification | undefined =
      cFilter === "all" ? undefined : ["==", ["get", "category"], cFilter];
    map.setFilter("culture-fill", jdnFilter(cur.jdn, cultureExtra));
    map.setFilter("culture-outline-religion", jdnFilter(cur.jdn, ["==", ["get", "category"], "religion"]));
    map.setFilter("culture-outline-language", jdnFilter(cur.jdn, ["==", ["get", "category"], "language"]));
    map.setFilter("culture-labels", jdnFilter(cur.jdn, cultureExtra));
    map.setFilter("trade-lines", jdnFilter(cur.jdn));
    map.setFilter("demographics-circles", jdnFilter(cur.jdn));
    const campaignLineFilter = jdnFilter(cur.jdn, ["==", ["geometry-type"], "LineString"]);
    map.setFilter("military-campaigns-casing", campaignLineFilter);
    map.setFilter("military-campaigns", campaignLineFilter);
    map.setFilter("military-campaigns-arrows", campaignLineFilter);
    map.setFilter(
      "military-campaigns-origins",
      jdnFilter(cur.jdn, ["==", ["get", "kind"], "origin"])
    );
    map.setFilter(
      "military-campaigns-tips",
      jdnFilter(cur.jdn, ["==", ["get", "kind"], "tip"])
    );
    map.setFilter(
      "military-battles",
      jdnFilter(cur.jdn, ["==", ["geometry-type"], "Point"])
    );
    map.setFilter(
      "military-battle-labels",
      jdnFilter(cur.jdn, ["==", ["geometry-type"], "Point"])
    );

    if (map.getLayer("polity-labels")) {
      map.setLayoutProperty("polity-labels", "text-field", [
        "get",
        cur.lang === "uz" ? "name_uz" : "name_en",
      ]);
    }
    if (map.getLayer("culture-labels")) {
      map.setLayoutProperty("culture-labels", "text-field", [
        "get",
        cur.lang === "uz" ? "short_uz" : "short_en",
      ]);
    }
    if (map.getLayer("military-battle-labels")) {
      map.setLayoutProperty("military-battle-labels", "text-field", [
        "get",
        cur.lang === "uz" ? "name_uz" : "name_en",
      ]);
    }
    if (map.getLayer("polities-fixed-border")) {
      map.setPaintProperty("polities-fixed-border", "line-width", [
        "case",
        ["==", ["get", "polity_slug"], cur.selectedPolitySlug || ""],
        3.2,
        1.5,
      ]);
    }
  };

  // Update GeoJSON sources when bundle arrives or refreshes (e.g. after Admin GIS edit)
  useEffect(() => {
    const map = mapRef.current;
    if (!bundle) return;
    epochChunkCache.clear();
    if (bundle.initial_chunk_id) {
      epochChunkCache.set(bundle.initial_chunk_id, {
        territories: bundle.territories,
        territory_labels: bundle.territory_labels,
      });
    }
    loadedChunkIdRef.current = null;
    if (!map || !readyRef.current) return;

    (map.getSource("cultural") as GeoJSONSource | undefined)?.setData(bundle.cultural_layers);
    (map.getSource("cultural-labels") as GeoJSONSource | undefined)?.setData(
      buildCulturalLabelPoints(bundle.cultural_layers)
    );
    (map.getSource("trade") as GeoJSONSource | undefined)?.setData(bundle.trade_routes);
    const enhancedMil = buildEnhancedMilitaryData(bundle.military_events);
    (map.getSource("military") as GeoJSONSource | undefined)?.setData(enhancedMil.military);
    (map.getSource("military-campaign-decor") as GeoJSONSource | undefined)?.setData(
      enhancedMil.campaignDecor
    );
    (map.getSource("demographics") as GeoJSONSource | undefined)?.setData(
      bundle.demographics_points
    );
    void ensureEpochChunkForMap(map, jdn);
    applyFiltersAndVisibility(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const emptyFc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
    (map.getSource("spatial-diff") as GeoJSONSource | undefined)?.setData(diffGeoJson || emptyFc);
    applyFiltersAndVisibility(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diffGeoJson]);

  // Update JDN (auto-swapping epoch chunk if crossing epoch boundary), Layers, Language at 60 FPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    void ensureEpochChunkForMap(map, jdn);
    applyFiltersAndVisibility(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jdn, activeLayers, cultureFilter, selectedAllianceId, gdpMetric, selectedGdpIso, lang, selectedPolitySlug]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    map.setProjection({ type: projectionMode });
  }, [projectionMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !focusedMilitaryEvent) return;
    const ev = focusedMilitaryEvent;
    map.flyTo({
      center: [ev.lng, ev.lat],
      zoom: ev.event_type === "campaign" ? 4.2 : 5.6,
      duration: 950,
      essential: true,
    });

    const isUz = latestStateRef.current.lang === "uz";
    const title = isUz ? ev.name_uz || ev.name_en : ev.name_en || ev.name_uz;
    const outcome = isUz ? ev.outcome_uz || ev.outcome_en : ev.outcome_en || ev.outcome_uz;
    const icon = ev.event_type === "campaign" ? "🚩" : "⚔️";
    let bellStr = "";
    try {
      const parsed = JSON.parse(ev.belligerents || "[]");
      if (Array.isArray(parsed) && parsed.length > 0) {
        bellStr = `<div style="margin-top:3px;font-size:11px;color:#b91c1c;font-weight:600">${parsed.join(
          " vs "
        )}</div>`;
      }
    } catch {
      // ignore
    }

    activePopupRef.current?.remove();
    popupOwnerLayerRef.current = "military";
    activePopupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: "320px" })
      .setLngLat([ev.lng, ev.lat])
      .setHTML(
        `<div style="color:#0f172a;font-size:12px;line-height:1.45">
          <strong>${icon} ${title}</strong>${bellStr}
          ${outcome ? `<div style="color:#475569;margin-top:3px">${outcome}</div>` : ""}
        </div>`
      )
      .addTo(map);
  }, [focusedMilitaryEvent]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const c = map.getCenter();
    const dist = Math.hypot(c.lng - camera.lng, c.lat - camera.lat);
    const zoomDiff = Math.abs(map.getZoom() - camera.zoom);
    if (dist > 0.02 || zoomDiff > 0.03) {
      suppressMoveRef.current = true;
      map.jumpTo({ center: [camera.lng, camera.lat], zoom: camera.zoom });
      setTimeout(() => {
        suppressMoveRef.current = false;
      }, 40);
    }
  }, [camera]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const notesFc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: notes.map((n) => ({
        type: "Feature",
        properties: { title: n.title, body: n.body },
        geometry: { type: "Point", coordinates: [n.lng, n.lat] },
      })),
    };
    (map.getSource("research-notes") as GeoJSONSource | undefined)?.setData(notesFc);

    const drawFeatures: GeoJSON.Feature[] = [];
    if (adminVertices.length >= 3) {
      drawFeatures.push({
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [[...adminVertices, adminVertices[0]]],
        },
      });
    } else if (adminVertices.length === 2) {
      drawFeatures.push({
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: adminVertices,
        },
      });
    }
    (map.getSource("admin-draw") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: drawFeatures,
    });
  }, [notes, adminVertices]);

  return (
    <div className="relative w-full h-full select-none">
      <div ref={containerRef} className="w-full h-full" />
      {badgeText && (
        <div className="absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-white/90 dark:bg-slate-950/85 backdrop-blur border border-slate-300 dark:border-slate-700/80 shadow-lg transition-colors">
            <span className="text-[10px] uppercase tracking-wider text-blue-600 dark:text-blue-400 font-semibold block">
              {badgeText}
            </span>
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              {formatJdnLabel(jdn, lang, datePrecision)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
