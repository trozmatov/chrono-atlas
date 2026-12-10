import type { AtlasBundle } from "./api";
import { formatJdnLabel, type Language } from "./jdn";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportActiveGeoJson(bundle: AtlasBundle, jdn: number) {
  const activeFeatures = bundle.territories.features.filter((f) => {
    const p = f.properties || {};
    return p.start_jdn <= jdn && jdn <= p.end_jdn;
  });
  const fc: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: activeFeatures,
  };
  const blob = new Blob([JSON.stringify(fc, null, 2)], {
    type: "application/geo+json;charset=utf-8",
  });
  triggerDownload(blob, `chronoatlas_jdn_${jdn}.geojson`);
}

export function exportActiveCsv(bundle: AtlasBundle, jdn: number, lang: Language) {
  const rows = [
    [
      "polity_slug",
      "name_uz",
      "name_en",
      "entity_type",
      "border_type",
      "area_sq_km",
      "confidence",
      "sovereign_slug",
      "queried_date",
    ].join(","),
  ];

  const dateLabel = formatJdnLabel(jdn, lang);
  for (const f of bundle.territories.features) {
    const p = f.properties || {};
    if (p.start_jdn <= jdn && jdn <= p.end_jdn) {
      rows.push(
        [
          p.polity_slug,
          `"${String(p.name_uz || "").replace(/"/g, '""')}"`,
          `"${String(p.name_en || "").replace(/"/g, '""')}"`,
          p.entity_type,
          p.border_type,
          p.area_sq_km,
          p.confidence,
          p.sovereign_slug || "",
          `"${dateLabel}"`,
        ].join(",")
      );
    }
  }

  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
  triggerDownload(blob, `chronoatlas_polities_jdn_${jdn}.csv`);
}

export function exportActiveSvg(
  bundle: AtlasBundle,
  jdn: number,
  lang: Language,
  theme: "light" | "dark" = "light"
) {
  const width = 1400;
  const height = 750;
  const project = ([lng, lat]: number[]) => {
    const x = ((lng + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const active = bundle.territories.features.filter((f) => {
    const p = f.properties || {};
    return p.start_jdn <= jdn && jdn <= p.end_jdn;
  });

  const paths: string[] = [];
  for (const feat of active) {
    const p = feat.properties || {};
    const geom = feat.geometry;
    if (geom.type === "MultiPolygon") {
      for (const poly of geom.coordinates) {
        for (const ring of poly) {
          const pts = ring.map(project).join(" ");
          const dash =
            p.border_type === "nomadic_sphere"
              ? 'stroke-dasharray="6,4"'
              : p.sovereign_slug
              ? 'stroke-dasharray="3,3"'
              : "";
          paths.push(
            `<polygon points="${pts}" fill="${p.color_hex}" fill-opacity="0.48" stroke="${p.color_hex}" stroke-width="1.8" ${dash} />`
          );
        }
      }
    }
  }

  const bgHex = theme === "light" ? "#b8daf0" : "#0b1322";
  const boxFill = theme === "light" ? "#ffffff" : "#111827";
  const boxStroke = theme === "light" ? "#cbd5e1" : "#334155";
  const textFill = theme === "light" ? "#0f172a" : "#f8fafc";
  const dateLabel = formatJdnLabel(jdn, lang);
  const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="${bgHex}" />
  <g id="historical-territories">
    ${paths.join("\n    ")}
  </g>
  <rect x="24" y="${height - 74}" width="520" height="50" rx="8" fill="${boxFill}" fill-opacity="0.92" stroke="${boxStroke}" />
  <text x="42" y="${height - 43}" fill="${textFill}" font-family="system-ui, sans-serif" font-size="18" font-weight="bold">
    ChronoAtlas — ${dateLabel}
  </text>
</svg>`;

  const blob = new Blob([svgContent], { type: "image/svg+xml;charset=utf-8" });
  triggerDownload(blob, `chronoatlas_vector_${jdn}.svg`);
}

export function exportMapCanvasPng(jdn: number, lang: Language) {
  const sourceCanvas = document.querySelector("canvas.maplibregl-canvas") as HTMLCanvasElement | null;
  if (!sourceCanvas) return;

  const out = document.createElement("canvas");
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height;
  const ctx = out.getContext("2d");
  if (!ctx) return;

  ctx.drawImage(sourceCanvas, 0, 0);
  ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
  ctx.fillRect(24, out.height - 84, 540, 60);
  ctx.strokeStyle = "#3b82f6";
  ctx.strokeRect(24, out.height - 84, 540, 60);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 22px system-ui, sans-serif";
  ctx.fillText(`ChronoAtlas Research — ${formatJdnLabel(jdn, lang)}`, 42, out.height - 46);

  out.toBlob((blob) => {
    if (blob) triggerDownload(blob, `chronoatlas_snapshot_${jdn}.png`);
  }, "image/png");
}
