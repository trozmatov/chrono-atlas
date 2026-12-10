"""Builds a clean physical historical basemap from Natural Earth 50m vector data.

Removes all modern political borders, modern cities, and 20th-century artificial
reservoirs (`featurecla == 'Reservoir'`), outputting crisp land, natural lakes,
and major historical river systems into `apps/web/public/basemap/`.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
RAW_DIR = Path(__file__).resolve().parent / "raw"
PUBLIC_BASEMAP_DIR = ROOT_DIR / "apps" / "web" / "public" / "basemap"


def round_coords(coords: Any, digits: int = 3) -> Any:
    if not coords:
        return coords
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], digits), round(coords[1], digits)]
    return [round_coords(c, digits) for c in coords]


def clean_fc(features: list[dict[str, Any]], keep_props: tuple[str, ...] = ()) -> dict[str, Any]:
    out = []
    for f in features:
        geom = f.get("geometry")
        if not geom or not geom.get("coordinates"):
            continue
        props = f.get("properties") or {}
        out.append(
            {
                "type": "Feature",
                "properties": {k: props.get(k) for k in keep_props if k in props},
                "geometry": {
                    "type": geom["type"],
                    "coordinates": round_coords(geom["coordinates"], 3),
                },
            }
        )
    return {"type": "FeatureCollection", "features": out}


def main() -> None:
    PUBLIC_BASEMAP_DIR.mkdir(parents=True, exist_ok=True)

    land_raw = json.loads((RAW_DIR / "ne_50m_land.geojson").read_text(encoding="utf-8"))
    land_fc = clean_fc(land_raw["features"])
    (PUBLIC_BASEMAP_DIR / "land.geojson").write_text(
        json.dumps(land_fc, separators=(",", ":")), encoding="utf-8"
    )

    lakes_raw = json.loads((RAW_DIR / "ne_50m_lakes.geojson").read_text(encoding="utf-8"))
    # Strip 20th-century artificial reservoirs (Bratsk, Nasser, Tuyamuyun, Chardara, Volta, etc.)
    natural_lakes = [
        f
        for f in lakes_raw["features"]
        if (f.get("properties") or {}).get("featurecla") != "Reservoir"
    ]
    lakes_fc = clean_fc(natural_lakes, ("name",))
    (PUBLIC_BASEMAP_DIR / "lakes.geojson").write_text(
        json.dumps(lakes_fc, separators=(",", ":")), encoding="utf-8"
    )

    rivers_raw = json.loads(
        (RAW_DIR / "ne_50m_rivers_lake_centerlines.geojson").read_text(encoding="utf-8")
    )
    natural_rivers = [
        f
        for f in rivers_raw["features"]
        if (f.get("properties") or {}).get("featurecla") == "River"
    ]
    rivers_fc = clean_fc(natural_rivers, ("name",))
    (PUBLIC_BASEMAP_DIR / "rivers.geojson").write_text(
        json.dumps(rivers_fc, separators=(",", ":")), encoding="utf-8"
    )

    print(
        f"Historical physical basemap ready -> "
        f"land={len(land_fc['features'])}, "
        f"natural_lakes={len(lakes_fc['features'])} (reservoirs stripped), "
        f"rivers={len(rivers_fc['features'])}"
    )


if __name__ == "__main__":
    main()
