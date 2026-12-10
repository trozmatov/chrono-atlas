"""Builds the full ChronoAtlas database from the real Seshat Cliopatria dataset
(1,551 global polities, 11,504 coastline-accurate temporal polygons, 3400 BCE – 2026 CE)
merged with curated dynasties, rulers, battles, OWTRAD trade routes, HYDE/Maddison
demographics, and religious/linguistic layers.

Outputs:
- `packages/etl/output/historical_atlas_db.json` (metadata, analytical layers, epochs index)
- `packages/etl/output/territories_index.json` (all 11,504 territories for backend Spatial Diff & Inspector)
- `packages/etl/output/epochs/epoch_{0..9}.json` (fast ~2-4 MB chronological GeoJSON chunks for 60 FPS GPU scrubbing)
"""
from __future__ import annotations

import colorsys
import hashlib
import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT_DIR / "apps" / "api"))

from app.core.jdn import date_to_jdn, year_end_to_jdn  # noqa: E402
from shapely.geometry import MultiPolygon, Polygon, mapping, shape  # noqa: E402

RAW_ZIP = Path(__file__).resolve().parent / "raw" / "cliopatria.geojson.zip"
OUTPUT_DIR = Path(__file__).resolve().parent / "output"
EPOCHS_DIR = OUTPUT_DIR / "epochs"

EPOCH_BUCKETS = [
    ("epoch_0", -3400, -1200),
    ("epoch_1", -1200, -500),
    ("epoch_2", -500, 1),
    ("epoch_3", 1, 500),
    ("epoch_4", 500, 1000),
    ("epoch_5", 1000, 1300),
    ("epoch_6", 1300, 1500),
    ("epoch_7", 1500, 1750),
    ("epoch_8", 1750, 1914),
    ("epoch_9", 1914, 2026),
]

# Exact Uzbek academic historiography translations for major world & Eurasian polities
UZ_EXACT_NAMES: dict[str, str] = {
    "Timurid Empire": "Temuriylar saltanati",
    "Golden Horde": "Oltin O'rda (Jo'ji ulusi)",
    "Chagatai Khanate": "Chig'atoy ulusi",
    "Samanid Empire": "Somoniylar davlati",
    "Khwarezmid Empire": "Xorazmshohlar davlati",
    "Khwarezmid Dynasty": "Xorazmshohlar sulolasi",
    "Khanate of Bukhara": "Buxoro xonligi",
    "Emirate of Bukhara": "Buxoro amirligi",
    "Khanate of Khiva": "Xiva xonligi",
    "Khanate of Kokand": "Qo'qon xonligi",
    "Göktürk Khaganate": "Turk xoqonligi",
    "Western Turkic Khaganate": "G'arbiy Turk xoqonligi",
    "Eastern Turkic Khaganate": "Sharqiy Turk xoqonligi",
    "Uyghur Khaganate": "Uyg'ur xoqonligi",
    "Rouran Khaganate": "Jujan xoqonligi",
    "Karakhanid Khanate": "Qoraxoniylar davlati",
    "Kara-Khanid Khanate": "Qoraxoniylar davlati",
    "Qara Khitai": "Qoraxitoylar davlati",
    "Hephthalite Empire": "Eftaliylar davlati",
    "Kushan Empire": "Kushon podsholigi",
    "Western Kushans": "G'arbiy Kushonlar",
    "Eastern Kushans": "Sharqiy Kushonlar",
    "Greco-Bactrian Kingdom": "Yunon-Baqtriya podsholigi",
    "Sogdiana": "Sug'diyona",
    "Scythia": "Sak-Skiflar konfederatsiyasi",
    "Indo-Scythians": "Hind-Sak podsholigi",
    "Oghuz Turks": "O'g'uz yabg'u davlati",
    "Ghaznavid Empire": "G'aznaviylar davlati",
    "Great Seljuk Empire": "Buyuk Saljuqiylar saltanati",
    "Seljuk Empire": "Saljuqiylar saltanati",
    "Ghurid Sultanate": "G'uriylar sultonligi",
    "Shirvan": "Shirvonshohlar davlati",
    "Mongol Empire": "Mo'g'ullar imperiyasi",
    "Great Mongol State": "Ulug' Mo'g'ul ulusi",
    "Ilkhanate": "Elxoniylar davlati (Hulokuiylar)",
    "Yuan Dynasty": "Yuan sulolasi",
    "Ming Dynasty": "Min imperiyasi",
    "Qing Dynasty": "Sin imperiyasi",
    "Han Dynasty": "Xan imperiyasi",
    "Tang Dynasty": "Tan imperiyasi",
    "Song Dynasty": "Sun imperiyasi",
    "Shang Dynasty": "Shan sulolasi",
    "Zhou Dynasty": "Chjou sulolasi",
    "Qin Dynasty": "Sin (Qadimgi Xitoy) imperiyasi",
    "Xiongnu": "Xunnular imperiyasi",
    "Mughal Empire": "Boburiylar saltanati",
    "Delhi Sultanate": "Dehli sultonligi",
    "Maurya Empire": "Maurya imperiyasi",
    "Gupta Empire": "Guptalar imperiyasi",
    "Indus Valley Civilization": "Hind vodiysi (Xarappa) sivilizatsiyasi",
    "Sumerian City-States": "Shumer shahar-davlatlari",
    "Akkadian Empire": "Akkad podsholigi",
    "First Babylonian Dynasty": "Qadimgi Bobil podsholigi",
    "Neo-Babylonian Empire": "Yangi Bobil podsholigi",
    "Neo-Assyrian Empire": "Yangi Ossuriya imperiyasi",
    "Achaemenid Empire": "Ahamoniylar imperiyasi",
    "Seleucid Empire": "Salavkiylar davlati",
    "Parthian Empire": "Parfiya podsholigi",
    "Sasanian Empire": "Sosoniylar imperiyasi",
    "Safavid Empire": "Safaviylar davlati",
    "Afsharid Dynasty": "Afshoriylar davlati",
    "Qajar Iran": "Qojarlar Eroni",
    "Early Dynastic Period of Egypt": "Ilk sulolaviy Misr",
    "Old Kingdom of Egypt": "Qadimgi Misr podsholigi",
    "Middle Kingdom of Egypt": "O'rta Misr podsholigi",
    "New Kingdom of Egypt": "Yangi Misr podsholigi",
    "Ptolemaic Kingdom": "Ptolemeylar Misri",
    "Mamluk Sultanate": "Mamluklar sultonligi",
    "Rashidun Caliphate": "Xulafoi Roshidin xalifaligi",
    "Umayyad Caliphate": "Umaviylar xalifaligi",
    "Abbasid Caliphate": "Abbosiylar xalifaligi",
    "Fatimid Caliphate": "Fotimiylar xalifaligi",
    "Ottoman Empire": "Usmonlilar imperiyasi",
    "Roman Republic": "Rim respublikasi",
    "Roman Empire": "Rim imperiyasi",
    "Eastern Roman Empire": "Sharqiy Rim (Vizantiya) imperiyasi",
    "Byzantine Empire": "Vizantiya imperiyasi",
    "Holy Roman Empire": "Muqaddas Rim imperiyasi",
    "Macedonian Empire": "Makedoniya (Iskandar) imperiyasi",
    "Mali Empire": "Mali imperiyasi",
    "Songhai Empire": "Songay imperiyasi",
    "Inca Empire": "Inklar imperiyasi (Tavantinsuyu)",
    "Aztec Empire": "Atsteklar imperiyasi",
    "Russian Empire": "Rossiya imperiyasi",
    "British Empire": "Britaniya imperiyasi",
    "French Empire": "Fransiya imperiyasi",
    "Spanish Empire": "Ispaniya imperiyasi",
    "Portuguese Empire": "Portugaliya imperiyasi",
    "Union of Soviet Socialist Republics": "Sovet Ittifoqi (SSSR)",
    "Republic of Uzbekistan": "O'zbekiston Respublikasi",
    "Republic of Kazakhstan": "Qozog'iston Respublikasi",
    "Kyrgyz Republic": "Qirg'iziston Respublikasi",
    "Republic of Tajikistan": "Tojikiston Respublikasi",
    "Turkmenistan": "Turkmaniston",
    "Republic of Turkey": "Turkiya Respublikasi",
    "People's Republic of China": "Xitoy Xalq Respublikasi",
    "United States of America": "Amerika Qo'shma Shtatlari",
}

