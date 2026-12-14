"use client";

import React, { Component, useEffect, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { AlertTriangle, LocateFixed } from "lucide-react";
import { OPTION_STYLE, type QuizMarker, type QuizOptionLetter } from "@/lib/quizTypes";

interface QuizMapCanvasProps {
  instanceId: string;
  geojson: GeoJSON.FeatureCollection | null;
  regionFilterId: string;
  subregionFilterId: string;
  bbox: [number, number, number, number];
  correctId?: string | null;
  wrongId?: string | null;
  candidateIds?: string[] | null;
  hoverable?: boolean;
  markers?: QuizMarker[];
  revealedLetter?: QuizOptionLetter | null;
  compactMarkers?: boolean;
  skipWorldBasemap?: boolean;
  showSmallTargets?: boolean;
  onPickFeature?: (featureId: string, nameUz: string) => void;
  onPickMarker?: (letter: QuizOptionLetter) => void;
}

class MapErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full bg-slate-900 text-slate-200 flex flex-col items-center justify-center p-4 text-center gap-2">
          <AlertTriangle className="w-7 h-7 text-amber-400" />
          <div className="text-xs font-bold">
            Xarita bu qurilmada yuklanmadi — doskaga qarab javob bering
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function createCleanQuizStyle(skipWorldBasemap: boolean): StyleSpecification {
  if (skipWorldBasemap) {
    return {
      version: 8,
      name: "ChronoAtlas Light Mobile Quiz Map",
      sources: {},
      layers: [
        {
          id: "quiz-ocean",
          type: "background",
          paint: {
            "background-color": "#e2e8f0",
          },
        },
      ],
    };
  }
  return {
    version: 8,
    name: "ChronoAtlas Clean Distraction-Free Quiz Map",
    sources: {
      "bg-land": {
        type: "geojson",
        data: "/basemap/land.geojson",
      },
    },
    layers: [
      {
        id: "quiz-ocean",
        type: "background",
        paint: {
          "background-color": "#bae6fd",
        },
      },
      {
        id: "quiz-bg-land",
        type: "fill",
        source: "bg-land",
        paint: {
          "fill-color": "#e2e8f0",
        },
      },
      {
        id: "quiz-bg-coast",
        type: "line",
        source: "bg-land",
        paint: {
          "line-color": "#94a3b8",
          "line-width": 0.7,
        },
      },
    ],
  };
}

function QuizMapCanvasInner({
  instanceId,
  geojson,
  regionFilterId,
  subregionFilterId,
  bbox,
  correctId = null,
  wrongId = null,
  candidateIds = null,
  hoverable = true,
  markers = [],
  revealedLetter = null,
  compactMarkers = false,
  skipWorldBasemap = false,
  showSmallTargets = true,
  onPickFeature,
  onPickMarker,
}: QuizMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const htmlMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [mapFailed, setMapFailed] = useState(false);

  const onPickRef = useRef(onPickFeature);
  onPickRef.current = onPickFeature;
  const onPickMarkerRef = useRef(onPickMarker);
  onPickMarkerRef.current = onPickMarker;
  const hoverableRef = useRef(hoverable);
  hoverableRef.current = hoverable;
  const bboxRef = useRef(bbox);
  bboxRef.current = bbox;

  const compactRef = useRef(compactMarkers);
  compactRef.current = compactMarkers;
  const candidateIdsRef = useRef(candidateIds);
  candidateIdsRef.current = candidateIds;
  const candidateKey = candidateIds?.join(",") || "";
  const effectiveShowSmallTargets = showSmallTargets && markers.length === 0;
  const showSmallTargetsRef = useRef(effectiveShowSmallTargets);
  showSmallTargetsRef.current = effectiveShowSmallTargets;
  const boundsPad = compactMarkers ? 16 : 28;
  // Build filtered FeatureCollection & small hit-circle Points
  const buildFilteredCollections = () => {
    if (!geojson) {
      const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
      return { polyFc: empty, smallPtFc: empty };
    }

    const filteredFeatures = geojson.features.filter((f) => {
      const p = f.properties || {};
      if (regionFilterId === "historical") {
        // Historical shows only the selected era polygons cleanly without overlap
        return p.subregion === subregionFilterId;
      }
      if (regionFilterId === "alliances") {
        // Show all clean world countries without spoiling alliance membership
        return true;
      }
      if (regionFilterId === "world" || regionFilterId === "uzbekistan") {
        if (subregionFilterId !== "all" && p.subregion !== subregionFilterId) return false;
        return true;
      }
      if (p.region !== regionFilterId) return false;
      if (subregionFilterId !== "all" && p.subregion !== subregionFilterId) return false;
      return true;
    });

    const cands = candidateIdsRef.current;
    const smallPoints: GeoJSON.Feature[] = showSmallTargetsRef.current
      ? filteredFeatures
          .filter((f) => {
            if (!f.properties?.is_small) return false;
            if (cands && cands.length > 0) {
              return Boolean(f.properties?.id && cands.includes(String(f.properties.id)));
            }
            return true;
          })
          .map((f) => ({
            type: "Feature",
            id: f.id,
            properties: { ...(f.properties || {}) },
            geometry: {
              type: "Point",
              coordinates: [Number(f.properties?.lng || 0), Number(f.properties?.lat || 0)],
            },
          }))
      : [];

    return {
      polyFc: { type: "FeatureCollection" as const, features: filteredFeatures },
      smallPtFc: { type: "FeatureCollection" as const, features: smallPoints },
    };
  };

  const recenterMap = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const [minx, miny, maxx, maxy] = bboxRef.current;
    const pad = compactRef.current ? 16 : 28;
    map.fitBounds(
      [
        [minx, miny],
        [maxx, maxy],
      ],
      { padding: pad, duration: 450, maxZoom: 8.5 }
    );
  };

  const updatePaintColors = (map: maplibregl.Map) => {
    const cId = correctId || "__none__";
    const wId = wrongId || "__none__";
    const cands = candidateIdsRef.current;
    const fillExpr: maplibregl.ExpressionSpecification =
      cands && cands.length > 0
        ? [
            "case",
            ["==", ["get", "id"], cId],
            "#22c55e",
            ["==", ["get", "id"], wId],
            "#ef4444",
            ["in", ["get", "id"], ["literal", cands]],
            "#a5b4fc",
            "#f1f5f9",
          ]
        : [
            "case",
            ["==", ["get", "id"], cId],
            "#22c55e",
            ["==", ["get", "id"], wId],
            "#ef4444",
            "#ffffff",
          ];
    if (map.getLayer("quiz-polygons-fill")) {
      map.setPaintProperty("quiz-polygons-fill", "fill-color", fillExpr);
    }
    if (map.getLayer("quiz-small-targets")) {
      map.setPaintProperty("quiz-small-targets", "circle-color", fillExpr);
    }
    if (!hoverableRef.current && map.getLayer("quiz-polygons-hover")) {
      map.setFilter("quiz-polygons-hover", ["==", ["get", "id"], "__none__"]);
    }
  };

  const buildCollectionsRef = useRef(buildFilteredCollections);
  buildCollectionsRef.current = buildFilteredCollections;
  const updatePaintRef = useRef(updatePaintColors);
  updatePaintRef.current = updatePaintColors;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: createCleanQuizStyle(skipWorldBasemap),
        bounds: [
          [bbox[0], bbox[1]],
          [bbox[2], bbox[3]],
        ],
        fitBoundsOptions: { padding: boundsPad, maxZoom: 8.5 },
        attributionControl: false,
        renderWorldCopies: false,
        clickTolerance: 12,
      });
    } catch {
      setMapFailed(true);
      return;
    }
    mapRef.current = map;

    const canvas = map.getCanvas();
    const onWebglLost = (ev: Event) => {
      ev.preventDefault();
      setMapFailed(true);
    };
    const onMouseLeave = () => {
      canvas.style.cursor = "";
      if (map.getLayer("quiz-polygons-hover")) {
        map.setFilter("quiz-polygons-hover", ["==", ["get", "id"], "__none__"]);
      }
    };
    canvas.addEventListener("webglcontextlost", onWebglLost);
    canvas.addEventListener("mouseleave", onMouseLeave);

    map.on("error", (ev) => {
      const msg = String((ev as { error?: { message?: string } })?.error?.message || "");
      if (msg.toLowerCase().includes("webgl")) {
        setMapFailed(true);
      }
    });

    const initQuizLayers = () => {
      if (readyRef.current || mapRef.current !== map) return;
      const { polyFc, smallPtFc } = buildCollectionsRef.current();
      map.addSource("quiz-polygons", { type: "geojson", data: polyFc });
      map.addSource("quiz-small-pts", { type: "geojson", data: smallPtFc });

      map.addLayer({
        id: "quiz-polygons-fill",
        type: "fill",
        source: "quiz-polygons",
        paint: {
          "fill-color": "#ffffff",
          "fill-opacity": 0.96,
        },
      });

      map.addLayer({
        id: "quiz-polygons-hover",
        type: "fill",
        source: "quiz-polygons",
        paint: {
          "fill-color": "#bfdbfe",
          "fill-opacity": 0.65,
        },
        filter: ["==", ["get", "id"], "__none__"],
      });

      map.addLayer({
        id: "quiz-polygons-line",
        type: "line",
        source: "quiz-polygons",
        paint: {
          "line-color": "#475569",
          "line-width": 1.35,
        },
      });

      // Permanent circular touch hit-targets for micro-states & Tashkent City
      map.addLayer({
        id: "quiz-small-targets",
        type: "circle",
        source: "quiz-small-pts",
        layout: {
          visibility: showSmallTargetsRef.current ? "visible" : "none",
        },
        paint: {
          "circle-radius": 10,
          "circle-color": "#ffffff",
          "circle-opacity": 0.9,
          "circle-stroke-color": "#334155",
          "circle-stroke-width": 2,
        },
      });

      map.on("mousemove", (e) => {
        if (!hoverableRef.current) {
          map.getCanvas().style.cursor = "";
          if (map.getLayer("quiz-polygons-hover")) {
            map.setFilter("quiz-polygons-hover", ["==", ["get", "id"], "__none__"]);
          }
          return;
        }
        const queryLayers = showSmallTargetsRef.current
          ? ["quiz-small-targets", "quiz-polygons-fill"]
          : ["quiz-polygons-fill"];
        const rawHits = map.queryRenderedFeatures(e.point, {
          layers: queryLayers,
        });
        const cands = candidateIdsRef.current;
        const hits =
          cands && cands.length > 0
            ? rawHits.filter((h) => h.properties?.id && cands.includes(String(h.properties.id)))
            : rawHits;
        map.getCanvas().style.cursor = hits.length > 0 ? "pointer" : "";
        const hitId =
          hits.length > 0 && hits[0].properties?.id
            ? String(hits[0].properties.id)
            : "__none__";
        if (map.getLayer("quiz-polygons-hover")) {
          map.setFilter("quiz-polygons-hover", ["==", ["get", "id"], hitId]);
        }
      });

      map.on("click", (e) => {
        if (!onPickRef.current) return;
        const cands = candidateIdsRef.current;
        const isAllowedHit = (idVal: string) =>
          !cands || cands.length === 0 || cands.includes(idVal);

        // Check small circular hit-targets FIRST (so Tashkent City takes precedence over Tashkent Region)
        if (showSmallTargetsRef.current) {
          const smallHits = map.queryRenderedFeatures(
            [
              [e.point.x - 8, e.point.y - 8],
              [e.point.x + 8, e.point.y + 8],
            ],
            { layers: ["quiz-small-targets"] }
          );
          if (smallHits.length > 0) {
            const p = smallHits[0].properties || {};
            if (p.id && isAllowedHit(String(p.id))) {
              onPickRef.current(String(p.id), String(p.name_uz || p.id));
              return;
            }
          }
        }

        let polyHits = map.queryRenderedFeatures(e.point, {
          layers: ["quiz-polygons-fill"],
        });
        if (polyHits.length === 0) {
          polyHits = map.queryRenderedFeatures(
            [
              [e.point.x - 5, e.point.y - 5],
              [e.point.x + 5, e.point.y + 5],
            ],
            { layers: ["quiz-polygons-fill"] }
          );
        }
        const validPoly = polyHits.find(
          (h) => h.properties?.id && isAllowedHit(String(h.properties.id))
        );
        if (validPoly?.properties?.id) {
          const p = validPoly.properties;
          onPickRef.current(String(p.id), String(p.name_uz || p.id));
        }
      });

      readyRef.current = true;
      setMapReady(true);
      updatePaintRef.current(map);
      recenterMap();
    };

    if (map.loaded()) {
      initQuizLayers();
    } else {
      map.once("load", initQuizLayers);
    }

    const containerEl = containerRef.current;
    let lastSize = { w: containerEl.clientWidth, h: containerEl.clientHeight };
    const ro = new ResizeObserver(() => {
      const m = mapRef.current;
      if (!m) return;
      m.resize();
      const w = containerEl.clientWidth;
      const h = containerEl.clientHeight;
      if (
        readyRef.current &&
        w > 0 &&
        h > 0 &&
        (lastSize.w === 0 ||
          lastSize.h === 0 ||
          Math.abs(w - lastSize.w) > 24 ||
          Math.abs(h - lastSize.h) > 24)
      ) {
        const [minx, miny, maxx, maxy] = bboxRef.current;
        const pad = compactRef.current ? 16 : 28;
        m.fitBounds(
          [
            [minx, miny],
            [maxx, maxy],
          ],
          { padding: pad, duration: 0, maxZoom: 8.5 }
        );
      }
      lastSize = { w, h };
    });
    ro.observe(containerEl);

    return () => {
      canvas.removeEventListener("webglcontextlost", onWebglLost);
      canvas.removeEventListener("mouseleave", onMouseLeave);
      ro.disconnect();
      htmlMarkersRef.current.forEach((m) => m.remove());
      htmlMarkersRef.current = [];
      readyRef.current = false;
      setMapReady(false);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instanceId, skipWorldBasemap]);

  // Update GeoJSON data when region/subregion changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const { polyFc, smallPtFc } = buildFilteredCollections();
    (map.getSource("quiz-polygons") as GeoJSONSource | undefined)?.setData(polyFc);
    (map.getSource("quiz-small-pts") as GeoJSONSource | undefined)?.setData(smallPtFc);
    if (map.getLayer("quiz-small-targets")) {
      map.setLayoutProperty(
        "quiz-small-targets",
        "visibility",
        showSmallTargetsRef.current ? "visible" : "none"
      );
    }
    recenterMap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, geojson, regionFilterId, subregionFilterId, bbox[0], bbox[1], bbox[2], bbox[3]]);

  // Refresh small circular target visibility & candidate filtering without forcing map recenter
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const { smallPtFc } = buildFilteredCollections();
    (map.getSource("quiz-small-pts") as GeoJSONSource | undefined)?.setData(smallPtFc);
    if (map.getLayer("quiz-small-targets")) {
      map.setLayoutProperty(
        "quiz-small-targets",
        "visibility",
        showSmallTargetsRef.current ? "visible" : "none"
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, effectiveShowSmallTargets, candidateKey]);

  // Update green/red highlight paints
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    updatePaintColors(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, correctId, wrongId, candidateKey, hoverable]);

  const hasMarkerPicker = Boolean(onPickMarker);

  // Mount high-contrast 4 Kahoot markers (A▲ B◆ C● D■)
  useEffect(() => {
    const map = mapRef.current;
    htmlMarkersRef.current.forEach((m) => m.remove());
    htmlMarkersRef.current = [];
    if (!map || !readyRef.current || markers.length === 0) return;

    const clickable = hasMarkerPicker && !revealedLetter;

    for (const mk of markers) {
      const st = OPTION_STYLE[mk.letter];
      const isRevealed = Boolean(revealedLetter);
      const isWinner = isRevealed && mk.letter === revealedLetter;
      const isDimmed = isRevealed && mk.letter !== revealedLetter;

      const pad = compactMarkers ? "4px 8px" : "6px 11px";
      const fontSize = compactMarkers ? "13px" : "17px";
      const symSize = compactMarkers ? "12px" : "15px";
      const gap = compactMarkers ? "3px" : "5px";
      const border = compactMarkers ? "2px solid #ffffff" : "3px solid #ffffff";

      const el = document.createElement("div");
      el.className = `${
        clickable
          ? "pointer-events-auto cursor-pointer hover:scale-110 active:scale-95"
          : "pointer-events-none"
      } select-none transition-all duration-300`;
      el.innerHTML = `
        <div style="
          display:flex;
          align-items:center;
          gap:${gap};
          padding:${pad};
          border-radius:9999px;
          background:${isWinner ? "#16a34a" : st.hex};
          color:#ffffff;
          font-weight:900;
          font-size:${fontSize};
          line-height:1;
          border:${border};
          box-shadow:0 6px 18px rgba(15,23,42,0.55);
          opacity:${isDimmed ? "0.28" : "1"};
          transform:scale(${isWinner ? "1.22" : isDimmed ? "0.86" : "1"});
        ">
          <span>${mk.letter}</span>
          <span style="font-size:${symSize};">${st.symbol}</span>
        </div>
      `;
      if (clickable) {
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onPickMarkerRef.current?.(mk.letter);
        });
      }
      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([mk.lng, mk.lat])
        .addTo(map);
      htmlMarkersRef.current.push(marker);
    }
  }, [markers, revealedLetter, compactMarkers, mapReady, hasMarkerPicker]);

  if (mapFailed) {
    return (
      <div className="w-full h-full bg-slate-900 text-slate-200 flex flex-col items-center justify-center p-4 text-center gap-2">
        <AlertTriangle className="w-7 h-7 text-amber-400" />
        <div className="text-xs font-bold">
          Xarita bu qurilmada yuklanmadi — doskaga qarab javob bering
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />
      <button
        type="button"
        onClick={recenterMap}
        title="Xaritani markazga qaytarish"
        className="absolute bottom-3 right-3 z-10 p-2 rounded-xl bg-slate-900/85 hover:bg-slate-800 text-white border border-slate-600/80 shadow-lg backdrop-blur transition"
      >
        <LocateFixed className="w-4 h-4" />
      </button>
    </div>
  );
}

export function QuizMapCanvas(props: QuizMapCanvasProps) {
  return (
    <MapErrorBoundary>
      <QuizMapCanvasInner {...props} />
    </MapErrorBoundary>
  );
}
