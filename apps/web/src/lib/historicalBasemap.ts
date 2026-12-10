import type { StyleSpecification } from "maplibre-gl";
import type { ThemeMode } from "@/store/useAtlasStore";

export interface CartographyPalette {
  ocean: string;
  land: string;
  coastline: string;
  river: string;
  labelText: string;
  labelHalo: string;
  overlandRoute: string;
  maritimeRoute: string;
  vassalFallback: string;
}

export const CARTOGRAPHY_PALETTES: Record<ThemeMode, CartographyPalette> = {
  light: {
    ocean: "#b8daf0",
    land: "#f3efe4",
    coastline: "#6993b5",
    river: "#5992bf",
    labelText: "#0f172a",
    labelHalo: "#f8fafc",
    overlandRoute: "#b45309",
    maritimeRoute: "#0369a1",
    vassalFallback: "#1e293b",
  },
  dark: {
    ocean: "#081221",
    land: "#162030",
    coastline: "#283b57",
    river: "#1d385c",
    labelText: "#f8fafc",
    labelHalo: "#081221",
    overlandRoute: "#fbbf24",
    maritimeRoute: "#38bdf8",
    vassalFallback: "#f8fafc",
  },
};

/**
 * Pure Physical Historical Basemap (Natural Earth 50m):
 * - ZERO modern political borders
 * - ZERO 20th-century artificial reservoirs
 * - Supports instant Light (Classic Historical Atlas) & Dark cartography switching
 */
export function createHistoricalBasemapStyle(
  theme: ThemeMode = "light"
): StyleSpecification {
  const p = CARTOGRAPHY_PALETTES[theme];
  return {
    version: 8,
    name: "ChronoAtlas Reservoir-Free Physical Historical Basemap",
    glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
    sources: {
      "ne-land": {
        type: "geojson",
        data: "/basemap/land.geojson",
      },
      "ne-lakes": {
        type: "geojson",
        data: "/basemap/lakes.geojson",
      },
      "ne-rivers": {
        type: "geojson",
        data: "/basemap/rivers.geojson",
      },
    },
    layers: [
      {
        id: "ocean-background",
        type: "background",
        paint: {
          "background-color": p.ocean,
        },
      },
      {
        id: "physical-landmass",
        type: "fill",
        source: "ne-land",
        paint: {
          "fill-color": p.land,
        },
      },
      {
        id: "physical-coastlines",
        type: "line",
        source: "ne-land",
        paint: {
          "line-color": p.coastline,
          "line-width": 1.0,
        },
      },
      {
        id: "base-rivers",
        type: "line",
        source: "ne-rivers",
        paint: {
          "line-color": p.river,
          "line-width": 0.9,
          "line-opacity": 0.78,
        },
      },
      {
        id: "base-natural-lakes",
        type: "fill",
        source: "ne-lakes",
        paint: {
          "fill-color": p.ocean,
        },
      },
    ],
  };
}