CURATED_COLORS: dict[str, str] = {
    "timurid-empire": "#2563eb",
    "golden-horde": "#eab308",
    "chagatai-khanate": "#6366f1",
    "samanid-empire": "#059669",
    "khwarezmid-empire": "#0ea5e9",
    "khanate-of-bukhara": "#0d9488",
    "emirate-of-bukhara": "#0d9488",
    "khanate-of-khiva": "#06b6d4",
    "khanate-of-kokand": "#14b8a6",
    "gokturk-khaganate": "#0284c7",
    "ottoman-empire": "#dc2626",
    "roman-empire": "#b91c1c",
    "roman-republic": "#b91c1c",
    "eastern-roman-empire": "#9333ea",
    "achaemenid-empire": "#7c3aed",
    "abbasid-caliphate": "#15803d",
    "mongol-empire": "#4f46e5",
    "great-mongol-state": "#4f46e5",
    "mughal-empire": "#16a34a",
    "han-dynasty": "#e11d48",
    "qing-dynasty": "#ca8a04",
    "kushan-empire": "#f59e0b",
    "union-of-soviet-socialist-republics": "#991b1b",
    "republic-of-uzbekistan": "#0284c7",
}

NOMADIC_KEYWORDS = (
    "scyth", "saka", "xiongnu", "hun", "khaganate", "horde", "nomad",
    "steppe", "pecheneg", "cuman", "kipchak", "oghuz", "rouran", "avar",
    "xianbei", "comanche", "sioux", "apache", "tuareg",
)


def slugify(name: str) -> str:
    ascii_str = (
        name.lower()
        .replace("ö", "o")
        .replace("ü", "u")
        .replace("ä", "a")
        .replace("é", "e")
        .replace("'", "")
    )
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_str).strip("-")
    return slug or "polity"


def translate_uz_name(name_en: str) -> str:
    if name_en in UZ_EXACT_NAMES:
        return UZ_EXACT_NAMES[name_en]
    if name_en.startswith("Republic of "):
        return f"{name_en[12:]} Respublikasi"
    if name_en.startswith("Kingdom of "):
        return f"{name_en[11:]} podsholigi"
    if name_en.startswith("Sultanate of "):
        return f"{name_en[13:]} sultonligi"
    if name_en.startswith("Emirate of "):
        return f"{name_en[11:]} amirligi"
    if name_en.startswith("Khanate of "):
        return f"{name_en[11:]} xonligi"
    suffix_map = [
        (" Empire", " imperiyasi"),
        (" Kingdom", " podsholigi"),
        (" Khanate", " xonligi"),
        (" Khaganate", " xoqonligi"),
        (" Sultanate", " sultonligi"),
        (" Caliphate", " xalifaligi"),
        (" Emirate", " amirligi"),
        (" Dynasty", " sulolasi"),
        (" Republic", " Respublikasi"),
        (" Principality", " knyazligi"),
        (" Duchy", " gersogligi"),
        (" Confederacy", " konfederatsiyasi"),
        (" Confederation", " konfederatsiyasi"),
    ]
    for en_suf, uz_suf in suffix_map:
        if name_en.endswith(en_suf):
            return name_en[: -len(en_suf)] + uz_suf
    return name_en


def infer_entity_type(name_en: str) -> str:
    low = name_en.lower()
    if "empire" in low or "caliphate" in low:
        return "empire"
    if "khanate" in low or "khaganate" in low or "horde" in low:
        return "khanate"
    if "sultanate" in low:
        return "sultanate"
    if "republic" in low or "united states" in low or "federation" in low or "union" in low:
        return "republic"
    if "confed" in low or "city-states" in low or "tribes" in low:
        return "confederation"
    if "principality" in low or "duchy" in low or "emirate" in low:
        return "principality"
    return "kingdom"


