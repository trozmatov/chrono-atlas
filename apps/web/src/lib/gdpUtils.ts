/** Time-series interpolation, choropleth color ramp, and formatting helpers for country GDP. */

export type GdpMetric = "gdp_b" | "per_capita";
export type GdpRegionFilter =
  | "all"
  | "central_asia"
  | "asia"
  | "europe"
  | "americas"
  | "mena_africa";

export interface GdpCountrySeries {
  iso: string;
  name_uz: string;
  name_en: string;
  region: Exclude<GdpRegionFilter, "all">;
  center: [number, number];
  /** [year, gdp_billions_usd, gdp_per_capita_usd, pop_millions] */
  points: [number, number, number, number][];
}

export interface GdpInterpolatedPoint {
  gdp_b: number;
  per_capita: number;
  pop_m: number;
}

export interface GdpSnapshot {
  iso: string;
  name_uz: string;
  name_en: string;
  region: Exclude<GdpRegionFilter, "all">;
  center: [number, number];
  gdp_b: number;
  per_capita: number;
  pop_m: number;
  rank: number;
  growth_10y_pct: number | null;
}

export function interpolateCountryAtYear(
  country: GdpCountrySeries,
  year: number
): GdpInterpolatedPoint | null {
  const pts = country.points;
  if (!pts || pts.length === 0) return null;
  if (year < pts[0][0]) return null;

  const last = pts[pts.length - 1];
  if (year >= last[0]) {
    return {
      gdp_b: last[1],
      per_capita: last[2],
      pop_m: last[3],
    };
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (year >= a[0] && year <= b[0]) {
      const span = b[0] - a[0];
      const t = span <= 0 ? 0 : (year - a[0]) / span;
      return {
        gdp_b: a[1] + (b[1] - a[1]) * t,
        per_capita: a[2] + (b[2] - a[2]) * t,
        pop_m: a[3] + (b[3] - a[3]) * t,
      };
    }
  }
  return null;
}

export function buildGdpYearSnapshots(
  series: GdpCountrySeries[],
  year: number,
  metric: GdpMetric
): GdpSnapshot[] {
  const list: GdpSnapshot[] = [];

  for (const country of series) {
    const cur = interpolateCountryAtYear(country, year);
    if (!cur) continue;

    const prev10 = interpolateCountryAtYear(country, year - 10);
    let growth10: number | null = null;
    if (prev10) {
      const baseVal = metric === "gdp_b" ? prev10.gdp_b : prev10.per_capita;
      const curVal = metric === "gdp_b" ? cur.gdp_b : cur.per_capita;
      if (baseVal > 0.01) {
        growth10 = Math.round(((curVal - baseVal) / baseVal) * 1000) / 10;
      }
    }

    list.push({
      iso: country.iso,
      name_uz: country.name_uz,
      name_en: country.name_en,
      region: country.region,
      center: country.center,
      gdp_b: cur.gdp_b,
      per_capita: cur.per_capita,
      pop_m: cur.pop_m,
      rank: 0,
      growth_10y_pct: growth10,
    });
  }

  list.sort((a, b) =>
    metric === "gdp_b" ? b.gdp_b - a.gdp_b : b.per_capita - a.per_capita
  );
  list.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return list;
}

export function getGdpChoroplethColor(value: number, metric: GdpMetric): string {
  if (metric === "per_capita") {
    if (value < 1500) return "#d1fae5";
    if (value < 4000) return "#a7f3d0";
    if (value < 10000) return "#6ee7b7";
    if (value < 22000) return "#34d399";
    if (value < 42000) return "#10b981";
    if (value < 68000) return "#059669";
    return "#065f46";
  }

  if (value < 20) return "#d1fae5";
  if (value < 80) return "#a7f3d0";
  if (value < 250) return "#6ee7b7";
  if (value < 800) return "#34d399";
  if (value < 2500) return "#10b981";
  if (value < 8000) return "#059669";
  return "#065f46";
}

export function formatGdpUsd(gdpBillions: number): string {
  if (!Number.isFinite(gdpBillions) || gdpBillions <= 0) return "$0";
  if (gdpBillions >= 1000) {
    return `$${(gdpBillions / 1000).toFixed(2)}T`;
  }
  if (gdpBillions >= 100) {
    return `$${Math.round(gdpBillions).toLocaleString()}B`;
  }
  if (gdpBillions >= 1) {
    return `$${gdpBillions.toFixed(1)}B`;
  }
  return `$${Math.round(gdpBillions * 1000)}M`;
}

export function formatPerCapita(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return "$0";
  return `$${Math.round(usd).toLocaleString()}`;
}
