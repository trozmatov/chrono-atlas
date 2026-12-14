/** Mercator-aware curve smoothing & directional arrow sprites for military campaign routes. */

const MAX_LAT = 85;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function toMercator(lng: number, lat: number): [number, number] {
  const cLat = clamp(lat, -MAX_LAT, MAX_LAT);
  const rad = (cLat * Math.PI) / 180;
  const y = (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return [lng, y];
}

function fromMercator(x: number, y: number): [number, number] {
  const lat = (180 / Math.PI) * (2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2);
  return [clamp(x, -180, 180), clamp(lat, -MAX_LAT, MAX_LAT)];
}

function dist2d(a: [number, number], b: [number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function evalCatmullRomSegment(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  samples: number
): [number, number][] {
  const alpha = 0.5; // Centripetal Catmull-Rom: zero cusps or self-intersections
  const dt0 = Math.pow(Math.max(1e-6, dist2d(p0, p1)), alpha);
  const dt1 = Math.pow(Math.max(1e-6, dist2d(p1, p2)), alpha);
  const dt2 = Math.pow(Math.max(1e-6, dist2d(p2, p3)), alpha);

  const t0 = 0;
  const t1 = t0 + dt0;
  const t2 = t1 + dt1;
  const t3 = t2 + dt2;

  const pts: [number, number][] = [];
  for (let i = 1; i <= samples; i++) {
    const t = t1 + ((t2 - t1) * i) / samples;

    const a1x = ((t1 - t) / (t1 - t0)) * p0[0] + ((t - t0) / (t1 - t0)) * p1[0];
    const a1y = ((t1 - t) / (t1 - t0)) * p0[1] + ((t - t0) / (t1 - t0)) * p1[1];
    const a2x = ((t2 - t) / (t2 - t1)) * p1[0] + ((t - t1) / (t2 - t1)) * p2[0];
    const a2y = ((t2 - t) / (t2 - t1)) * p1[1] + ((t - t1) / (t2 - t1)) * p2[1];
    const a3x = ((t3 - t) / (t3 - t2)) * p2[0] + ((t - t2) / (t3 - t2)) * p3[0];
    const a3y = ((t3 - t) / (t3 - t2)) * p2[1] + ((t - t2) / (t3 - t2)) * p3[1];

    const b1x = ((t2 - t) / (t2 - t0)) * a1x + ((t - t0) / (t2 - t0)) * a2x;
    const b1y = ((t2 - t) / (t2 - t0)) * a1y + ((t - t0) / (t2 - t0)) * a2y;
    const b2x = ((t3 - t) / (t3 - t1)) * a2x + ((t - t1) / (t3 - t1)) * a3x;
    const b2y = ((t3 - t) / (t3 - t1)) * a2y + ((t - t1) / (t3 - t1)) * a3y;

    const cx = ((t2 - t) / (t2 - t1)) * b1x + ((t - t1) / (t2 - t1)) * b2x;
    const cy = ((t2 - t) / (t2 - t1)) * b1y + ((t - t1) / (t2 - t1)) * b2y;
    pts.push([cx, cy]);
  }
  return pts;
}

/**
 * Convert sharp straight campaign coordinate vertices into a smooth cartographic spline
 * passing cleanly through every battle waypoint.
 */
export function smoothCampaignCoords(rawCoords: number[][]): number[][] {
  const deduped: number[][] = [];
  for (const pt of rawCoords) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    if (deduped.length === 0) {
      deduped.push([Number(pt[0]), Number(pt[1])]);
    } else {
      const prev = deduped[deduped.length - 1];
      if (Math.hypot(Number(pt[0]) - prev[0], Number(pt[1]) - prev[1]) >= 1e-5) {
        deduped.push([Number(pt[0]), Number(pt[1])]);
      }
    }
  }

  if (deduped.length <= 1) return deduped;

  const merc = deduped.map(([lng, lat]) => toMercator(lng, lat));

  if (merc.length === 2) {
    const [a, b] = merc;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return deduped;

    // Gentle upward/northward perpendicular bow
    let nx = -dy / len;
    let ny = dx / len;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const offset = len * 0.14;
    const ctrl: [number, number] = [
      (a[0] + b[0]) * 0.5 + nx * offset,
      (a[1] + b[1]) * 0.5 + ny * offset,
    ];

    const out: number[][] = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      const mx = omt * omt * a[0] + 2 * omt * t * ctrl[0] + t * t * b[0];
      const my = omt * omt * a[1] + 2 * omt * t * ctrl[1] + t * t * b[1];
      out.push(fromMercator(mx, my));
    }
    return out;
  }

  const first = merc[0];
  const second = merc[1];
  const last = merc[merc.length - 1];
  const prevLast = merc[merc.length - 2];

  const pPrev: [number, number] = [2 * first[0] - second[0], 2 * first[1] - second[1]];
  const pNext: [number, number] = [2 * last[0] - prevLast[0], 2 * last[1] - prevLast[1]];
  const extended: [number, number][] = [pPrev, ...merc, pNext];

  const smoothedMerc: [number, number][] = [first];
  const samplesPerSeg = 16;
  for (let i = 1; i <= extended.length - 3; i++) {
    const segPts = evalCatmullRomSegment(
      extended[i - 1],
      extended[i],
      extended[i + 1],
      extended[i + 2],
      samplesPerSeg
    );
    smoothedMerc.push(...segPts);
  }

  return smoothedMerc.map(([x, y]) => fromMercator(x, y));
}

function computeMercatorBearing(p1: number[], p2: number[]): number {
  const m1 = toMercator(p1[0], p1[1]);
  const m2 = toMercator(p2[0], p2[1]);
  const dx = m2[0] - m1[0];
  const dy = m2[1] - m1[1];
  // Bearing clockwise from North (0 deg = Up / North, 90 deg = East)
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

export function buildEnhancedMilitaryData(raw: GeoJSON.FeatureCollection): {
  military: GeoJSON.FeatureCollection;
  campaignDecor: GeoJSON.FeatureCollection;
} {
  const militaryFeatures: GeoJSON.Feature[] = [];
  const decorFeatures: GeoJSON.Feature[] = [];

  for (const feat of raw.features || []) {
    if (feat.geometry?.type !== "LineString") {
      militaryFeatures.push(feat);
      continue;
    }

    const smoothed = smoothCampaignCoords(feat.geometry.coordinates as number[][]);
    militaryFeatures.push({
      ...feat,
      geometry: {
        type: "LineString",
        coordinates: smoothed,
      },
    });

    if (smoothed.length >= 2) {
      const props = feat.properties || {};
      const sharedProps = {
        id: props.id,
        name_uz: props.name_uz,
        name_en: props.name_en,
        outcome_uz: props.outcome_uz,
        outcome_en: props.outcome_en,
        start_jdn: props.start_jdn,
        end_jdn: props.end_jdn,
      };
      const startPt = smoothed[0];
      const endPt = smoothed[smoothed.length - 1];
      let prevPt = smoothed[smoothed.length - 2];
      for (let idx = smoothed.length - 2; idx >= 0; idx--) {
        if (Math.hypot(endPt[0] - smoothed[idx][0], endPt[1] - smoothed[idx][1]) >= 1e-6) {
          prevPt = smoothed[idx];
          break;
        }
      }
      const bearing = computeMercatorBearing(prevPt, endPt);

      decorFeatures.push({
        type: "Feature",
        properties: { ...sharedProps, kind: "origin" },
        geometry: { type: "Point", coordinates: startPt },
      });
      decorFeatures.push({
        type: "Feature",
        properties: { ...sharedProps, kind: "tip", bearing },
        geometry: { type: "Point", coordinates: endPt },
      });
    }
  }

  return {
    military: { type: "FeatureCollection", features: militaryFeatures },
    campaignDecor: { type: "FeatureCollection", features: decorFeatures },
  };
}

export interface SpriteRgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/**
 * Draw a crisp directional chevron pointing RIGHT (+X) for MapLibre `symbol-placement: "line"`.
 */
export function createCampaignChevronImage(
  haloColor: string,
  fillColor: string
): SpriteRgbaImage | null {
  if (typeof document === "undefined") return null;
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(9, 7);
  ctx.lineTo(23, 16);
  ctx.lineTo(9, 25);

  ctx.strokeStyle = haloColor;
  ctx.lineWidth = 7.5;
  ctx.stroke();

  ctx.strokeStyle = fillColor;
  ctx.lineWidth = 4.2;
  ctx.stroke();

  const img = ctx.getImageData(0, 0, size, size);
  return {
    width: size,
    height: size,
    data: new Uint8Array(img.data.buffer),
  };
}

/**
 * Draw a swept cartographic arrowhead pointing UP (-Y / North = 0 deg) for endpoint markers.
 */
export function createCampaignTipImage(
  haloColor: string,
  fillColor: string
): SpriteRgbaImage | null {
  if (typeof document === "undefined") return null;
  const size = 36;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = "round";

  ctx.beginPath();
  ctx.moveTo(18, 4);
  ctx.lineTo(31, 30);
  ctx.lineTo(18, 24);
  ctx.lineTo(5, 30);
  ctx.closePath();

  ctx.strokeStyle = haloColor;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = fillColor;
  ctx.fill();

  const img = ctx.getImageData(0, 0, size, size);
  return {
    width: size,
    height: size,
    data: new Uint8Array(img.data.buffer),
  };
}