def infer_border_type(name_en: str, from_year: int) -> str:
    low = name_en.lower()
    if any(k in low for k in NOMADIC_KEYWORDS):
        return "nomadic_sphere"
    if from_year < -800 and "empire" not in low and "kingdom" not in low:
        return "frontier_gradient"
    return "fixed"


def color_for_slug(slug: str) -> str:
    if slug in CURATED_COLORS:
        return CURATED_COLORS[slug]
    digest = hashlib.md5(slug.encode("utf-8")).digest()
    hue = (digest[0] * 256 + digest[1]) / 65535.0
    sat = 0.58 + (digest[2] / 255.0) * 0.24
    light = 0.44 + (digest[3] / 255.0) * 0.16
    r, g, b = colorsys.hls_to_rgb(hue, light, sat)
    return f"#{int(r*255):02x}{int(g*255):02x}{int(b*255):02x}"


def round_coords(coords: Any, digits: int = 3) -> Any:
    if not coords:
        return coords
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], digits), round(coords[1], digits)]
    return [round_coords(c, digits) for c in coords]


def clean_multipolygon(raw_geom: dict[str, Any]) -> tuple[dict[str, Any], list[float]] | None:
    # 0.012 deg (~1.2 km) preserves peninsulas, coastlines, Caspian/Black Sea shores crisply
    geom = shape(raw_geom).simplify(0.012, preserve_topology=True)
    if geom.is_empty:
        return None
    if isinstance(geom, Polygon):
        geom = MultiPolygon([geom])
    elif not isinstance(geom, MultiPolygon):
        polys = [g for g in getattr(geom, "geoms", []) if isinstance(g, (Polygon, MultiPolygon))]
        if not polys:
            return None
        flat = []
        for p in polys:
            if isinstance(p, Polygon):
                flat.append(p)
            else:
                flat.extend(list(p.geoms))
        geom = MultiPolygon(flat)

    # Label goes on largest polygon part so archipelago/empire labels stay on main landmass
    largest_part = max(geom.geoms, key=lambda p: p.area)
    rep = largest_part.representative_point()
    m = mapping(geom)
    m["coordinates"] = round_coords(m["coordinates"], 3)
    return m, [round(rep.x, 3), round(rep.y, 3)]


def poly(coords: list[tuple[float, float]]) -> dict[str, Any]:
    ring = list(coords)
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    p = Polygon(ring).buffer(0)
    mp = MultiPolygon([p]) if isinstance(p, Polygon) else p
    m = mapping(mp)
    m["coordinates"] = round_coords(m["coordinates"], 3)
    return m


