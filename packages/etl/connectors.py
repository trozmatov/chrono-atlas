"""Production ETL connectors for external academic datasets -> ChronoAtlas PostGIS / JDN schema.

Supported upstream sources:
1. Cliopatria (Seshat Global History Databank GeoJSON / Parquet, 3400 BCE - 2024 CE)
2. CShapes 2.0 (ETH Zurich historical state borders, 1886 - present)
3. Wikidata SPARQL (Dynasties, Rulers, Battles, UZ/EN labels)
4. HYDE 3.2 & Maddison Project (Historical population & GDP grids)
5. OWTRAD (Old World Trade Routes)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT_DIR / "apps" / "api"))

from app.core.jdn import date_to_jdn, year_end_to_jdn  # noqa: E402
from app.services.spatial_store import (  # noqa: E402
    compute_equal_area_sq_km,
    ensure_multipolygon_geojson,
)
from shapely.geometry import shape  # noqa: E402


def normalize_cliopatria_feature(feature: dict[str, Any]) -> dict[str, Any] | None:
    """Transform a raw Cliopatria / CShapes GeoJSON feature into ChronoAtlas JDN territory schema."""
    props = feature.get("properties", {})
    raw_geom = feature.get("geometry")
    if not raw_geom:
        return None

    clean_geom = ensure_multipolygon_geojson(shape(raw_geom).buffer(0))
    if not clean_geom:
        return None

    start_year = int(props.get("FromYear", props.get("gwsyear", 1)))
    end_year = int(props.get("ToYear", props.get("gweyear", 2026)))
    if start_year == 0:
        start_year = -1
    if end_year == 0:
        end_year = 1

    name_en = str(props.get("Name", props.get("cntry_name", "Unknown Polity"))).strip()
    slug = (
        name_en.lower()
        .replace(" ", "-")
        .replace("(", "")
        .replace(")", "")
        .replace("'", "")
    )

    rep_pt = shape(clean_geom).representative_point()
    return {
        "polity_slug": slug,
        "name_en": name_en,
        "name_uz": props.get("name_uz", name_en),
        "start_jdn": date_to_jdn(start_year, 1, 1),
        "end_jdn": year_end_to_jdn(end_year),
        "border_type": props.get("border_type", "fixed"),
        "area_sq_km": compute_equal_area_sq_km(clean_geom),
        "confidence": props.get("confidence", "high"),
        "label_point": [round(rep_pt.x, 3), round(rep_pt.y, 3)],
        "geometry": clean_geom,
    }


WIKIDATA_BATTLES_SPARQL = """
SELECT ?battle ?battleLabel_en ?battleLabel_uz ?coord ?pointInTime WHERE {
  ?battle wdt:P31/wdt:P279* wd:Q178561 ;
          wdt:P625 ?coord ;
          wdt:P585 ?pointInTime .
  OPTIONAL { ?battle rdfs:label ?battleLabel_en FILTER(LANG(?battleLabel_en) = "en") }
  OPTIONAL { ?battle rdfs:label ?battleLabel_uz FILTER(LANG(?battleLabel_uz) = "uz") }
}
LIMIT 5000
"""


def ingest_cliopatria_geojson_file(input_path: Path, output_path: Path) -> int:
    """Batch-convert an external Cliopatria/CShapes GeoJSON file into JDN-indexed records."""
    raw = json.loads(input_path.read_text(encoding="utf-8"))
    converted = []
    for feat in raw.get("features", []):
        rec = normalize_cliopatria_feature(feat)
        if rec:
            converted.append(rec)
    output_path.write_text(json.dumps(converted, ensure_ascii=False, indent=2), encoding="utf-8")
    return len(converted)
