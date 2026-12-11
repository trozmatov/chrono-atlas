"""Builds static GeoJSON & Uzbek-language quiz catalog datasets for ChronoAtlas Quiz.

Outputs (committed in Git for zero-download Railway deployment):
- apps/web/public/quiz/uzbekistan.geojson (14 ADM1 regions)
- apps/web/public/quiz/world.geojson (190+ sovereign states with Uzbek names & capitals)
- apps/web/public/quiz/historical.geojson (4 iconic eras from Cliopatria)
- apps/web/public/quiz/catalog.json & apps/api/app/static_data/quiz_catalog.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT_DIR / "apps" / "api"))

from app.core.jdn import date_to_jdn  # noqa: E402
from shapely.geometry import MultiPolygon, Polygon, mapping, shape  # noqa: E402

RAW_DIR = Path(__file__).resolve().parent / "raw"
EPOCHS_DIR = Path(__file__).resolve().parent / "output" / "epochs"
WEB_QUIZ_DIR = ROOT_DIR / "apps" / "web" / "public" / "quiz"
API_STATIC_DIR = ROOT_DIR / "apps" / "api" / "app" / "static_data"

# 14 Uzbekistan regions keyed by geoBoundaries shapeISO
UZB_REGIONS_META: dict[str, dict[str, Any]] = {
    "UZ-AN": {
        "name_uz": "Andijon viloyati",
        "capital_uz": "Andijon shahri",
        "hint_uz": "O'zbekistonning eng sharqiy va aholisi eng zich viloyati",
        "subregion": "fergana",
        "is_small": False,
    },
    "UZ-NG": {
        "name_uz": "Namangan viloyati",
        "capital_uz": "Namangan shahri",
        "hint_uz": "Farg'ona vodiysining shimoliy qismi, gullar shahri",
        "subregion": "fergana",
        "is_small": False,
    },
    "UZ-FA": {
        "name_uz": "Farg'ona viloyati",
        "capital_uz": "Farg'ona shahri",
        "hint_uz": "Farg'ona vodiysining janubida, Qo'qon va Marg'ilon shaharlari joylashgan",
        "subregion": "fergana",
        "is_small": False,
    },
    "UZ-TO": {
        "name_uz": "Toshkent viloyati",
        "capital_uz": "Nurafshon shahri",
        "hint_uz": "Chirchiq va Ohangaron vodiylari, Chimyon tog'lari",
        "subregion": "central",
        "is_small": False,
    },
    "UZ-TK": {
        "name_uz": "Toshkent shahri",
        "capital_uz": "O'zbekiston poytaxti",
        "hint_uz": "Mamlakat poytaxti va Markaziy Osiyoning eng yirik shahri",
        "subregion": "central",
        "is_small": True,
    },
    "UZ-SI": {
        "name_uz": "Sirdaryo viloyati",
        "capital_uz": "Guliston shahri",
        "hint_uz": "Mirzacho'l va Sirdaryo sohillarida joylashgan viloyat",
        "subregion": "central",
        "is_small": False,
    },
    "UZ-JI": {
        "name_uz": "Jizzax viloyati",
        "capital_uz": "Jizzax shahri",
        "hint_uz": "Zomin tog'lari va Aydarko'l joylashgan markaziy viloyat",
        "subregion": "central",
        "is_small": False,
    },
    "UZ-SA": {
        "name_uz": "Samarqand viloyati",
        "capital_uz": "Samarqand shahri",
        "hint_uz": "Registon maydoni va Buyuk Ipak yo'lining qadimiy markazi",
        "subregion": "central",
        "is_small": False,
    },
    "UZ-BU": {
        "name_uz": "Buxoro viloyati",
        "capital_uz": "Buxoro shahri",
        "hint_uz": "Minorai Kalon va qadimiy madrasalar shahri",
        "subregion": "central",
        "is_small": False,
    },
    "UZ-NW": {
        "name_uz": "Navoiy viloyati",
        "capital_uz": "Navoiy shahri",
        "hint_uz": "Qizilqum cho'lini egallagan eng yirik viloyatlardan biri",
        "subregion": "west",
        "is_small": False,
    },
    "UZ-QA": {
        "name_uz": "Qashqadaryo viloyati",
        "capital_uz": "Qarshi shahri",
        "hint_uz": "Shahrisabz (Kesh) va boy gaz konlari joylashgan janubiy viloyat",
        "subregion": "south",
        "is_small": False,
    },
    "UZ-SU": {
        "name_uz": "Surxondaryo viloyati",
        "capital_uz": "Termiz shahri",
        "hint_uz": "O'zbekistonning eng janubiy viloyati, Amudaryo bo'yi",
        "subregion": "south",
        "is_small": False,
    },
    "UZ-XO": {
        "name_uz": "Xorazm viloyati",
        "capital_uz": "Urganch shahri",
        "hint_uz": "Ichan Qal'a (Xiva) va qadimiy Xorazm vohasi",
        "subregion": "west",
        "is_small": False,
    },
    "UZ-QR": {
        "name_uz": "Qoraqalpog'iston Respublikasi",
        "capital_uz": "Nukus shahri",
        "hint_uz": "Orol dengizi bo'yi va Ustyurt platosini egallagan eng katta hudud",
        "subregion": "west",
        "is_small": False,
    },
}

# Sovereign countries keyed by Natural Earth ADM0_A3: (name_uz, capital_uz, region, subregion)
WORLD_COUNTRIES_META: dict[str, tuple[str, str, str, str]] = {
    # ASIA — Central Asia
    "UZB": ("O'zbekiston", "Toshkent", "asia", "central_asia"),
    "KAZ": ("Qozog'iston", "Ostona", "asia", "central_asia"),
    "KGZ": ("Qirg'iziston", "Bishkek", "asia", "central_asia"),
    "TJK": ("Tojikiston", "Dushanbe", "asia", "central_asia"),
    "TKM": ("Turkmaniston", "Ashxobod", "asia", "central_asia"),
    # ASIA — East Asia
    "CHN": ("Xitoy", "Pekin", "asia", "east_asia"),
    "JPN": ("Yaponiya", "Tokio", "asia", "east_asia"),
    "KOR": ("Janubiy Koreya", "Seul", "asia", "east_asia"),
    "PRK": ("Shimoliy Koreya", "Pxenyan", "asia", "east_asia"),
    "MNG": ("Mongoliya", "Ulan-Bator", "asia", "east_asia"),
    "TWN": ("Tayvan", "Taypey", "asia", "east_asia"),
    # ASIA — South Asia
    "IND": ("Hindiston", "Nyu-Dehli", "asia", "south_asia"),
    "PAK": ("Pokiston", "Islomobod", "asia", "south_asia"),
    "BGD": ("Bangladesh", "Dakka", "asia", "south_asia"),
    "AFG": ("Afg'oniston", "Kobul", "asia", "south_asia"),
    "NPL": ("Nepal", "Katmandu", "asia", "south_asia"),
    "BTN": ("Butan", "Thimphu", "asia", "south_asia"),
    "LKA": ("Shri-Lanka", "Shri-Jayavardenepura-Kotte", "asia", "south_asia"),
    "MDV": ("Maldiv orollari", "Male", "asia", "south_asia"),
    # ASIA — Southeast Asia
    "IDN": ("Indoneziya", "Jakarta", "asia", "southeast_asia"),
    "THA": ("Tailand", "Bangkok", "asia", "southeast_asia"),
    "VNM": ("Vyetnam", "Xanoy", "asia", "southeast_asia"),
    "PHL": ("Filippin", "Manila", "asia", "southeast_asia"),
    "MYS": ("Malayziya", "Kuala-Lumpur", "asia", "southeast_asia"),
    "MMR": ("Myanma", "Neypido", "asia", "southeast_asia"),
    "KHM": ("Kambodja", "Pnompen", "asia", "southeast_asia"),
    "LAO": ("Laos", "Vyentyan", "asia", "southeast_asia"),
    "SGP": ("Singapur", "Singapur", "asia", "southeast_asia"),
    "BRN": ("Bruney", "Bandar-Seri-Begavan", "asia", "southeast_asia"),
    "TLS": ("Sharqiy Timor", "Dili", "asia", "southeast_asia"),
    # ASIA — Middle East & Caucasus
    "TUR": ("Turkiya", "Anqara", "asia", "middle_east"),
    "IRN": ("Eron", "Tehron", "asia", "middle_east"),
    "IRQ": ("Iroq", "Bag'dod", "asia", "middle_east"),
    "SYR": ("Suriya", "Damashq", "asia", "middle_east"),
    "SAU": ("Saudiya Arabistoni", "Ar-Riyod", "asia", "middle_east"),
    "ARE": ("Birlashgan Arab Amirliklari", "Abu-Dabi", "asia", "middle_east"),
    "QAT": ("Qatar", "Doha", "asia", "middle_east"),
    "BHR": ("Bahrayn", "Manama", "asia", "middle_east"),
    "KWT": ("Quvayt", "Al-Quvayt", "asia", "middle_east"),
    "OMN": ("Ummon", "Masqat", "asia", "middle_east"),
    "YEM": ("Yaman", "Sano", "asia", "middle_east"),
    "JOR": ("Iordaniya", "Amman", "asia", "middle_east"),
    "LBN": ("Livan", "Bayrut", "asia", "middle_east"),
    "ISR": ("Isroil", "Quddus / Tel-Aviv", "asia", "middle_east"),
    "PSX": ("Falastin", "Ramallah / Sharqiy Quddus", "asia", "middle_east"),
    "CYP": ("Kipr", "Nikosiya", "asia", "middle_east"),
    "GEO": ("Gruziya", "Tbilisi", "asia", "middle_east"),
    "ARM": ("Armaniston", "Yerevan", "asia", "middle_east"),
    "AZE": ("Ozarbayjon", "Boku", "asia", "middle_east"),
    # EUROPE — Central Europe
    "DEU": ("Germaniya", "Berlin", "europe", "central_europe"),
    "POL": ("Polsha", "Varshava", "europe", "central_europe"),
    "CZE": ("Chexiya", "Praga", "europe", "central_europe"),
    "SVK": ("Slovakiya", "Bratislava", "europe", "central_europe"),
    "HUN": ("Vengriya", "Budapesht", "europe", "central_europe"),
    "AUT": ("Avstriya", "Vena", "europe", "central_europe"),
    "CHE": ("Shveytsariya", "Bern", "europe", "central_europe"),
    "LIE": ("Lixtenshteyn", "Vaduts", "europe", "central_europe"),
    # EUROPE — Western Europe
    "FRA": ("Fransiya", "Parij", "europe", "western_europe"),
    "GBR": ("Buyuk Britaniya", "London", "europe", "western_europe"),
    "IRL": ("Irlandiya", "Dublin", "europe", "western_europe"),
    "NLD": ("Niderlandiya", "Amsterdam", "europe", "western_europe"),
    "BEL": ("Belgiya", "Bryussel", "europe", "western_europe"),
    "LUX": ("Lyuksemburg", "Lyuksemburg", "europe", "western_europe"),
    "MCO": ("Monako", "Monako", "europe", "western_europe"),
    # EUROPE — Eastern Europe
    "RUS": ("Rossiya", "Moskva", "europe", "eastern_europe"),
    "UKR": ("Ukraina", "Kiyev", "europe", "eastern_europe"),
    "BLR": ("Belarus", "Minsk", "europe", "eastern_europe"),
    "MDA": ("Moldova", "Kishinyov", "europe", "eastern_europe"),
    # EUROPE — Balkans
    "ROU": ("Ruminiya", "Buxarest", "europe", "balkans"),
    "BGR": ("Bolgariya", "Sofiya", "europe", "balkans"),
    "SRB": ("Serbiya", "Belgrad", "europe", "balkans"),
    "HRV": ("Xorvatiya", "Zagreb", "europe", "balkans"),
    "BIH": ("Bosniya va Gersegovina", "Sarayevo", "europe", "balkans"),
    "SVN": ("Sloveniya", "Lyublyana", "europe", "balkans"),
    "ALB": ("Albaniya", "Tirana", "europe", "balkans"),
    "MKD": ("Shimoliy Makedoniya", "Skopye", "europe", "balkans"),
    "MNE": ("Chernogoriya", "Podgoritsa", "europe", "balkans"),
    "KOS": ("Kosovo", "Prishtina", "europe", "balkans"),
    # EUROPE — Northern Europe
    "NOR": ("Norvegiya", "Oslo", "europe", "northern_europe"),
    "SWE": ("Shvetsiya", "Stokgolm", "europe", "northern_europe"),
    "FIN": ("Finlyandiya", "Xelsinki", "europe", "northern_europe"),
    "DNK": ("Daniya", "Kopengagen", "europe", "northern_europe"),
    "ISL": ("Islandiya", "Reykyavik", "europe", "northern_europe"),
    "EST": ("Estoniya", "Tallin", "europe", "northern_europe"),
    "LVA": ("Latviya", "Riga", "europe", "northern_europe"),
    "LTU": ("Litva", "Vilnyus", "europe", "northern_europe"),
    # EUROPE — Southern Europe
    "ESP": ("Ispaniya", "Madrid", "europe", "southern_europe"),
    "PRT": ("Portugaliya", "Lissabon", "europe", "southern_europe"),
    "ITA": ("Italiya", "Rim", "europe", "southern_europe"),
    "GRC": ("Gretsiya", "Afina", "europe", "southern_europe"),
    "MLT": ("Malta", "Valletta", "europe", "southern_europe"),
    "AND": ("Andorra", "Andorra-la-Velya", "europe", "southern_europe"),
    "SMR": ("San-Marino", "San-Marino", "europe", "southern_europe"),
    "VAT": ("Vatikan", "Vatikan", "europe", "southern_europe"),
    # AFRICA — Northern Africa
    "EGY": ("Misr", "Qohira", "africa", "north_africa"),
    "LBY": ("Liviya", "Tripoli", "africa", "north_africa"),
    "TUN": ("Tunis", "Tunis", "africa", "north_africa"),
    "DZA": ("Jazoir", "Jazoir", "africa", "north_africa"),
    "MAR": ("Marokash", "Rabot", "africa", "north_africa"),
    "SDN": ("Sudan", "Xartum", "africa", "north_africa"),
    # AFRICA — West Africa
    "NGA": ("Nigeriya", "Abuja", "africa", "west_africa"),
    "GHA": ("Gana", "Akkra", "africa", "west_africa"),
    "SEN": ("Senegal", "Dakar", "africa", "west_africa"),
    "MLI": ("Mali", "Bamako", "africa", "west_africa"),
    "NER": ("Niger", "Niamey", "africa", "west_africa"),
    "BFA": ("Burkina-Faso", "Uagadugu", "africa", "west_africa"),
    "CIV": ("Kot-d'Ivuar", "Yamusukro", "africa", "west_africa"),
    "GIN": ("Gvineya", "Konakri", "africa", "west_africa"),
    "MRT": ("Mavritaniya", "Nuakshot", "africa", "west_africa"),
    "BEN": ("Benin", "Porto-Novo", "africa", "west_africa"),
    "TGO": ("Togo", "Lome", "africa", "west_africa"),
    "SLE": ("Syerra-Leone", "Fritaun", "africa", "west_africa"),
    "LBR": ("Liberiya", "Monroviya", "africa", "west_africa"),
    "GMB": ("Gambiya", "Banjul", "africa", "west_africa"),
    "GNB": ("Gvineya-Bisau", "Bisau", "africa", "west_africa"),
    "CPV": ("Kabo-Verde", "Praya", "africa", "west_africa"),
    # AFRICA — Central Africa
    "COD": ("Kongo Demokratik Respublikasi", "Kinshasa", "africa", "central_africa"),
    "COG": ("Kongo Respublikasi", "Brazzavil", "africa", "central_africa"),
    "CMR": ("Kamerun", "Yaunde", "africa", "central_africa"),
    "TCD": ("Chad", "Njamena", "africa", "central_africa"),
    "CAF": ("Markaziy Afrika Respublikasi", "Bangi", "africa", "central_africa"),
    "GAB": ("Gabon", "Librevil", "africa", "central_africa"),
    "GNQ": ("Ekvatorial Gvineya", "Malabo", "africa", "central_africa"),
    "AGO": ("Angola", "Luanda", "africa", "central_africa"),
    "STP": ("San-Tome va Prinsipi", "San-Tome", "africa", "central_africa"),
    # AFRICA — East Africa
    "ETH": ("Efiopiya", "Addis-Abeba", "africa", "east_africa"),
    "KEN": ("Keniya", "Nayrobi", "africa", "east_africa"),
    "TZA": ("Tanzaniya", "Dodoma", "africa", "east_africa"),
    "UGA": ("Uganda", "Kampala", "africa", "east_africa"),
    "SOM": ("Somali", "Mogadisho", "africa", "east_africa"),
    "ERI": ("Eritreya", "Asmera", "africa", "east_africa"),
    "DJI": ("Jibuti", "Jibuti", "africa", "east_africa"),
    "SDS": ("Janubiy Sudan", "Juba", "africa", "east_africa"),
    "RWA": ("Ruanda", "Kigali", "africa", "east_africa"),
    "BDI": ("Burundi", "Gitega", "africa", "east_africa"),
    "MDG": ("Madagaskar", "Antananarivu", "africa", "east_africa"),
    "MWI": ("Malavi", "Lilongve", "africa", "east_africa"),
    "MOZ": ("Mozambik", "Maputu", "africa", "east_africa"),
    "ZMB": ("Zambiya", "Lusaka", "africa", "east_africa"),
    "ZWE": ("Zimbabve", "Xarare", "africa", "east_africa"),
    "COM": ("Komor orollari", "Moroni", "africa", "east_africa"),
    # AFRICA — Southern Africa
    "ZAF": ("Janubiy Afrika Respublikasi", "Pretoriya", "africa", "southern_africa"),
    "NAM": ("Namibiya", "Vindxuk", "africa", "southern_africa"),
    "BWA": ("Botsvana", "Gaborone", "africa", "southern_africa"),
    "LSO": ("Lesoto", "Maseru", "africa", "southern_africa"),
    "SWZ": ("Esvatini", "Mbabane", "africa", "southern_africa"),
    # NORTH AMERICA — Northern America
    "USA": ("Amerika Qo'shma Shtatlari", "Vashington", "north_america", "northern_america"),
    "CAN": ("Kanada", "Ottava", "north_america", "northern_america"),
    "MEX": ("Meksika", "Mexiko", "north_america", "northern_america"),
    # NORTH AMERICA — Central America
    "GTM": ("Gvatemala", "Gvatemala", "north_america", "central_america"),
    "BLZ": ("Beliz", "Belmopan", "north_america", "central_america"),
    "HND": ("Gonduras", "Tegusigalpa", "north_america", "central_america"),
    "SLV": ("Salvador", "San-Salvador", "north_america", "central_america"),
    "NIC": ("Nikaragua", "Managua", "north_america", "central_america"),
    "CRI": ("Kosta-Rika", "San-Xose", "north_america", "central_america"),
    "PAN": ("Panama", "Panama", "north_america", "central_america"),
    # NORTH AMERICA — Caribbean
    "CUB": ("Kuba", "Gavana", "north_america", "caribbean"),
    "JAM": ("Yamayka", "Kingston", "north_america", "caribbean"),
    "HTI": ("Gaiti", "Port-o-Prens", "north_america", "caribbean"),
    "DOM": ("Dominikan Respublikasi", "Santo-Domingo", "north_america", "caribbean"),
    "BHS": ("Bagama orollari", "Nassau", "north_america", "caribbean"),
    "TTO": ("Trinidad va Tobago", "Port-of-Speyn", "north_america", "caribbean"),
    "BRB": ("Barbados", "Brijtaun", "north_america", "caribbean"),
    "LCA": ("Sent-Lyusiya", "Kastri", "north_america", "caribbean"),
    "GRD": ("Grenada", "Sent-Jorjes", "north_america", "caribbean"),
    "VCT": ("Sent-Vinsent va Grenadinlar", "Kingstaun", "north_america", "caribbean"),
    "ATG": ("Antigua va Barbuda", "Sent-Jons", "north_america", "caribbean"),
    "DMA": ("Dominika", "Rozo", "north_america", "caribbean"),
    "KNA": ("Sent-Kits va Nevis", "Baster", "north_america", "caribbean"),
    # SOUTH AMERICA — Northern / Central / Southern
    "COL": ("Kolumbiya", "Bogota", "south_america", "northern_sa"),
    "VEN": ("Venesuela", "Karakas", "south_america", "northern_sa"),
    "ECU": ("Ekvador", "Kito", "south_america", "northern_sa"),
    "GUY": ("Gayana", "Jorjtaun", "south_america", "northern_sa"),
    "SUR": ("Surinam", "Paramaribo", "south_america", "northern_sa"),
    "BRA": ("Braziliya", "Braziliya", "south_america", "central_sa"),
    "PER": ("Peru", "Lima", "south_america", "central_sa"),
    "BOL": ("Boliviya", "Sukre / La-Pas", "south_america", "central_sa"),
    "ARG": ("Argentina", "Buenos-Ayres", "south_america", "southern_sa"),
    "CHL": ("Chili", "Santyago", "south_america", "southern_sa"),
    "PRY": ("Paragvay", "Asunson", "south_america", "southern_sa"),
    "URY": ("Urugvay", "Montevideo", "south_america", "southern_sa"),
    # OCEANIA
    "AUS": ("Avstraliya", "Kanberra", "oceania", "all"),
    "NZL": ("Yangi Zelandiya", "Vellington", "oceania", "all"),
    "PNG": ("Papua-Yangi Gvineya", "Port-Morsbi", "oceania", "all"),
    "FJI": ("Fiji", "Suva", "oceania", "all"),
    "SLB": ("Solomon orollari", "Xoniara", "oceania", "all"),
    "VUT": ("Vanuatu", "Port-Vila", "oceania", "all"),
    "WSM": ("Samoa", "Apia", "oceania", "all"),
    "TON": ("Tonga", "Nukualofa", "oceania", "all"),
    "FSM": ("Mikroneziya", "Palikir", "oceania", "all"),
    "PLW": ("Palau", "Ngerulmud", "oceania", "all"),
    "MHL": ("Marshall orollari", "Majuro", "oceania", "all"),
    "KIR": ("Kiribati", "Janubiy Tarava", "oceania", "all"),
    "NRU": ("Nauru", "Yaren", "oceania", "all"),
    "TUV": ("Tuvalu", "Funafuti", "oceania", "all"),
}

# Curated non-overlapping historical empires per era (9th Region: Tarixiy Imperiyalar)
HISTORICAL_ERAS: list[dict[str, Any]] = [
    {
        "era_id": "era_117",
        "epoch_file": "epoch_3.json",
        "year": 117,
        "label_uz": "Antik davr (117-yil)",
        "slugs": {
            "roman-empire": ("Rim imperiyasi", "Rim"),
            "han-dynasty": ("Xan imperiyasi", "Loyan"),
            "parthian-empire": ("Parfiya podsholigi", "Ktesifon"),
            "kushan-empire": ("Kushon podsholigi", "Baqtra / Peshovar"),
            "satavahana-dynasty": ("Satavahana sulolasi", "Pratishthana"),
            "kingdom-of-kush": ("Kush podsholigi", "Meroe"),
            "kingdom-of-axum": ("Aksum podsholigi", "Aksum"),
            "xianbei": ("Syanbi konfederatsiyasi", "Dasht"),
            "goguryeo": ("Koguryo podsholigi", "Gungnae"),
            "funan": ("Funan podsholigi", "Vyadhapura"),
            "mayan-city-states": ("Mayya shahar-davlatlari", "Markaziy Amerika"),
            "zapotec-civilization": ("Sapotek sivilizatsiyasi", "Monte-Alban"),
            "himyarite-kingdom": ("Himyar podsholigi", "Zafar"),
            "indo-scythians": ("Hind-Sak podsholigi", "Taksila"),
        },
    },
    {
        "era_id": "era_950",
        "epoch_file": "epoch_4.json",
        "year": 950,
        "label_uz": "Ilk O'rta asrlar (950-yil)",
        "slugs": {
            "samanid-empire": ("Somoniylar davlati", "Buxoro / Samarqand"),
            "abbasid-caliphate": ("Abbosiylar xalifaligi", "Bag'dod"),
            "byzantine-empire": ("Vizantiya imperiyasi", "Konstantinopol"),
            "kievan-rus": ("Kiyev Rusi", "Kiyev"),
            "khazaria": ("Xazar xoqonligi", "Itil"),
            "kimek-kipchak-confederation": ("Kimek-Qipchoq ittifoqi", "Irtish bo'yi"),
            "oghuz-turks": ("O'g'uz yabg'u davlati", "Yangikent"),
            "kara-khanids": ("Qoraxoniylar davlati", "Balasag'un / Qashqar"),
            "liao-dynasty": ("Lyao imperiyasi", "Shangjing"),
            "kingdom-of-germany": ("Germaniya qirolligi", "Aaxen"),
            "khmer-empire": ("Kxmer imperiyasi", "Angkor"),
            "srivijaya": ("Srivijaya dengiz davlati", "Palembang"),
            "rashtrakuta-dynasty": ("Rashtrakuta sulolasi", "Manyakheta"),
            "tibetans": ("Tibet qirolligi", "Lxasa"),
        },
    },
    {
        "era_id": "era_1402",
        "epoch_file": "epoch_6.json",
        "year": 1402,
        "label_uz": "Temuriylar davri (1402-yil)",
        "slugs": {
            "timurid-empire": ("Temuriylar saltanati", "Samarqand"),
            "ottoman-empire": ("Usmonlilar imperiyasi", "Edirne / Bursa"),
            "golden-horde": ("Oltin O'rda (Jo'ji ulusi)", "Saroy Berka"),
            "chagatai-khanate": ("Chig'atoy ulusi", "Olmaliq"),
            "ming-dynasty": ("Min imperiyasi", "Nankin / Pekin"),
            "mamluk-sultanate": ("Mamluklar sultonligi", "Qohira"),
            "grand-duchy-of-lithuania": ("Buyuk Litva knyazligi", "Vilnyus"),
            "novgorod-republic": ("Novgorod respublikasi", "Buyuk Novgorod"),
            "kalmar-union": ("Kalmar uniyasi", "Kopengagen"),
            "crown-of-castile": ("Kastiliya qirolligi", "Toledo"),
            "mali-empire": ("Mali imperiyasi", "Niani"),
            "ethiopian-empire": ("Efiopiya imperiyasi", "Amhara"),
            "vijayanagara-empire": ("Vijayanagara imperiyasi", "Xampi"),
            "majapahit": ("Majapaxit imperiyasi", "Trovulan"),
        },
    },
    {
        "era_id": "era_1600",
        "epoch_file": "epoch_7.json",
        "year": 1600,
        "label_uz": "Yangi davr (1600-yil)",
        "slugs": {
            "ottoman-empire": ("Usmonlilar imperiyasi", "Istanbul"),
            "mughal-empire": ("Boburiylar saltanati", "Agra / Dehli"),
            "safavid-dynasty": ("Safaviylar davlati", "Isfahon"),
            "khanate-of-bukhara": ("Buxoro xonligi", "Buxoro"),
            "khanate-of-khiva": ("Xiva xonligi", "Xiva"),
            "kazakh-khanate": ("Qozoq xonligi", "Turkiston"),
            "tsardom-of-russia": ("Rossiya podsholigi", "Moskva"),
            "polish-lithuanian-commonwealth": ("Rech Pospolita", "Krakov / Varshava"),
            "kingdom-of-france": ("Fransiya qirolligi", "Parij"),
            "spanish-empire": ("Ispaniya imperiyasi", "Madrid"),
            "ming-dynasty": ("Min imperiyasi", "Pekin"),
            "northern-yuan": ("Shimoliy Yuan", "Mongoliya"),
            "saadi-sultanate": ("Saadiylar sultonligi", "Marokash"),
            "ayutthaya-kingdom": ("Ayutthaya qirolligi", "Ayutthaya"),
        },
    },
]


def round_coords(coords: Any, digits: int = 3) -> Any:
    if not coords:
        return coords
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], digits), round(coords[1], digits)]
    return [round_coords(c, digits) for c in coords]


def clean_geometry(raw_geom: dict[str, Any], tolerance: float = 0.03) -> tuple[dict[str, Any], list[float], list[float]] | None:
    geom = shape(raw_geom).buffer(0)
    if tolerance > 0:
        geom = geom.simplify(tolerance, preserve_topology=True)
    if geom.is_empty:
        return None
    if isinstance(geom, Polygon):
        geom = MultiPolygon([geom])
    elif not isinstance(geom, MultiPolygon):
        polys = [g for g in getattr(geom, "geoms", []) if isinstance(g, (Polygon, MultiPolygon)) and not g.is_empty]
        if not polys:
            return None
        flat = []
        for p in polys:
            flat.extend([p] if isinstance(p, Polygon) else list(p.geoms))
        geom = MultiPolygon(flat)

    largest = max(geom.geoms, key=lambda p: p.area)
    rep = largest.representative_point()
    minx, miny, maxx, maxy = geom.bounds
    m = mapping(geom)
    m["coordinates"] = round_coords(m["coordinates"], 3)
    bbox = [round(minx, 2), round(miny, 2), round(maxx, 2), round(maxy, 2)]
    return m, [round(rep.x, 3), round(rep.y, 3)], bbox


def compute_region_bbox(items: list[dict[str, Any]], padding: float = 2.0) -> list[float]:
    if not items:
        return [-180.0, -55.0, 180.0, 75.0]
    minx = min(it["bbox"][0] for it in items) - padding
    miny = min(it["bbox"][1] for it in items) - padding
    maxx = max(it["bbox"][2] for it in items) + padding
    maxy = max(it["bbox"][3] for it in items) + padding
    return [
        round(max(-179.0, minx), 2),
        round(max(-58.0, miny), 2),
        round(min(179.0, maxx), 2),
        round(min(82.0, maxy), 2),
    ]


def build_uzbekistan() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    raw = json.loads((RAW_DIR / "uzb_adm1_simplified.geojson").read_text(encoding="utf-8"))
    features = []
    items = []
    for feat in raw["features"]:
        props = feat.get("properties") or {}
        iso = str(props.get("shapeISO") or "").strip()
        meta = UZB_REGIONS_META.get(iso)
        if not meta:
            continue
        cleaned = clean_geometry(feat["geometry"], tolerance=0.01)
        if not cleaned:
            continue
        geom, pt, bbox = cleaned
        # Custom accurate marker center for Tashkent city if tiny
        item_props = {
            "id": iso,
            "name_uz": meta["name_uz"],
            "capital_uz": meta["capital_uz"],
            "hint_uz": meta["hint_uz"],
            "region": "uzbekistan",
            "subregion": meta["subregion"],
            "lng": pt[0],
            "lat": pt[1],
            "is_small": meta["is_small"],
            "bbox": bbox,
        }
        features.append({"type": "Feature", "id": iso, "properties": item_props, "geometry": geom})
        items.append(item_props)

    items.sort(key=lambda x: x["name_uz"])
    return {"type": "FeatureCollection", "features": features}, items


def build_world() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    raw = json.loads((RAW_DIR / "ne_50m_admin_0_countries.geojson").read_text(encoding="utf-8"))
    features = []
    items = []
    seen_ids: set[str] = set()

    for feat in raw["features"]:
        props = feat.get("properties") or {}
        adm0 = str(props.get("ADM0_A3") or "").strip()
        if adm0 not in WORLD_COUNTRIES_META or adm0 in seen_ids:
            continue
        seen_ids.add(adm0)
        name_uz, capital_uz, region, subregion = WORLD_COUNTRIES_META[adm0]
        cleaned = clean_geometry(feat["geometry"], tolerance=0.03)
        if not cleaned:
            continue
        geom, pt, bbox = cleaned

        # Compute rough area in sq deg / approx km² to flag micro-states for hit-circles
        geom_shape = shape(geom)
        approx_km2 = round(geom_shape.area * 12300.0 * max(0.25, abs(1.0 - abs(pt[1]) / 95.0)), 1)
        is_small = approx_km2 < 35000.0 or adm0 in {
            "SGP", "BHR", "QAT", "MLT", "CYP", "LUX", "LBN", "KWT", "ISR", "PSX",
            "JAM", "BHS", "TTO", "BRB", "LCA", "GRD", "VCT", "ATG", "DMA", "KNA",
            "AND", "MCO", "SMR", "VAT", "LIE", "MDV", "BRN", "TLS", "FJI", "WSM",
            "TON", "FSM", "PLW", "MHL", "KIR", "NRU", "TUV", "COM", "STP", "CPV",
            "GMB", "DJI", "SWZ", "LSO", "BLZ", "SLV", "KOS", "MNE", "ARM",
        }

        # Fix antimeridian spanning countries (Russia, USA, Fiji) bbox so fitBounds centers cleanly
        if adm0 == "RUS":
            bbox = [27.0, 41.2, 179.0, 77.5]
            pt = [95.0, 62.0]
        elif adm0 == "USA":
            bbox = [-168.0, 19.0, -67.0, 71.0]
            pt = [-98.5, 39.8]
        elif adm0 == "FJI":
            bbox = [177.0, -21.0, 180.0, -16.0]
            pt = [178.0, -17.8]
        elif adm0 == "KIR":
            bbox = [172.0, -4.0, 177.0, 4.0]
            pt = [173.0, 1.4]

        item_props = {
            "id": adm0,
            "name_uz": name_uz,
            "capital_uz": capital_uz,
            "hint_uz": f"Poytaxti: {capital_uz}",
            "region": region,
            "subregion": subregion,
            "lng": pt[0],
            "lat": pt[1],
            "is_small": is_small,
            "area_sq_km": approx_km2,
            "bbox": bbox,
        }
        features.append({"type": "Feature", "id": adm0, "properties": item_props, "geometry": geom})
        items.append(item_props)

    items.sort(key=lambda x: x["name_uz"])
    return {"type": "FeatureCollection", "features": features}, items


def build_historical() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    features = []
    items = []

    for era in HISTORICAL_ERAS:
        era_id = era["era_id"]
        jdn = date_to_jdn(era["year"], 6, 1)
        epoch_data = json.loads((EPOCHS_DIR / era["epoch_file"]).read_text(encoding="utf-8"))
        slugs_map: dict[str, tuple[str, str]] = era["slugs"]

        best_by_slug: dict[str, dict[str, Any]] = {}
        for f in epoch_data["territories"]["features"]:
            p = f["properties"]
            slug = p["polity_slug"]
            if slug in slugs_map and p["start_jdn"] <= jdn <= p["end_jdn"]:
                if slug not in best_by_slug or p["area_sq_km"] > best_by_slug[slug]["properties"]["area_sq_km"]:
                    best_by_slug[slug] = f

        for slug, f in best_by_slug.items():
            name_uz, cap_uz = slugs_map[slug]
            cleaned = clean_geometry(f["geometry"], tolerance=0.03)
            if not cleaned:
                continue
            geom, pt, bbox = cleaned
            fid = f"{era_id}__{slug}"
            item_props = {
                "id": fid,
                "name_uz": name_uz,
                "capital_uz": cap_uz,
                "hint_uz": f"{era['label_uz']} • Markazi: {cap_uz}",
                "region": "historical",
                "subregion": era_id,
                "lng": pt[0],
                "lat": pt[1],
                "is_small": False,
                "area_sq_km": f["properties"]["area_sq_km"],
                "bbox": bbox,
            }
            features.append({"type": "Feature", "id": fid, "properties": item_props, "geometry": geom})
            items.append(item_props)

    return {"type": "FeatureCollection", "features": features}, items


def main() -> None:
    WEB_QUIZ_DIR.mkdir(parents=True, exist_ok=True)
    API_STATIC_DIR.mkdir(parents=True, exist_ok=True)

    uzb_fc, uzb_items = build_uzbekistan()
    world_fc, world_items = build_world()
    hist_fc, hist_items = build_historical()

    (WEB_QUIZ_DIR / "uzbekistan.geojson").write_text(
        json.dumps(uzb_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (WEB_QUIZ_DIR / "world.geojson").write_text(
        json.dumps(world_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (WEB_QUIZ_DIR / "historical.geojson").write_text(
        json.dumps(hist_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    by_reg = lambda reg: [x for x in world_items if x["region"] == reg]

    def sub_defs(items_pool: list[dict[str, Any]], pairs: list[tuple[str, str]]) -> list[dict[str, Any]]:
        out = [{"id": "all", "name_uz": "Barcha hududlar", "count": len(items_pool), "bbox": compute_region_bbox(items_pool, 1.5)}]
        for sid, sname in pairs:
            sub_items = [x for x in items_pool if x["subregion"] == sid]
            if sub_items:
                out.append({
                    "id": sid,
                    "name_uz": sname,
                    "count": len(sub_items),
                    "bbox": compute_region_bbox(sub_items, 2.5),
                })
        return out

    regions = [
        {
            "id": "uzbekistan",
            "name_uz": "O'zbekiston",
            "description_uz": "12 ta viloyat, Qoraqalpog'iston Respublikasi va Toshkent shahri (markazlari bilan)",
            "icon": "uz",
            "geojson_url": "/quiz/uzbekistan.geojson",
            "question_presets": [5, 10],
            "count": len(uzb_items),
            "bbox": compute_region_bbox(uzb_items, 1.0),
            "subregions": sub_defs(
                uzb_items,
                [
                    ("fergana", "Farg'ona vodiysi"),
                    ("central", "Markaziy hudud"),
                    ("south", "Janubiy hudud"),
                    ("west", "G'arbiy hudud"),
                ],
            ),
        },
        {
            "id": "world",
            "name_uz": "Butun Dunyo",
            "description_uz": "Barcha qit'alardagi suveren davlatlar bo'yicha global geografiya bellashuvi",
            "icon": "globe",
            "geojson_url": "/quiz/world.geojson",
            "question_presets": [10, 15, 20],
            "count": len(world_items),
            "bbox": [-140.0, -55.0, 165.0, 72.0],
            "subregions": [{"id": "all", "name_uz": "Barcha qit'alar", "count": len(world_items), "bbox": [-140.0, -55.0, 165.0, 72.0]}],
        },
        {
            "id": "asia",
            "name_uz": "Osiyo",
            "description_uz": "Markaziy, Sharqiy, Janubiy, Janubi-Sharqiy Osiyo va Yaqin Sharq davlatlari",
            "icon": "asia",
            "geojson_url": "/quiz/world.geojson",
            "question_presets": [10, 15, 20],
            "count": len(by_reg("asia")),
            "bbox": [25.0, -11.0, 146.0, 55.0],
            "subregions": sub_defs(
                by_reg("asia"),
                [
                    ("central_asia", "Markaziy Osiyo"),
                    ("east_asia", "Sharqiy Osiyo"),
                    ("south_asia", "Janubiy Osiyo"),
                    ("southeast_asia", "Janubi-Sharqiy Osiyo"),
                    ("middle_east", "Yaqin Sharq"),
                ],
            ),
        },
        {
            "id": "europe",
            "name_uz": "Yevropa",
            "description_uz": "G'arbiy, Markaziy, Sharqiy, Shimoliy, Janubiy Yevropa va Bolqon davlatlari",
            "icon": "europe",
            "geojson_url": "/quiz/world.geojson",
            "question_presets": [10, 15, 20],
            "count": len(by_reg("europe")),
            "bbox": [-25.0, 35.0, 55.0, 71.5],
            "subregions": sub_defs(
                by_reg("europe"),
                [
                    ("central_europe", "Markaziy Yevropa"),
                    ("western_europe", "G'arbiy Yevropa"),
                    ("eastern_europe", "Sharqiy Yevropa"),
                    ("balkans", "Bolqon"),
                    ("northern_europe", "Shimoliy Yevropa"),
                    ("southern_europe", "Janubiy Yevropa"),
                ],
            ),
        },
        {
            "id": "africa",
            "name_uz": "Afrika",
            "description_uz": "Shimoliy, G'arbiy, Markaziy, Sharqiy va Janubiy Afrika mamlakatlari",
            "icon": "africa",
            "geojson_url": "/quiz/world.geojson",
            "question_presets": [10, 15, 20],
            "count": len(by_reg("africa")),
            "bbox": [-20.0, -36.0, 53.0, 38.0],
            "subregions": sub_defs(
                by_reg("africa"),
                [
                    ("north_africa", "Shimoliy Afrika"),
                    ("west_africa", "G'arbiy Afrika"),
                    ("central_africa", "Markaziy Afrika"),
                    ("east_africa", "Sharqiy Afrika"),
                    ("southern_africa", "Janubiy Afrika"),
                ],
            ),
        },
        {
            "id": "north_america",
            "name_uz": "Shimoliy Amerika",
            "description_uz": "Shimoliy qism, Markaziy Amerika va Karib havzasi davlatlari",
            "icon": "na",
            "geojson_url": "/quiz/world.geojson",
            "question_presets": [10, 15, 20],
            "count": len(by_reg("north_america")),
            "bbox": [-142.0, 6.0, -52.0, 72.0],
            "subregions": sub_defs(
                by_reg("north_america"),
                [
                    ("northern_america", "Shimoliy qism"),
                    ("central_america", "Markaziy Amerika"),
                    ("caribbean", "Karib havzasi"),
                ],
            ),
        },
        {
            "id": "south_america",
            "name_uz": "Janubiy Amerika",
            "description_uz": "Shimoliy, Markaziy va Janubiy qism davlatlari",
            "icon": "sa",
            "geojson_url": "/quiz/world.geojson",
            "question_presets": [5, 10],
            "count": len(by_reg("south_america")),
            "bbox": [-84.0, -56.0, -33.0, 14.0],
            "subregions": sub_defs(
                by_reg("south_america"),
                [
                    ("northern_sa", "Shimoliy qism"),
                    ("central_sa", "Markaziy qism"),
                    ("southern_sa", "Janubiy qism"),
                ],
            ),
        },
        {
            "id": "oceania",
            "name_uz": "Avstraliya va Okeaniya",
            "description_uz": "Avstraliya, Yangi Zelandiya va Tinch okeani orol davlatlari",
            "icon": "oceania",
            "geojson_url": "/quiz/world.geojson",
            "question_presets": [5, 10],
            "count": len(by_reg("oceania")),
            "bbox": [110.0, -48.0, 180.0, 8.0],
            "subregions": [{"id": "all", "name_uz": "Barcha hududlar", "count": len(by_reg("oceania")), "bbox": [110.0, -48.0, 180.0, 8.0]}],
        },
        {
            "id": "historical",
            "name_uz": "Tarixiy Imperiyalar",
            "description_uz": "Antik davr, O'rta asrlar, Temuriylar davri va Yangi davr saltanatlarini xaritadan toping",
            "icon": "history",
            "geojson_url": "/quiz/historical.geojson",
            "question_presets": [5, 10],
            "count": len(hist_items),
            "bbox": [-15.0, -25.0, 135.0, 62.0],
            "subregions": [
                {
                    "id": era["era_id"],
                    "name_uz": era["label_uz"],
                    "count": len([x for x in hist_items if x["subregion"] == era["era_id"]]),
                    "bbox": compute_region_bbox([x for x in hist_items if x["subregion"] == era["era_id"]], 3.0),
                }
                for era in HISTORICAL_ERAS
            ],
        },
    ]

    catalog = {
        "regions": regions,
        "items": uzb_items + world_items + hist_items,
    }
    catalog_json = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    (WEB_QUIZ_DIR / "catalog.json").write_text(catalog_json, encoding="utf-8")
    (API_STATIC_DIR / "quiz_catalog.json").write_text(catalog_json, encoding="utf-8")

    print(
        f"Quiz datasets built: uzbekistan={len(uzb_items)}, "
        f"world_countries={len(world_items)}, historical={len(hist_items)}, "
        f"total_regions={len(regions)}"
    )


if __name__ == "__main__":
    main()