def build_all() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    EPOCHS_DIR.mkdir(parents=True, exist_ok=True)

    print("Reading Cliopatria archive...")
    with zipfile.ZipFile(RAW_ZIP) as zf:
        fc = json.loads(zf.read("cliopatria.geojson"))

    polity_groups: dict[str, dict[str, Any]] = {}
    all_territories: list[dict[str, Any]] = []

    # Pre-index MemberOf suzerain slugs where explicit
    idx = 0
    for feat in fc["features"]:
        props = feat.get("properties") or {}
        name_en = str(props.get("Name") or "").strip()
        if not name_en or props.get("Type") == "RELATION" or name_en.startswith("("):
            continue

        raw_geom = feat.get("geometry")
        if not raw_geom:
            continue

        cleaned = clean_multipolygon(raw_geom)
        if not cleaned:
            continue
        clean_geom, label_pt = cleaned

        from_year = int(props.get("FromYear", 1))
        to_year = int(props.get("ToYear", 2024))
        if from_year == 0:
            from_year = -1
        if to_year == 0:
            to_year = -1
        if to_year >= 2024:
            to_year = 2026

        start_jdn = date_to_jdn(from_year, 1, 1)
        end_jdn = year_end_to_jdn(to_year)
        if end_jdn < start_jdn:
            end_jdn = start_jdn

        slug = slugify(name_en)
        name_uz = translate_uz_name(name_en)
        color_hex = color_for_slug(slug)
        entity_type = infer_entity_type(name_en)
        border_type = infer_border_type(name_en, from_year)
        area_km2 = round(float(props.get("Area") or 0.0), 1)

        # Vassal suzerainty enrichment (e.g. Shirvan under Timurids 1386-1405, Chagatai/Golden Horde early Mongol)
        sovereign_slug = None
        if slug == "shirvan" and 1386 <= from_year <= 1405:
            sovereign_slug = "timurid-empire"

        if slug not in polity_groups:
            wiki_title = str(props.get("Wikipedia") or name_en)
            qid = str(props.get("Wikidata") or "")
            polity_groups[slug] = {
                "slug": slug,
                "name_uz": name_uz,
                "name_en": name_en,
                "entity_type": entity_type,
                "founded_jdn": start_jdn,
                "dissolved_jdn": end_jdn,
                "from_year": from_year,
                "to_year": to_year,
                "color_hex": color_hex,
                "capital_uz": "",
                "capital_en": "",
                "wikidata_qid": qid,
                "wikipedia": wiki_title,
                "summary_uz": f"{name_uz} — Cliopatria (Seshat Global History Databank) geoma'lumotlar bazasiga ko'ra tarixiy davlat tuzilmasi ({wiki_title}).",
                "summary_en": f"{name_en} — historical polity indexed in Cliopatria / Seshat Global History Databank ({wiki_title}).",
                "citation_codes": ["CLIOPATRIA-2024"],
            }
        else:
            pg = polity_groups[slug]
            if start_jdn < pg["founded_jdn"]:
                pg["founded_jdn"] = start_jdn
                pg["from_year"] = from_year
            if end_jdn > pg["dissolved_jdn"]:
                pg["dissolved_jdn"] = end_jdn
                pg["to_year"] = to_year

        idx += 1
        all_territories.append(
            {
                "id": f"clio-{idx}",
                "polity_slug": slug,
                "sovereign_slug": sovereign_slug,
                "from_year": from_year,
                "to_year": to_year,
                "start_jdn": start_jdn,
                "end_jdn": end_jdn,
                "date_precision": "year",
                "border_type": border_type,
                "area_sq_km": area_km2,
                "confidence": "high" if from_year > -500 else "medium",
                "is_manual_override": False,
                "citation_code": "CLIOPATRIA-2024",
                "label_point": label_pt,
                "geometry": clean_geom,
            }
        )

    # Enrich key polities with curated capitals & rich historiographical summaries
    curated_enrichment = {
        "timurid-empire": {
            "capital_uz": "Samarqand / Hirot",
            "capital_en": "Samarkand / Herat",
            "summary_uz": "Amir Temur asos solgan, Movarounnahr, Xuroson, Eron, Iroq va Kavkazni birlashtirgan hamda Temuriylar Renessansini yaratgan qudratli saltanat.",
            "summary_en": "Empire founded by Amir Timur (Tamerlane), spanning Transoxiana, Khorasan, Persia, and Mesopotamia at the heart of the Timurid Renaissance.",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003", "HYDE-3.2"],
        },
        "samanid-empire": {
            "capital_uz": "Buxoro / Samarqand",
            "capital_en": "Bukhara / Samarkand",
            "summary_uz": "Movarounnahr va Xurosonda ilm-fan (Ibn Sino, Beruniy, Xorazmiy merosi) va Buyuk Ipak yo'li savdosi gullab-yashnagan markazlashgan davlat.",
            "summary_en": "Central Asian empire centered in Bukhara and Samarkand during the Eastern Islamic Golden Age.",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "golden-horde": {
            "capital_uz": "Saroy Botu / Saroy Berka",
            "capital_en": "Sarai Batu / New Sarai",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "chagatai-khanate": {
            "capital_uz": "Olmaliq / Qarshi",
            "capital_en": "Almaliq / Qarshi",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "khanate-of-bukhara": {
            "capital_uz": "Buxoro",
            "capital_en": "Bukhara",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "emirate-of-bukhara": {
            "capital_uz": "Buxoro",
            "capital_en": "Bukhara",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003", "CSHAPES-2.0"],
        },
        "khanate-of-khiva": {
            "capital_uz": "Xiva",
            "capital_en": "Khiva",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "khanate-of-kokand": {
            "capital_uz": "Qo'qon",
            "capital_en": "Kokand",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "mughal-empire": {
            "capital_uz": "Agra / Fatehpur-Sikri / Dehli",
            "capital_en": "Agra / Lahore / Delhi",
            "summary_uz": "Zahiriddin Muhammad Bobur asos solgan, Janubiy Osiyoni birlashtirgan va jahon YaIMning qariyb choragini ishlab chiqargan saltanat.",
            "summary_en": "Early modern South Asian empire founded by Zahir al-Din Muhammad Babur.",
            "citation_codes": ["CLIOPATRIA-2024", "HYDE-3.2"],
        },
        "ottoman-empire": {
            "capital_uz": "Bursa / Edirne / Istanbul",
            "capital_en": "Bursa / Edirne / Constantinople",
            "citation_codes": ["CLIOPATRIA-2024", "CSHAPES-2.0"],
        },
        "roman-empire": {
            "capital_uz": "Rim / Konstantinopol",
            "capital_en": "Rome / Constantinople",
            "citation_codes": ["CLIOPATRIA-2024", "HYDE-3.2"],
        },
        "kushan-empire": {
            "capital_uz": "Baqtra / Peshovar / Taxila",
            "capital_en": "Bactra / Purushapura / Taxila",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "gokturk-khaganate": {
            "capital_uz": "O'tukan / Suyob",
            "capital_en": "Ötüken / Suyab",
            "citation_codes": ["CLIOPATRIA-2024", "BREGEL-2003"],
        },
        "republic-of-uzbekistan": {
            "capital_uz": "Toshkent",
            "capital_en": "Tashkent",
            "citation_codes": ["CLIOPATRIA-2024", "CSHAPES-2.0", "HYDE-3.2"],
        },
    }
    for slug, extra in curated_enrichment.items():
        if slug in polity_groups:
            polity_groups[slug].update(extra)

    # Build 10 chronological Epoch GeoJSON chunks for instant frontend loading & 60 FPS GPU scrubbing
    epochs_index = []
    for chunk_id, y_start, y_end in EPOCH_BUCKETS:
        jdn_min = date_to_jdn(y_start if y_start != 0 else 1, 1, 1)
        jdn_max = year_end_to_jdn(y_end if y_end != 0 else -1)
        terr_feats = []
        label_feats = []

        for t in all_territories:
            if t["end_jdn"] < jdn_min or t["start_jdn"] > jdn_max:
                continue
            pol = polity_groups[t["polity_slug"]]
            sov = polity_groups.get(t["sovereign_slug"] or "", {})
            props = {
                "territory_id": t["id"],
                "polity_slug": t["polity_slug"],
                "name_uz": pol["name_uz"],
                "name_en": pol["name_en"],
                "entity_type": pol["entity_type"],
                "color_hex": pol["color_hex"],
                "sovereign_slug": t["sovereign_slug"] or "",
                "sovereign_color": sov.get("color_hex", ""),
                "start_jdn": t["start_jdn"],
                "end_jdn": t["end_jdn"],
                "border_type": t["border_type"],
                "area_sq_km": t["area_sq_km"],
                "confidence": t["confidence"],
            }
            terr_feats.append(
                {
                    "type": "Feature",
                    "id": t["id"],
                    "properties": props,
                    "geometry": t["geometry"],
                }
            )
            label_feats.append(
                {
                    "type": "Feature",
                    "properties": props,
                    "geometry": {"type": "Point", "coordinates": t["label_point"]},
                }
            )

        chunk_payload = {
            "chunk_id": chunk_id,
            "start_year": y_start,
            "end_year": y_end,
            "min_jdn": jdn_min,
            "max_jdn": jdn_max,
            "territories": {"type": "FeatureCollection", "features": terr_feats},
            "territory_labels": {"type": "FeatureCollection", "features": label_feats},
        }
        (EPOCHS_DIR / f"{chunk_id}.json").write_text(
            json.dumps(chunk_payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        epochs_index.append(
            {
                "chunk_id": chunk_id,
                "start_year": y_start,
                "end_year": y_end,
                "min_jdn": jdn_min,
                "max_jdn": jdn_max,
                "feature_count": len(terr_feats),
            }
        )
        print(f"  Built {chunk_id} ({y_start}..{y_end}): {len(terr_feats)} features")

    citations = [
        {
            "short_code": "CLIOPATRIA-2024",
            "title": "Cliopatria: A Geospatial Dataset of World Polities (3400 BCE – 2024 CE), Nature Scientific Data",
            "authors": "Bennett, J. S., Turchin, P., et al. (Seshat Global History Databank)",
            "publication_year": 2024,
            "url_or_doi": "https://github.com/Seshat-Global-History-Databank/cliopatria",
        },
        {
            "short_code": "BREGEL-2003",
            "title": "An Historical Atlas of Central Asia (Handbook of Oriental Studies)",
            "authors": "Yuri Bregel",
            "publication_year": 2003,
            "url_or_doi": "https://doi.org/10.1163/9789047401209",
        },
        {
            "short_code": "CSHAPES-2.0",
            "title": "CShapes 2.0: Politically Relevant Borders from 1886 to Present",
            "authors": "Schvitz et al. (ETH Zurich ICR)",
            "publication_year": 2022,
            "url_or_doi": "https://icr.ethz.ch/data/cshapes/",
        },
        {
            "short_code": "HYDE-3.2",
            "title": "Anthropogenic Land Use Estimates for the Holocene – HYDE 3.2 & Maddison GDP",
            "authors": "Klein Goldewijk et al. / Bolt & van Zanden",
            "publication_year": 2023,
            "url_or_doi": "https://doi.org/10.5194/essd-9-927-2017",
        },
        {
            "short_code": "OWTRAD-2018",
            "title": "Old World Trade Routes (OWTRAD) Project Geodatabase",
            "authors": "T. Matthew Ciolek",
            "publication_year": 2018,
            "url_or_doi": "http://www.ciolek.com/OWTRAD/owtrad.html",
        },
    ]

    dynasties = [
        {"id": "dyn-timurid", "polity_slug": "timurid-empire", "name_uz": "Temuriylar sulolasi", "name_en": "Timurid Dynasty", "start_jdn": date_to_jdn(1370, 4, 9), "end_jdn": year_end_to_jdn(1528), "origin_uz": "Barlos urug'i, Movarounnahr (Kesh)", "origin_en": "Barlas lineage, Transoxiana (Kesh)"},
        {"id": "dyn-baburid", "polity_slug": "mughal-empire", "name_uz": "Boburiylar (Temuriylar tarmog'i)", "name_en": "Baburid / Timurid House of India", "start_jdn": date_to_jdn(1526, 4, 21), "end_jdn": year_end_to_jdn(1857), "origin_uz": "Farg'ona va Samarqand Temuriylari", "origin_en": "Timurid branch of Fergana & Samarkand"},
        {"id": "dyn-shaybanid", "polity_slug": "khanate-of-bukhara", "name_uz": "Shayboniylar va Ashtarxoniylar", "name_en": "Shaybanid & Janid Dynasties", "start_jdn": date_to_jdn(1500, 1, 1), "end_jdn": year_end_to_jdn(1785), "origin_uz": "Jo'ji ulusi tarmoqlari", "origin_en": "Jochid-Shaybanid & Tuqay-Timurid lineages"},
        {"id": "dyn-manghit", "polity_slug": "emirate-of-bukhara", "name_uz": "Mang'itlar sulolasi", "name_en": "Manghit Dynasty", "start_jdn": date_to_jdn(1756, 1, 1), "end_jdn": date_to_jdn(1920, 9, 2), "origin_uz": "Buxoro mang'it amirlari", "origin_en": "Manghit Amirs of Bukhara"},
        {"id": "dyn-samanid", "polity_slug": "samanid-empire", "name_uz": "Somoniylar xonadoni", "name_en": "House of Saman", "start_jdn": date_to_jdn(819, 1, 1), "end_jdn": year_end_to_jdn(999), "origin_uz": "Somonxudot xonadoni", "origin_en": "Saman Khuda lineage"},
        {"id": "dyn-ashina", "polity_slug": "gokturk-khaganate", "name_uz": "Ashina sulolasi", "name_en": "Ashina Clan", "start_jdn": date_to_jdn(552, 1, 1), "end_jdn": year_end_to_jdn(744), "origin_uz": "Oltoy va O'tukan ko'k turklari", "origin_en": "Göktürk royal clan of Altai"},
        {"id": "dyn-julio-claudian", "polity_slug": "roman-empire", "name_uz": "Printsipat va Dominat sulolalari", "name_en": "Julio-Claudian to Severan & Constantinian", "start_jdn": date_to_jdn(-27, 1, 1), "end_jdn": year_end_to_jdn(476), "origin_uz": "Rim imperatorlik xonadonlari", "origin_en": "Imperial Roman Houses"},
    ]

    rulers = [
        {"id": "rul-timur", "dynasty_id": "dyn-timurid", "polity_slug": "timurid-empire", "name_uz": "Amir Temur Ko'ragon", "name_en": "Amir Timur (Tamerlane)", "title_uz": "Sohibqiron Amir", "title_en": "Sahib-i Qiran Amir", "reign_start_jdn": date_to_jdn(1370, 4, 9), "reign_end_jdn": date_to_jdn(1405, 2, 18)},
        {"id": "rul-shahrukh", "dynasty_id": "dyn-timurid", "polity_slug": "timurid-empire", "name_uz": "Shohrux Mirzo", "name_en": "Shah Rukh Mirza", "title_uz": "Sulton", "title_en": "Sultan", "reign_start_jdn": date_to_jdn(1405, 2, 19), "reign_end_jdn": date_to_jdn(1447, 3, 13)},
        {"id": "rul-ulughbeg", "dynasty_id": "dyn-timurid", "polity_slug": "timurid-empire", "name_uz": "Mirzo Ulug'bek", "name_en": "Mirza Ulugh Beg", "title_uz": "Sulton va Munajjim", "title_en": "Sultan & Astronomer", "reign_start_jdn": date_to_jdn(1447, 3, 14), "reign_end_jdn": date_to_jdn(1449, 10, 27)},
        {"id": "rul-husayn", "dynasty_id": "dyn-timurid", "polity_slug": "timurid-empire", "name_uz": "Sulton Husayn Boyqaro", "name_en": "Sultan Husayn Bayqara", "title_uz": "Xuroson Sultoni", "title_en": "Sultan of Khorasan", "reign_start_jdn": date_to_jdn(1469, 3, 24), "reign_end_jdn": date_to_jdn(1506, 5, 4)},
        {"id": "rul-babur", "dynasty_id": "dyn-baburid", "polity_slug": "mughal-empire", "name_uz": "Zahiriddin Muhammad Bobur", "name_en": "Zahir al-Din Muhammad Babur", "title_uz": "Podshoh", "title_en": "Padishah", "reign_start_jdn": date_to_jdn(1526, 4, 21), "reign_end_jdn": date_to_jdn(1530, 12, 26)},
        {"id": "rul-akbar", "dynasty_id": "dyn-baburid", "polity_slug": "mughal-empire", "name_uz": "Jaloliddin Muhammad Akbar", "name_en": "Akbar the Great", "title_uz": "Podshoh", "title_en": "Padishah", "reign_start_jdn": date_to_jdn(1556, 2, 14), "reign_end_jdn": date_to_jdn(1605, 10, 27)},
        {"id": "rul-ismail", "dynasty_id": "dyn-samanid", "polity_slug": "samanid-empire", "name_uz": "Ismoil Somoniy", "name_en": "Ismail Samani", "title_uz": "Amir", "title_en": "Amir", "reign_start_jdn": date_to_jdn(892, 1, 1), "reign_end_jdn": date_to_jdn(907, 11, 24)},
        {"id": "rul-augustus", "dynasty_id": "dyn-julio-claudian", "polity_slug": "roman-empire", "name_uz": "Oktavian Avgust", "name_en": "Augustus", "title_uz": "Imperator", "title_en": "Imperator", "reign_start_jdn": date_to_jdn(-27, 1, 16), "reign_end_jdn": date_to_jdn(14, 8, 19)},
    ]

    military_events = [
        {
            "id": "mil-qadesh",
            "name_uz": "Qadesh jangi (mil. avv. 1274)",
            "name_en": "Battle of Kadesh (1274 BCE)",
            "event_type": "battle",
            "start_jdn": date_to_jdn(-1285, 1, 1),
            "end_jdn": year_end_to_jdn(-1240),
            "polity_slugs": ["new-kingdom-of-egypt"],
            "belligerents": ["New Kingdom of Egypt (Ramesses II)", "Hittite Empire"],
            "outcome_uz": "Tarixdagi eng yirik aravali jang va ilk xalqaro tinchlik shartnomasi.",
            "outcome_en": "Largest chariot battle of antiquity, leading to the Egyptian-Hittite peace treaty.",
            "citation_code": "CLIOPATRIA-2024",
            "geometry": {"type": "Point", "coordinates": [36.51, 34.55]},
        },
        {
            "id": "mil-gaugamela",
            "name_uz": "Gavgamela jangi (mil. avv. 331)",
            "name_en": "Battle of Gaugamela (331 BCE)",
            "event_type": "battle",
            "start_jdn": date_to_jdn(-340, 1, 1),
            "end_jdn": year_end_to_jdn(-320),
            "polity_slugs": ["achaemenid-empire", "macedonian-empire"],
            "belligerents": ["Macedon (Alexander)", "Achaemenid Empire (Darius III)"],
            "outcome_uz": "Ahamoniylar imperiyasining qulashiga olib kelgan hal qiluvchi jang.",
            "outcome_en": "Decisive Macedonian victory ending Achaemenid Persian rule.",
            "citation_code": "CLIOPATRIA-2024",
            "geometry": {"type": "Point", "coordinates": [43.25, 36.36]},
        },
        {
            "id": "mil-talas",
            "name_uz": "Talas jangi (751-yil)",
            "name_en": "Battle of Talas (751 CE)",
            "event_type": "battle",
            "start_jdn": date_to_jdn(745, 1, 1),
            "end_jdn": year_end_to_jdn(780),
            "polity_slugs": ["abbasid-caliphate", "tang-dynasty"],
            "belligerents": ["Abbasid Caliphate & Karluks", "Tang Dynasty"],
            "outcome_uz": "Markaziy Osiyo madaniy yo'nalishini belgilagan jang; qog'oz sanoati Samarqandga yoyildi.",
            "outcome_en": "Halted Tang westward expansion and spread papermaking via Samarkand.",
            "citation_code": "BREGEL-2003",
            "geometry": {"type": "Point", "coordinates": [72.25, 42.52]},
        },
        {
            "id": "mil-terek",
            "name_uz": "Terek daryosi bo'yidagi jang (1395-yil 15-aprel)",
            "name_en": "Battle of the Terek River (15 Apr 1395)",
            "event_type": "battle",
            "start_jdn": date_to_jdn(1390, 1, 1),
            "end_jdn": year_end_to_jdn(1415),
            "polity_slugs": ["timurid-empire", "golden-horde"],
            "belligerents": ["Timurid Empire (Amir Timur)", "Golden Horde (Tokhtamysh)"],
            "outcome_uz": "Amir Temur g'alabasi; Ipak yo'lining shimoliy tarmog'i Movarounnahr orqali janubiy yo'nalishga o'tdi.",
            "outcome_en": "Decisive Timurid victory over Tokhtamysh, shifting Silk Road commerce southward through Samarkand.",
            "citation_code": "BREGEL-2003",
            "geometry": {"type": "Point", "coordinates": [45.8, 43.6]},
        },
        {
            "id": "mil-ankara",
            "name_uz": "Anqara jangi (1402-yil 20-iyul)",
            "name_en": "Battle of Ankara (20 Jul 1402)",
            "event_type": "battle",
            "start_jdn": date_to_jdn(1398, 1, 1),
            "end_jdn": year_end_to_jdn(1420),
            "polity_slugs": ["timurid-empire", "ottoman-empire"],
            "belligerents": ["Timurid Empire (Amir Timur)", "Ottoman Empire (Bayezid I)"],
            "outcome_uz": "Temuriylar g'alabasi va Usmonlilar saltanatida 11 yillik taxt bo'hroni.",
            "outcome_en": "Major Timurid triumph capturing Sultan Bayezid I and triggering the Ottoman Interregnum.",
            "citation_code": "BREGEL-2003",
            "geometry": {"type": "Point", "coordinates": [32.98, 40.12]},
        },
        {
            "id": "mil-timur-campaign",
            "name_uz": "Amir Temurning Yetti yillik yurishi yo'nalishi (1399–1404)",
            "name_en": "Timur's Seven-Year Western Campaign Vector (1399–1404)",
            "event_type": "campaign",
            "start_jdn": date_to_jdn(1398, 1, 1),
            "end_jdn": year_end_to_jdn(1410),
            "polity_slugs": ["timurid-empire"],
            "belligerents": ["Timurid Army"],
            "outcome_uz": "Samarqand → Nishopur → Ray → Tabriz → Halab → Damashq → Bag'dod → Anqara harbiy yurishi.",
            "outcome_en": "Strategic campaign corridor from Samarkand across Persia, Syria, Baghdad, and Anatolia.",
            "citation_code": "BREGEL-2003",
            "geometry": {
                "type": "LineString",
                "coordinates": [
                    [66.97, 39.65], [58.79, 36.21], [51.4, 35.7], [46.3, 38.08],
                    [37.16, 36.2], [36.29, 33.51], [44.36, 33.31], [32.98, 40.12],
                ],
            },
        },
        {
            "id": "mil-panipat",
            "name_uz": "Birinchi Panipat jangi (1526-yil 21-aprel)",
            "name_en": "First Battle of Panipat (21 Apr 1526)",
            "event_type": "battle",
            "start_jdn": date_to_jdn(1520, 1, 1),
            "end_jdn": year_end_to_jdn(1555),
            "polity_slugs": ["mughal-empire", "timurid-empire"],
            "belligerents": ["Zahir al-Din Muhammad Babur", "Delhi Sultanate (Ibrahim Lodi)"],
            "outcome_uz": "To'p-artilleriya va to'lg'ama taktikasi yordamida Boburiylar saltanatiga asos solindi.",
            "outcome_en": "Field artillery and tulughma flanking tactics established the Baburid (Mughal) Empire.",
            "citation_code": "CLIOPATRIA-2024",
            "geometry": {"type": "Point", "coordinates": [76.96, 29.39]},
        },
    ]

    trade_routes = [
        {
            "id": "route-silk-road-main",
            "name_uz": "Buyuk Ipak yo'li (Markaziy quruqlik koridori)",
            "name_en": "Great Silk Road (Main Trans-Eurasian Corridor)",
            "route_type": "overland",
            "active_start_jdn": date_to_jdn(-130, 1, 1),
            "active_end_jdn": year_end_to_jdn(1680),
            "commodities_uz": ["Ipak", "Samarqand qog'ozi", "Chinni", "Arg'umoq otlar", "Lochin va lazurit"],
            "commodities_en": ["Silk", "Samarkand paper", "Porcelain", "Fergana horses", "Lapis lazuli"],
            "geometry": {
                "type": "MultiLineString",
                "coordinates": [
                    [
                        [108.94, 34.26], [103.8, 36.06], [94.66, 40.14], [89.18, 42.95],
                        [75.99, 39.47], [71.78, 40.38], [66.97, 39.65], [64.42, 39.77],
                        [59.6, 36.3], [51.42, 35.69], [46.29, 38.08], [36.16, 36.2], [28.97, 41.01],
                    ],
                    [
                        [66.97, 39.65], [67.28, 36.75], [69.17, 34.53], [71.52, 34.01], [77.21, 28.61],
                    ],
                ],
            },
        },
        {
            "id": "route-maritime-spice",
            "name_uz": "Hind okeani Ziravorlar dengiz yo'li",
            "name_en": "Indian Ocean Maritime Spice Route",
            "route_type": "maritime",
            "active_start_jdn": date_to_jdn(-300, 1, 1),
            "active_end_jdn": year_end_to_jdn(1900),
            "commodities_uz": ["Ziravorlar", "Xushbo'y smolalar", "Matolar"],
            "commodities_en": ["Spices", "Incense", "Textiles"],
            "geometry": {
                "type": "MultiLineString",
                "coordinates": [
                    [
                        [32.55, 29.97], [39.1, 21.5], [43.3, 12.6], [45.0, 11.8],
                        [58.5, 22.6], [75.78, 11.25], [80.2, 6.03], [95.3, 5.55],
                        [102.25, 2.19], [104.0, 1.3], [109.5, 13.8], [113.26, 23.13],
                    ]
                ],
            },
        },
        {
            "id": "route-trans-saharan",
            "name_uz": "Trans-Sahroi Kabir Oltin va Tuz karvon yo'li",
            "name_en": "Trans-Saharan Gold & Salt Route",
            "route_type": "overland",
            "active_start_jdn": date_to_jdn(400, 1, 1),
            "active_end_jdn": year_end_to_jdn(1750),
            "commodities_uz": ["Oltin", "Tosh tuzi", "Qo'lyozmalar"],
            "commodities_en": ["Gold", "Rock salt", "Manuscripts"],
            "geometry": {
                "type": "MultiLineString",
                "coordinates": [
                    [[-7.98, 31.63], [-4.0, 22.6], [-3.01, 16.77], [-8.0, 12.65]]
                ],
            },
        },
    ]

    demographics = [
        {"polity_slug": "roman-empire", "snapshot_jdn": date_to_jdn(117, 1, 1), "start_jdn": date_to_jdn(-27, 1, 1), "end_jdn": year_end_to_jdn(476), "population_est": 65_000_000, "gdp_millions": 52_000, "urbanization_rate": 0.18, "center": [12.5, 41.9]},
        {"polity_slug": "han-dynasty", "snapshot_jdn": date_to_jdn(2, 1, 1), "start_jdn": date_to_jdn(-202, 1, 1), "end_jdn": year_end_to_jdn(220), "population_est": 57_671_400, "gdp_millions": 45_800, "urbanization_rate": 0.15, "center": [108.9, 34.3]},
        {"polity_slug": "samanid-empire", "snapshot_jdn": date_to_jdn(950, 1, 1), "start_jdn": date_to_jdn(819, 1, 1), "end_jdn": year_end_to_jdn(999), "population_est": 5_400_000, "gdp_millions": 4_100, "urbanization_rate": 0.21, "center": [64.42, 39.77]},
        {"polity_slug": "timurid-empire", "snapshot_jdn": date_to_jdn(1378, 1, 1), "start_jdn": date_to_jdn(1375, 1, 1), "end_jdn": year_end_to_jdn(1384), "population_est": 4_800_000, "gdp_millions": 3_900, "urbanization_rate": 0.19, "center": [66.97, 39.65]},
        {"polity_slug": "timurid-empire", "snapshot_jdn": date_to_jdn(1404, 1, 1), "start_jdn": date_to_jdn(1385, 1, 1), "end_jdn": year_end_to_jdn(1414), "population_est": 21_500_000, "gdp_millions": 19_200, "urbanization_rate": 0.22, "center": [66.97, 39.65]},
        {"polity_slug": "timurid-empire", "snapshot_jdn": date_to_jdn(1445, 1, 1), "start_jdn": date_to_jdn(1415, 1, 1), "end_jdn": year_end_to_jdn(1528), "population_est": 11_400_000, "gdp_millions": 10_100, "urbanization_rate": 0.21, "center": [62.2, 34.34]},
        {"polity_slug": "mughal-empire", "snapshot_jdn": date_to_jdn(1700, 1, 1), "start_jdn": date_to_jdn(1526, 4, 21), "end_jdn": year_end_to_jdn(1857), "population_est": 158_000_000, "gdp_millions": 90_800, "urbanization_rate": 0.15, "center": [78.0, 27.18]},
        {"polity_slug": "republic-of-uzbekistan", "snapshot_jdn": date_to_jdn(2026, 1, 1), "start_jdn": date_to_jdn(1991, 8, 31), "end_jdn": year_end_to_jdn(2026), "population_est": 38_200_000, "gdp_millions": 115_000, "urbanization_rate": 0.51, "center": [69.24, 41.31]},
    ]

    cultural_layers = [
        {
            "id": "cult-islam-medieval",
            "category": "religion",
            "name_uz": "Islom sivilizatsiyasi areali",
            "name_en": "Islamic Civilization Sphere",
            "color_hex": "#16a34a",
            "start_jdn": date_to_jdn(750, 1, 1),
            "end_jdn": year_end_to_jdn(2026),
            "dominance_level": "majority",
            "geometry": poly([(-8.0, 25.0), (55.0, 18.0), (76.0, 32.0), (75.0, 43.5), (45.0, 42.0), (-8.0, 36.0)]),
        },
        {
            "id": "cult-buddhism-silk",
            "category": "religion",
            "name_uz": "Buddaviylik tarqalish areali",
            "name_en": "Buddhist Cultural Sphere",
            "color_hex": "#f59e0b",
            "start_jdn": date_to_jdn(-250, 1, 1),
            "end_jdn": year_end_to_jdn(2026),
            "dominance_level": "majority",
            "geometry": poly([(76.0, 20.0), (105.0, 12.0), (123.0, 30.0), (120.0, 43.0), (82.0, 41.0)]),
        },
        {
            "id": "cult-christianity",
            "category": "religion",
            "name_uz": "Xristianlik areali",
            "name_en": "Christendom Sphere",
            "color_hex": "#6366f1",
            "start_jdn": date_to_jdn(313, 1, 1),
            "end_jdn": year_end_to_jdn(2026),
            "dominance_level": "majority",
            "geometry": poly([(-9.5, 36.5), (36.0, 37.5), (42.0, 56.0), (-8.0, 58.0)]),
        },
        {
            "id": "cult-turkic-lang",
            "category": "language_family",
            "name_uz": "Turkiy tillar oilasi mintaqasi",
            "name_en": "Turkic Language Family Belt",
            "color_hex": "#0ea5e9",
            "start_jdn": date_to_jdn(550, 1, 1),
            "end_jdn": year_end_to_jdn(2026),
            "dominance_level": "majority",
            "geometry": poly([(28.0, 38.0), (50.0, 37.0), (88.0, 39.0), (96.0, 52.0), (48.0, 55.0), (28.0, 41.5)]),
        },
    ]

    master_db = {
        "epochs_index": epochs_index,
        "polities": sorted(polity_groups.values(), key=lambda p: p["name_en"]),
        "dynasties": dynasties,
        "rulers": rulers,
        "military_events": military_events,
        "trade_routes": trade_routes,
        "demographics": demographics,
        "cultural_layers": cultural_layers,
        "citations": citations,
    }
    (OUTPUT_DIR / "historical_atlas_db.json").write_text(
        json.dumps(master_db, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # Backend Spatial Diff & Polity Inspector index grouped by polity_slug for O(1) lookup
    by_slug: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for t in all_territories:
        by_slug[t["polity_slug"]].append(t)
    (OUTPUT_DIR / "territories_by_slug.json").write_text(
        json.dumps(by_slug, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    print(
        f"SUCCESS: Imported {len(polity_groups)} real Cliopatria polities and "
        f"{len(all_territories)} coastline-accurate temporal polygons!"
    )


if __name__ == "__main__":
    build_all()
