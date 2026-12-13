"""Build coastline-clipped religion and language cultural layers from Natural Earth land.geojson."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from shapely.geometry import GeometryCollection, MultiPolygon, Polygon, mapping, shape
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT_DIR = Path(__file__).resolve().parents[3]
LAND_GEOJSON_PATH = ROOT_DIR / "apps" / "web" / "public" / "basemap" / "land.geojson"
OUTPUT_JSON_PATH = ROOT_DIR / "apps" / "api" / "app" / "static_data" / "cultural_layers.json"

MIN_PART_AREA_DEG2 = 0.12
SIMPLIFY_TOLERANCE = 0.14


def _clean_geom(geom: Any) -> Any:
    if geom.is_empty:
        return geom
    if not geom.is_valid:
        geom = make_valid(geom)
    return geom


def _extract_polygons(geom: Any) -> list[Polygon]:
    if geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if isinstance(geom, (MultiPolygon, GeometryCollection)):
        out: list[Polygon] = []
        for g in geom.geoms:
            out.extend(_extract_polygons(g))
        return out
    return []


def _round_coords(coords: Any) -> Any:
    if isinstance(coords, (list, tuple)):
        if len(coords) >= 2 and isinstance(coords[0], (int, float)):
            return [round(float(coords[0]), 3), round(float(coords[1]), 3)]
        return [_round_coords(c) for c in coords]
    return coords


def _zone(
    cid: str,
    category: str,
    short_uz: str,
    short_en: str,
    name_uz: str,
    name_en: str,
    description_uz: str,
    description_en: str,
    color_hex: str,
    start_year: int,
    end_year: int,
    rings: list[list[list[float]]],
) -> dict[str, Any]:
    return {
        "id": cid,
        "category": category,
        "short_uz": short_uz,
        "short_en": short_en,
        "name_uz": name_uz,
        "name_en": name_en,
        "description_uz": description_uz,
        "description_en": description_en,
        "color_hex": color_hex,
        "start_year": start_year,
        "end_year": end_year,
        "rings": rings,
    }


def _build_zones_spec() -> list[dict[str, Any]]:
    return [
        # ---------------- RELIGIONS (13 zones covering -3000 to 2026) ----------------
        _zone(
            "cult-ancient-near-east",
            "religion",
            "Qadimgi Misr va Bobil dinlari",
            "Ancient Near Eastern Religions",
            "Qadimgi Misr, Shumer va Bobil panteoni",
            "Ancient Egyptian & Mesopotamian Religions",
            "Nil vodiysi, Mesopotamiya, Shom va Onado'lining ilk sivilizatsiya davri diniy tizimlari.",
            "Early bronze and iron age temple religions across Egypt, Mesopotamia, the Levant, and Anatolia.",
            "#d97706",
            -3000,
            -330,
            [
                [
                    [25.0, 31.6], [29.8, 31.4], [32.6, 31.5], [35.8, 33.2], [35.9, 37.1],
                    [27.0, 39.8], [26.3, 41.2], [36.0, 41.8], [43.5, 40.2], [48.2, 36.8],
                    [49.8, 30.2], [47.8, 29.0], [42.0, 29.2], [36.8, 28.0], [34.5, 22.0],
                    [31.5, 16.0], [29.2, 18.0], [27.5, 24.5], [24.8, 29.0],
                ]
            ],
        ),
        _zone(
            "cult-zoroastrian",
            "religion",
            "Zardushtiylik",
            "Zoroastrianism",
            "Zardushtiylik va qadimgi Eron-Turon areali",
            "Zoroastrianism & Ancient Iranian Sphere",
            "Eron platosi, Xuroson, Baqtriya, Sug'd va Xorazm hududlarida asosiy diniy-madaniy an'ana.",
            "Dominant religious tradition across the Iranian plateau, Khorasan, Bactria, Sogdiana, and Khwarazm.",
            "#f59e0b",
            -1200,
            651,
            [
                [
                    [44.2, 38.5], [48.5, 40.5], [53.2, 41.8], [58.0, 43.2], [63.5, 42.8],
                    [68.8, 42.2], [72.5, 41.0], [74.2, 37.4], [70.8, 34.5], [66.5, 31.0],
                    [62.0, 26.2], [56.5, 25.4], [52.0, 27.6], [48.2, 30.1], [45.0, 33.2],
                ]
            ],
        ),
        _zone(
            "cult-hinduism",
            "religion",
            "Hinduizm",
            "Hinduism",
            "Hinduizm sivilizatsiyasi areali",
            "Hindu Cultural Sphere",
            "Hindiston yarimoroli, Nepal va Hind vodiysi havzasidagi Vedik va klassik hind diniy an'analari.",
            "Vedic and classical Hindu traditions spanning the Indian subcontinent and Nepal.",
            "#f97316",
            -1200,
            2026,
            [
                [
                    [67.2, 24.5], [69.0, 29.5], [73.5, 34.2], [78.5, 32.5], [84.5, 28.5],
                    [89.5, 27.4], [95.0, 28.0], [94.0, 24.0], [91.5, 21.5], [87.0, 21.0],
                    [83.5, 17.5], [80.5, 13.0], [78.2, 8.0], [76.5, 8.8], [73.5, 15.2],
                    [72.2, 20.5], [68.8, 22.8],
                ]
            ],
        ),
        _zone(
            "cult-buddhism-early",
            "religion",
            "Ilk Buddizm (Ipak yo'li)",
            "Early & Silk Road Buddhism",
            "Kushon va Ipak yo'li Buddizmi areali",
            "Kushan & Silk Road Buddhism",
            "Gandhara, Baqtriya, Qashqar, Tarim havzasi, Tibet va Shri-Lankadagi ilk buddaviylik markazlari.",
            "Early Buddhist monastic centers from Gandhara and Bactria across the Tarim Basin to Tibet and Sri Lanka.",
            "#eab308",
            -300,
            1000,
            [
                [
                    [64.5, 36.2], [66.5, 39.8], [71.5, 41.2], [78.0, 42.5], [87.5, 43.2],
                    [96.0, 41.0], [103.5, 37.5], [103.0, 29.0], [98.0, 22.0], [92.0, 22.5],
                    [86.5, 25.5], [79.0, 27.5], [74.0, 32.0], [69.0, 33.8],
                ],
                [
                    [79.2, 5.7], [82.2, 5.7], [82.2, 10.1], [79.2, 10.1],
                ],
            ],
        ),
        _zone(
            "cult-confucian",
            "religion",
            "Konfutsiylik va Daosizm",
            "Confucianism & Daoism",
            "Konfutsiylik va Xitoy ma'naviy sivilizatsiyasi",
            "Confucian & Daoist Civilization",
            "Xitoy, Koreya va Shimoliy Vyetnamdagi Konfutsiy falsafasi hamda Daosizm madaniy makoni.",
            "Confucian social ethics and Daoist philosophy across China proper, Korea, and northern Vietnam.",
            "#e11d48",
            -500,
            2026,
            [
                [
                    [101.0, 21.0], [103.5, 29.0], [105.0, 36.5], [111.5, 40.8], [122.0, 42.5],
                    [129.5, 42.2], [130.5, 34.5], [125.0, 33.0], [122.8, 29.5], [120.2, 23.0],
                    [114.5, 21.8], [108.5, 18.0], [104.5, 19.5],
                ]
            ],
        ),
        _zone(
            "cult-east-asia-buddhism",
            "religion",
            "Sharqiy Osiyo Buddizmi va Sinto",
            "East Asian Buddhism & Shinto",
            "Sharqiy Osiyo Buddizmi, Tibet va Sintoizm",
            "East Asian Buddhism & Shinto",
            "Tibet, Mo'g'uliston, Hindixitoy yarimoroli, Koreya va Yaponiya orollaridagi buddizm va sinto an'analari.",
            "Mahayana, Vajrayana, and Theravada Buddhism alongside Japanese Shinto across East & Mainland SE Asia.",
            "#fb7185",
            550,
            2026,
            [
                [
                    [78.5, 28.5], [82.0, 35.5], [90.0, 41.5], [97.0, 48.0], [108.0, 50.5],
                    [120.0, 49.5], [122.0, 42.5], [109.0, 36.0], [102.0, 28.0], [105.5, 21.5],
                    [109.5, 16.0], [108.0, 8.5], [101.5, 6.0], [97.5, 10.5], [93.5, 17.5],
                    [92.5, 24.5], [87.0, 27.0],
                ],
                [
                    [124.5, 31.0], [126.0, 40.5], [131.5, 42.5], [146.5, 46.0],
                    [146.5, 32.0], [138.0, 30.0], [129.0, 30.0],
                ],
            ],
        ),
        _zone(
            "cult-tengriism",
            "religion",
            "Tangrichilik (Dasht)",
            "Tengriism & Steppe Faiths",
            "Tangrichilik va Buyuk Dasht ko'chmanchi e'tiqodi",
            "Tengriism & Eurasian Steppe Traditions",
            "Oltoy, Mo'g'uliston, Janubiy Sibir va Dashti Qipchoq bo'ylab tarqalgan qadimgi turk-mo'g'ul e'tiqodlari.",
            "Sky-father Tengri worship and shamanic traditions across the Eurasian steppe from the Kipchak plains to Mongolia.",
            "#06b6d4",
            -300,
            1350,
            [
                [
                    [34.0, 46.5], [40.0, 51.5], [52.0, 53.8], [67.0, 55.2], [84.0, 56.0],
                    [104.0, 55.0], [118.0, 51.5], [116.5, 42.5], [100.0, 41.5], [85.0, 43.0],
                    [72.0, 42.5], [58.0, 43.0], [48.0, 45.2],
                ]
            ],
        ),
        _zone(
            "cult-islam-early",
            "religion",
            "Islom sivilizatsiyasi (Ilk davr)",
            "Early Islamic World",
            "Islom dini va xalifalik madaniy areali (632–1070)",
            "Early Islamic Civilization (632–1070)",
            "Arabiston, Shom, Iroq, Misr, Mag'rib, Andalusiya, Eron va Movarounnahrda islomning qaror topishi.",
            "Core Islamic lands from Al-Andalus and North Africa through the Middle East and Iran into Transoxiana.",
            "#10b981",
            632,
            1070,
            [
                [
                    [-16.5, 20.0], [-14.0, 32.0], [-9.5, 38.5], [-3.0, 41.2], [2.5, 37.5],
                    [11.0, 37.2], [24.5, 33.0], [34.5, 34.5], [37.5, 37.2], [44.5, 40.5],
                    [50.0, 41.5], [58.5, 43.0], [67.5, 42.8], [73.8, 41.5], [75.0, 35.5],
                    [72.5, 25.0], [62.0, 24.5], [59.8, 22.0], [54.0, 16.5], [44.5, 12.2],
                    [41.0, 16.0], [34.5, 22.0], [23.0, 22.0], [8.0, 21.5], [-8.0, 19.0],
                ]
            ],
        ),
        _zone(
            "cult-islam-mature",
            "religion",
            "Islom sivilizatsiyasi",
            "Islamic Civilization",
            "Islom sivilizatsiyasi areali",
            "Islamic World",
            "Yaqin Sharq, Shimoliy va G'arbiy Afrika, Onado'li, Markaziy Osiyo, Pokiston, Bangladesh va Malay-Indoneziya arxipelagi.",
            "Islamic cultural and religious sphere across MENA, Anatolia, Central Asia, South Asia, West Africa, and Maritime SE Asia.",
            "#10b981",
            1071,
            2026,
            [
                [
                    [-17.2, 12.5], [-16.0, 26.0], [-7.5, 36.2], [11.5, 37.4], [25.0, 33.0],
                    [26.5, 41.2], [42.0, 42.5], [50.5, 43.5], [60.0, 46.5], [72.0, 46.5],
                    [82.0, 45.5], [88.0, 42.5], [78.0, 36.5], [74.5, 29.0], [69.0, 23.8],
                    [61.5, 24.5], [59.8, 22.0], [54.0, 16.5], [49.0, 11.5], [45.0, 2.0],
                    [40.0, -4.5], [35.0, 6.0], [25.0, 11.0], [10.0, 10.5], [-5.0, 9.5],
                    [-14.5, 10.5],
                ],
                [
                    [88.0, 21.5], [88.0, 26.8], [92.8, 26.8], [92.8, 21.0],
                ],
                [
                    [95.0, 6.5], [106.0, 6.5], [128.0, 3.0], [128.0, -9.5], [105.0, -9.5], [95.0, 0.0],
                ],
            ],
        ),
        _zone(
            "cult-catholic",
            "religion",
            "Katolik xristianlik",
            "Catholic Christendom",
            "Katolik xristianlik (Yevropa)",
            "Catholic Christendom (Europe)",
            "G'arbiy, Janubiy va Markaziy Yevropadagi Rim katolik cherkovi an'analari (Italiya, Fransiya, Ispaniya, Polsha, Irlandiya).",
            "Roman Catholic tradition across Western, Southern, and Central Europe.",
            "#3b82f6",
            500,
            2026,
            [
                [
                    [-10.8, 36.0], [-10.5, 55.8], [-5.0, 56.0], [2.5, 51.2], [6.5, 53.5],
                    [10.2, 54.0], [18.5, 54.8], [24.2, 56.8], [24.5, 50.2], [22.5, 45.5],
                    [18.8, 42.5], [16.5, 38.0], [12.5, 36.8], [7.5, 43.2], [2.5, 42.5],
                    [-2.0, 36.5],
                ]
            ],
        ),
        _zone(
            "cult-catholic-americas",
            "religion",
            "Katolik (Lotin Amerikasi)",
            "Catholic Latin America",
            "Lotin Amerikasi katolik sivilizatsiyasi",
            "Catholic Americas",
            "XVI asrdan boshlab Meksika, Markaziy va Janubiy Amerikada shakllangan katolik madaniy areali.",
            "Roman Catholic sphere established across Mexico, Central America, Caribbean, and South America since the 16th century.",
            "#60a5fa",
            1520,
            2026,
            [
                [
                    [-117.5, 32.5], [-103.0, 31.0], [-97.0, 26.0], [-83.0, 23.5], [-66.0, 19.0],
                    [-52.0, 5.0], [-34.5, -6.0], [-39.0, -21.0], [-53.0, -34.0], [-65.0, -55.0],
                    [-76.0, -54.0], [-74.0, -35.0], [-71.0, -18.0], [-82.0, -4.0], [-88.0, 11.0],
                    [-105.0, 20.0],
                ]
            ],
        ),
        _zone(
            "cult-orthodox",
            "religion",
            "Pravoslav xristianlik",
            "Eastern Orthodox",
            "Pravoslav xristianlik areali",
            "Eastern Orthodox Christendom",
            "Yunoniston, Bolqon, Ruminiya, Gruziya, Armaniston, Ukraina, Belarus va Rossiyadagi Sharqiy pravoslav cherkovlari.",
            "Eastern Orthodox and Oriental Orthodox Christendom across Greece, the Balkans, Caucasus, Ukraine, and Russia.",
            "#8b5cf6",
            500,
            2026,
            [
                [
                    [19.2, 36.2], [19.8, 45.2], [23.5, 48.2], [24.2, 54.0], [28.0, 60.2],
                    [33.0, 69.5], [58.0, 68.5], [64.0, 60.0], [56.0, 54.5], [46.5, 47.0],
                    [46.0, 41.0], [42.0, 38.8], [32.0, 41.5], [27.5, 40.5], [25.5, 35.2],
                ]
            ],
        ),
        _zone(
            "cult-protestant",
            "religion",
            "Protestant xristianlik",
            "Protestantism",
            "Protestant xristianlik areali (Shimoliy Yevropa va Shimoliy Amerika)",
            "Protestant Christendom",
            "Reformasiyadan so'ng Buyuk Britaniya, Skandinaviya, Shimoliy Germaniya, Shimoliy Amerika va Avstraliyada shakllangan areal.",
            "Protestant traditions across Northern Europe, the British Isles, North America, and Oceania following the Reformation.",
            "#0284c7",
            1520,
            2026,
            [
                [
                    [-8.5, 50.0], [-8.0, 59.5], [5.0, 62.0], [18.0, 71.0], [31.0, 70.0],
                    [29.5, 60.5], [21.0, 56.0], [14.5, 53.8], [10.0, 51.0], [3.5, 51.0],
                ],
                [
                    [-140.0, 68.0], [-60.0, 62.0], [-66.0, 44.0], [-77.0, 32.0], [-95.0, 29.0],
                    [-118.0, 32.5], [-126.0, 50.0], [-142.0, 60.0],
                ],
            ],
        ),
        # ---------------- LANGUAGES (12 zones covering -1000 to 2026) ----------------
        _zone(
            "cult-hellenistic",
            "language",
            "Ellinistik yunon tili",
            "Hellenistic Greek",
            "Ellinistik yunon tili va antik madaniyat areali",
            "Hellenistic Greek Linguistic Sphere",
            "Makedoniya, Yunoniston, Egey orollari, Onado'li va Sharqiy O'rta yer dengizi sohillaridagi koyne yunon tili.",
            "Koine Greek linguistic and urban cultural sphere across Greece, Anatolia, and Eastern Mediterranean coasts.",
            "#38bdf8",
            -500,
            600,
            [
                [
                    [19.2, 36.2], [20.5, 41.5], [26.5, 42.2], [35.5, 41.8], [38.0, 37.5],
                    [36.5, 31.0], [30.5, 29.2], [25.0, 34.8], [21.5, 36.2],
                ]
            ],
        ),
        _zone(
            "cult-latin-roman",
            "language",
            "Lotin tili (Rim)",
            "Latin Language",
            "Lotin tili va Rim g'arbiy provinsiyalari areali",
            "Latin Language & Roman Western Sphere",
            "Italiya, Galliya, Iberiya, Britaniya va Shimoliy Afrika shaharlarida davlat va madaniyat tili.",
            "Official administrative and literary Latin across Italy, Iberia, Gaul, Britain, and Roman North Africa.",
            "#ef4444",
            -200,
            700,
            [
                [
                    [-9.8, 36.0], [-9.2, 43.8], [-5.5, 55.0], [1.8, 51.5], [7.5, 51.0],
                    [16.2, 47.8], [19.5, 43.5], [18.5, 38.0], [11.5, 36.2], [4.0, 36.8],
                    [-5.5, 35.8],
                ]
            ],
        ),
        _zone(
            "cult-perso-tajik",
            "language",
            "Eroniy va fors-tojik tillari",
            "Iranian & Perso-Tajik",
            "Eroniy va fors-tojik tillari areali",
            "Iranian & Perso-Tajik Linguistic Sphere",
            "Eron, Afg'oniston, Tojikiston, Xuroson va Samarqand-Buxoro vohasida fors-tojik va qardosh eroniy tillar makoni.",
            "Persian, Tajik, Dari, Kurdish, and Pashto cultural-linguistic continuum across Iran, Afghanistan, and Tajikistan.",
            "#ec4899",
            -550,
            2026,
            [
                [
                    [44.2, 34.5], [44.8, 39.2], [53.8, 37.8], [60.2, 38.2], [65.5, 40.5],
                    [71.8, 41.0], [74.8, 37.5], [71.5, 32.5], [66.0, 29.2], [61.5, 25.4],
                    [56.0, 26.5], [50.2, 29.5], [47.0, 32.0],
                ]
            ],
        ),
        _zone(
            "cult-indo-aryan",
            "language",
            "Hind va dravid tillari",
            "Indo-Aryan & Dravidian",
            "Hind-oriy va dravid tillari oilasi",
            "Indo-Aryan & Dravidian Languages",
            "Hindi, urdu, bengal, panjob, maratxi, tamil va telugu tillari tarqalgan Janubiy Osiyo hududi.",
            "South Asian Indo-Aryan and Dravidian linguistic families spanning Pakistan, India, Nepal, Bangladesh, and Sri Lanka.",
            "#ea580c",
            -1000,
            2026,
            [
                [
                    [66.8, 24.8], [70.2, 33.5], [76.5, 34.8], [84.0, 28.5], [91.5, 26.8],
                    [94.5, 22.5], [88.5, 21.5], [83.5, 17.0], [81.5, 6.2], [79.0, 6.2],
                    [77.0, 8.2], [72.5, 19.5], [68.0, 22.8],
                ]
            ],
        ),
        _zone(
            "cult-sinitic",
            "language",
            "Xitoy (Sinitik) tillari",
            "Sinitic Languages",
            "Xitoy (Sinitik) tillari va iyeroglif yozuvi areali",
            "Sinitic (Chinese) Languages",
            "Mandarin, kanton, vu va min lahjalarini qamrab olgan Sharqiy Xitoy til makoni.",
            "Sinitic language family (Mandarin, Yue, Wu, Min) across historical China proper.",
            "#dc2626",
            -1000,
            2026,
            [
                [
                    [100.5, 22.0], [102.5, 31.5], [104.5, 38.5], [112.0, 41.5], [123.5, 43.2],
                    [125.0, 40.0], [122.5, 30.0], [120.5, 23.0], [113.5, 21.5], [107.0, 21.0],
                ]
            ],
        ),
        _zone(
            "cult-turkic-steppe",
            "language",
            "Turkiy tillar",
            "Turkic Languages",
            "Turkiy tillar oilasi areali (O'zbekistondan Onado'li va Saxagacha)",
            "Turkic Language Family",
            "O'zbek, qozoq, qirg'iz, turkman, uyg'ur, ozarbayjon, turk, tatar, boshqird, oltoy va yoqut (saxa) tillari areali.",
            "Turkic language family stretching from Anatolia, Azerbaijan, and Central Asia across the Volga-Ural to Siberia.",
            "#0ea5e9",
            550,
            2026,
            [
                [
                    [26.2, 36.2], [27.0, 41.5], [37.0, 41.8], [45.0, 41.5], [49.8, 39.5],
                    [50.2, 44.5], [48.5, 56.5], [56.0, 58.0], [68.0, 55.5], [88.0, 55.5],
                    [105.0, 56.0], [132.0, 68.0], [142.0, 63.0], [124.0, 56.0], [98.0, 48.0],
                    [92.0, 41.0], [79.5, 39.5], [73.5, 39.8], [66.5, 37.2], [58.5, 37.5],
                    [53.5, 38.5], [47.5, 37.5], [41.0, 36.8], [32.0, 36.2],
                ]
            ],
        ),
        _zone(
            "cult-arabic",
            "language",
            "Arab tili",
            "Arabic Language",
            "Arab tili areali (Mashriq va Mag'rib)",
            "Arabic Linguistic Sphere",
            "Arabiston yarimoroli, Iroq, Shom, Misr, Sudan, Liviya, Tunis, Jazoir, Marokash va Mavritaniya.",
            "Modern and classical Arabic linguistic sphere from the Arabian Peninsula and Mesopotamia across North Africa.",
            "#059669",
            650,
            2026,
            [
                [
                    [-17.2, 16.0], [-14.0, 32.0], [-5.8, 35.9], [11.2, 37.2], [25.0, 32.5],
                    [34.2, 31.8], [36.2, 36.8], [43.5, 37.2], [48.5, 30.2], [56.2, 26.2],
                    [59.8, 22.4], [54.0, 16.5], [44.2, 12.6], [42.0, 16.0], [38.0, 17.5],
                    [31.5, 13.5], [22.0, 16.0], [5.0, 19.5], [-10.0, 18.0],
                ]
            ],
        ),
        _zone(
            "cult-slavic",
            "language",
            "Slavyan tillari",
            "Slavic Languages",
            "Slavyan tillari oilasi",
            "Slavic Language Family",
            "Sharqiy (rus, ukrain, belarus), g'arbiy (polyak, chex, slovak) va janubiy (serb, bolgar, xorvat) slavyan tillari.",
            "East, West, and South Slavic language families across Eastern Europe, the Balkans, and Russia.",
            "#7c3aed",
            600,
            2026,
            [
                [
                    [12.5, 50.2], [14.5, 54.2], [20.0, 54.5], [28.0, 59.5], [35.0, 68.5],
                    [62.0, 68.0], [105.0, 65.0], [135.0, 54.0], [131.0, 43.0], [95.0, 51.0],
                    [62.0, 54.5], [46.0, 47.0], [37.0, 45.0], [28.5, 42.0], [21.5, 41.0],
                    [14.0, 45.2],
                ]
            ],
        ),
        _zone(
            "cult-germanic",
            "language",
            "German tillari",
            "Germanic Languages",
            "German tillari oilasi",
            "Germanic Language Family",
            "Nemis, niderland, dan, shved, norveg, island va ingliz tillarini o'z ichiga olgan Yevropa hududi.",
            "Germanic languages across Germany, Austria, Switzerland, Benelux, Scandinavia, Iceland, and the British Isles.",
            "#6366f1",
            500,
            2026,
            [
                [
                    [-10.5, 50.0], [-9.5, 59.0], [5.0, 62.0], [18.0, 71.0], [29.0, 70.0],
                    [20.5, 58.0], [14.5, 53.8], [16.8, 47.5], [10.0, 46.2], [6.2, 47.5],
                    [2.5, 51.0],
                ]
            ],
        ),
        _zone(
            "cult-romance",
            "language",
            "Roman tillari",
            "Romance Languages",
            "Roman tillari oilasi (Fransuz, Ispan, Portugal, Italyan, Rumin)",
            "Romance Language Family",
            "Lotin tilidan kelib chiqqan fransuz, ispan, portugal, italyan, katalan va rumin tillari hududi.",
            "Latin-derived Romance languages across Iberia, France, Wallonia, Italy, and Romania.",
            "#f43f5e",
            701,
            2026,
            [
                [
                    [-10.0, 36.2], [-9.5, 43.8], [-5.2, 48.8], [2.8, 51.1], [7.8, 48.8],
                    [13.8, 46.2], [18.2, 40.5], [12.5, 36.8], [3.5, 42.6], [-2.0, 36.2],
                ],
                [
                    [20.2, 43.8], [20.2, 48.2], [29.6, 48.2], [29.6, 43.8],
                ],
            ],
        ),
        _zone(
            "cult-latin-america",
            "language",
            "Ispan va portugal tillari",
            "Iberian Americas",
            "Lotin Amerikasi ispan-portugal tillari areali",
            "Latin American Spanish & Portuguese",
            "Meksika, Markaziy Amerika, Karib havzasi va Janubiy Amerikada asosiy so'zlashuv va davlat tillari.",
            "Spanish and Portuguese linguistic sphere across Mexico, Central America, and South America.",
            "#14b8a6",
            1520,
            2026,
            [
                [
                    [-117.5, 32.5], [-103.0, 31.0], [-97.0, 26.0], [-83.0, 23.5], [-66.0, 19.0],
                    [-52.0, 5.0], [-34.5, -6.0], [-39.0, -21.0], [-53.0, -34.0], [-65.0, -55.0],
                    [-76.0, -54.0], [-74.0, -35.0], [-71.0, -18.0], [-82.0, -4.0], [-88.0, 11.0],
                    [-105.0, 20.0],
                ]
            ],
        ),
        _zone(
            "cult-anglosphere",
            "language",
            "Ingliz tili (Anglosfera)",
            "Anglosphere",
            "Ingliz tili va anglosaks madaniy areali",
            "Anglosphere",
            "Britaniya orollari, AQSH, Kanada, Avstraliya va Yangi Zelandiyani qamrab olgan ingliz tili hududi.",
            "English-speaking countries across the British Isles, North America, Australia, and New Zealand.",
            "#4f46e5",
            1620,
            2026,
            [
                [
                    [-10.8, 49.8], [-10.8, 59.5], [2.0, 59.5], [2.0, 49.8],
                ],
                [
                    [-166.0, 71.0], [-52.0, 62.0], [-52.0, 44.0], [-76.0, 30.0],
                    [-98.0, 26.0], [-125.0, 32.5], [-138.0, 58.0], [-168.0, 62.0],
                ],
                [
                    [112.5, -10.5], [154.5, -10.5], [154.5, -44.0], [112.5, -44.0],
                ],
                [
                    [166.0, -34.0], [179.2, -34.0], [179.2, -47.5], [166.0, -47.5],
                ],
            ],
        ),
    ]


def main() -> None:
    land_fc = json.loads(LAND_GEOJSON_PATH.read_text(encoding="utf-8"))
    land_geoms = [_clean_geom(shape(feat["geometry"])) for feat in land_fc["features"]]
    land_union = _clean_geom(unary_union(land_geoms))

    results: list[dict[str, Any]] = []
    for spec in _build_zones_spec():
        raw_polys = [Polygon(r) for r in spec["rings"]]
        raw_geom = _clean_geom(MultiPolygon(raw_polys))
        clipped = _clean_geom(raw_geom.intersection(land_union))

        parts = [p for p in _extract_polygons(clipped) if p.area >= MIN_PART_AREA_DEG2]
        if not parts:
            raise RuntimeError(f"Empty land-clipped geometry for cultural layer '{spec['id']}'")

        simplified_parts: list[Polygon] = []
        for part in parts:
            simp = _clean_geom(part.simplify(SIMPLIFY_TOLERANCE, preserve_topology=True))
            for sp in _extract_polygons(simp):
                if sp.area >= MIN_PART_AREA_DEG2:
                    simplified_parts.append(sp)

        if not simplified_parts:
            simplified_parts = parts

        largest = max(simplified_parts, key=lambda p: p.area)
        rep_pt = largest.representative_point()

        out_geom: Polygon | MultiPolygon = (
            simplified_parts[0]
            if len(simplified_parts) == 1
            else MultiPolygon(simplified_parts)
        )
        geom_dict = mapping(out_geom)
        geom_dict["coordinates"] = _round_coords(geom_dict["coordinates"])

        results.append(
            {
                "id": spec["id"],
                "category": spec["category"],
                "short_uz": spec["short_uz"],
                "short_en": spec["short_en"],
                "name_uz": spec["name_uz"],
                "name_en": spec["name_en"],
                "description_uz": spec["description_uz"],
                "description_en": spec["description_en"],
                "color_hex": spec["color_hex"],
                "start_year": spec["start_year"],
                "end_year": spec["end_year"],
                "label_point": [round(float(rep_pt.x), 3), round(float(rep_pt.y), 3)],
                "geometry": geom_dict,
            }
        )

    OUTPUT_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_JSON_PATH.write_text(
        json.dumps(results, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    size_kb = OUTPUT_JSON_PATH.stat().st_size / 1024.0
    rel_cnt = sum(1 for r in results if r["category"] == "religion")
    lang_cnt = sum(1 for r in results if r["category"] == "language")
    print(
        f"Wrote {len(results)} land-clipped cultural layers "
        f"({rel_cnt} religion, {lang_cnt} language) -> {OUTPUT_JSON_PATH} ({size_kb:.1f} KB)"
    )


if __name__ == "__main__":
    main()
