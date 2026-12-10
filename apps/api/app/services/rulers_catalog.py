"""Comprehensive chronological rulers catalog for major Eurasian, Central Asian,
Classical, Islamic, and World polities (in academic Uzbek & English), paired with
on-demand Wikidata SPARQL fallback + SQLite caching for all 1,551 Cliopatria states.
"""
from __future__ import annotations

import json
import re
import urllib.parse
import urllib.request
from typing import Any

from app.core.jdn import date_to_jdn, year_end_to_jdn


def _r(
    polity_slug: str,
    idx: int,
    name_uz: str,
    name_en: str,
    title_uz: str,
    title_en: str,
    start_year: int,
    end_year: int,
) -> dict[str, Any]:
    sy = -1 if start_year == 0 else start_year
    ey = 1 if end_year == 0 else end_year
    return {
        "id": f"cur-{polity_slug}-{idx}",
        "polity_slug": polity_slug,
        "name_uz": name_uz,
        "name_en": name_en,
        "title_uz": title_uz,
        "title_en": title_en,
        "reign_start_jdn": date_to_jdn(sy, 1, 1),
        "reign_end_jdn": year_end_to_jdn(ey),
        "start_year": sy,
        "end_year": ey,
    }


# Format per entry: (name_uz, name_en, title_uz, title_en, start_year, end_year)
CURATED_RULERS_RAW: dict[str, list[tuple[str, str, str, str, int, int]]] = {
    "timurid-empire": [
        ("Amir Temur Ko'ragon", "Amir Timur (Tamerlane)", "Sohibqiron Amir", "Sahib-i Qiran Amir", 1370, 1405),
        ("Xalil Sulton (Samarqand)", "Khalil Sultan (Samarkand)", "Mirzo / Hukmdor", "Ruler of Samarkand", 1405, 1409),
        ("Shohrux Mirzo", "Shah Rukh Mirza", "Oliy Sulton", "Supreme Sultan", 1405, 1447),
        ("Mirzo Ulug'bek", "Mirza Ulugh Beg", "Sulton va Olim", "Sultan & Astronomer", 1447, 1449),
        ("Abdullatif Mirzo", "Abd al-Latif Mirza", "Sulton", "Sultan", 1449, 1450),
        ("Abdullo Mirzo", "Abdullah Mirza", "Movarounnahr hukmdori", "Ruler of Transoxiana", 1450, 1451),
        ("Sulton Abu Said Mirzo", "Abu Sa'id Mirza", "Sulton", "Sultan", 1451, 1469),
        ("Sulton Ahmad Mirzo (Samarqand)", "Sultan Ahmad Mirza", "Movarounnahr Sultoni", "Sultan of Samarkand", 1469, 1494),
        ("Sulton Husayn Boyqaro (Hirot)", "Sultan Husayn Bayqara", "Xuroson Sultoni", "Sultan of Khorasan", 1469, 1506),
        ("Zahiriddin Muhammad Bobur (Samarqand/Kobul)", "Babur (Samarkand & Kabul)", "Podshoh / Mirzo", "Padishah", 1494, 1526),
        ("Badiuzzamon Mirzo", "Badi' al-Zaman Mirza", "Xuroson Sultoni", "Sultan of Khorasan", 1506, 1507),
    ],
    "golden-horde": [
        ("Botuxon (Sayinxon)", "Batu Khan", "Ulus Xoni", "Khan of the Ulus of Jochi", 1227, 1255),
        ("Sartaqxon", "Sartaq Khan", "Xon", "Khan", 1255, 1256),
        ("Berkaxon", "Berke Khan", "Xon", "Khan", 1257, 1266),
        ("Mengu-Temur", "Mengu-Timur", "Mustaqil Xon", "Khan", 1266, 1280),
        ("To'da-Mengu", "Tode Mongke", "Xon", "Khan", 1280, 1287),
        ("To'qtaxon", "Toqta Khan", "Xon", "Khan", 1291, 1312),
        ("Sulton Muhammad O'zbekxon", "Özbeg Khan", "Xon", "Khan", 1313, 1341),
        ("Jonibekxon", "Jani Beg", "Xon", "Khan", 1342, 1357),
        ("Berdibekxon", "Berdi Beg", "Xon", "Khan", 1357, 1359),
        ("To'xtamishxon", "Tokhtamysh Khan", "Xon", "Khan", 1380, 1395),
        ("Temur Qutlug'xon (Edigey davri)", "Temür Qutlugh", "Xon", "Khan", 1397, 1399),
        ("Shodibekxon", "Shadi Beg", "Xon", "Khan", 1399, 1407),
        ("Po'lodxon", "Pulad Khan", "Xon", "Khan", 1407, 1410),
        ("Ulug' Muhammad", "Ulugh Muhammad", "Xon", "Khan", 1419, 1437),
        ("Kichik Muhammad", "Küchük Muhammad", "Katta O'rda Xoni", "Khan", 1435, 1459),
        ("Ahmadxon", "Ahmad Khan bin Küchük", "Katta O'rda Xoni", "Khan of the Great Horde", 1465, 1481),
        ("Shayx Ahmadxon", "Sheikh Ahmed", "So'nggi Xon", "Last Khan", 1481, 1502),
    ],
    "chagatai-khanate": [
        ("Chig'atoyxon", "Chagatai Khan", "Ulus Asoschisi", "Founder of the Ulus", 1226, 1242),
        ("Qora Xuloku", "Qara Hülegü", "Xon", "Khan", 1242, 1246),
        ("Yesu Munke", "Yesü Möngke", "Xon", "Khan", 1246, 1252),
        ("Muborakshoh", "Mubarak Shah", "Xon", "Khan", 1266, 1266),
        ("Baroqxon", "Baraq Khan", "Xon", "Khan", 1266, 1271),
        ("Duvaxon", "Duwa Khan", "Xon", "Khan", 1282, 1307),
        ("Esan Bo'g'axon", "Esen Buqa I", "Xon", "Khan", 1310, 1318),
        ("Kebekxon", "Kebek Khan", "Islohotchi Xon", "Khan", 1318, 1326),
        ("Alouddin Tarmashirin", "Tarmashirin", "Xon", "Khan", 1331, 1334),
        ("Qozonxon", "Qazan Khan ibn Yasaur", "Movarounnahr Xoni", "Khan", 1343, 1346),
        ("Tug'luq Temurxon", "Tughlugh Timur", "Mo'g'uliston va Movarounnahr Xoni", "Khan", 1347, 1363),
        ("Ilyosxo'ja / Xizrxo'ja (Mo'g'uliston)", "Ilyas Khoja & Khizr Khoja", "Sharqiy Chig'atoy Xonlari", "Eastern Chagatai Khans", 1363, 1399),
        ("Yunusxon", "Yunus Khan", "Mo'g'uliston Xoni", "Khan of Moghulistan", 1462, 1487),
    ],
    "samanid-empire": [
        ("Ahmad ibn Asad", "Ahmad ibn Asad", "Farg'ona va Samarqand Amiri", "Amir", 819, 864),
        ("Nasr I ibn Ahmad", "Nasr I", "Movarounnahr Amiri", "Amir", 864, 892),
        ("Ismoil Somoniy", "Ismail Samani", "Buyuk Amir", "Amir of Khorasan & Transoxiana", 892, 907),
        ("Ahmad ibn Ismoil", "Ahmad Samani", "Amir", "Amir", 907, 914),
        ("Nasr II ibn Ahmad", "Nasr II", "Amir (Ilm-fan homiysi)", "Amir", 914, 943),
        ("Nuh I ibn Nasr", "Nuh I", "Amir", "Amir", 943, 954),
        ("Abdulmalik I", "Abd al-Malik I", "Amir", "Amir", 954, 961),
        ("Mansur I ibn Nuh", "Mansur I", "Amir", "Amir", 961, 976),
        ("Nuh II ibn Mansur", "Nuh II", "Amir", "Amir", 976, 997),
        ("Mansur II ibn Nuh", "Mansur II", "Amir", "Amir", 997, 999),
    ],
    "khwarezmid-empire": [
        ("Anushtegin Garchoiy", "Anushtegin Gharchai", "Sulola asoschisi", "Governor of Khwarazm", 1077, 1097),
        ("Qutbiddin Muhammad I", "Qutb al-Din Muhammad", "Xorazmshoh", "Khwarazmshah", 1097, 1127),
        ("Alouddin Otsiz", "Ala al-Din Atsiz", "Xorazmshoh", "Khwarazmshah", 1127, 1156),
        ("Tojiddin El-Arslon", "Il-Arslan", "Xorazmshoh", "Khwarazmshah", 1156, 1172),
        ("Alouddin Tekish", "Ala al-Din Tekish", "Sulton Xorazmshoh", "Sultan Khwarazmshah", 1172, 1200),
        ("Alouddin Muhammad II", "Ala al-Din Muhammad II", "Sulton Xorazmshoh", "Sultan Khwarazmshah", 1200, 1220),
        ("Jaloliddin Manguberdi", "Jalal al-Din Mangburni", "So'nggi Xorazmshoh", "Sultan Khwarazmshah", 1220, 1231),
    ],
    "khanate-of-bukhara": [
        ("Muhammad Shayboniyxon", "Muhammad Shaybani Khan", "Xon va Asoschi", "Khagan / Khan", 1500, 1510),
        ("Ko'chkunchixon", "Kuchkunji Khan", "Oliy Xon", "Khan", 1512, 1530),
        ("Ubaydullaxon", "Ubaydullah Khan", "Xon", "Khan", 1533, 1540),
        ("Abdullaxon II", "Abdullah Khan II", "Buyuk Xon", "Khan of Bukhara", 1557, 1598),
        ("Abdulmo'minxon", "Abd al-Mu'min", "Xon", "Khan", 1598, 1598),
        ("Boqi Muhammadxon (Ashtarxoniy)", "Baqi Muhammad Khan", "Ashtarxoniylar asoschisi", "Janid Khan", 1599, 1605),
        ("Imomqulixon", "Imam Quli Khan", "Xon", "Khan", 1611, 1642),
        ("Abdulazizxon", "Abd al-Aziz Khan", "Xon", "Khan", 1645, 1681),
        ("Subhonqulixon", "Subhan Quli Khan", "Xon", "Khan", 1681, 1702),
        ("Ubaydullaxon II", "Ubaydullah Khan II", "Xon", "Khan", 1702, 1711),
        ("Abulfayzxon", "Abu'l-Fayz Khan", "Xon", "Khan", 1711, 1747),
    ],
    "emirate-of-bukhara": [
        ("Muhammad Rahimbiy (xon)", "Muhammad Rahim Biy", "Mang'itlar asoschisi", "Khan / Ataliq", 1756, 1758),
        ("Doniyolbiy otaliq", "Daniyal Biy", "Otaliq", "Ataliq", 1758, 1785),
        ("Amir Shohmurod", "Amir Shah Murad", "Amir Ma'sum", "Amir of Bukhara", 1785, 1800),
        ("Amir Haydar", "Amir Haydar", "Amir al-Mo'minin", "Amir", 1800, 1826),
        ("Amir Nasrullo", "Amir Nasrullah", "Amir", "Amir", 1827, 1860),
        ("Amir Muzaffar", "Amir Muzaffar al-Din", "Amir", "Amir", 1860, 1885),
        ("Amir Abdulahadxon", "Amir Abd al-Ahad", "Amir", "Amir", 1885, 1910),
        ("Amir Said Olimxon", "Amir Sayyid Alim Khan", "So'nggi Buxoro Amiri", "Last Amir of Bukhara", 1910, 1920),
    ],
    "khanate-of-khiva": [
        ("Elbarsxon I", "Ilbars Khan I", "Xorazm Xoni", "Founder Khan", 1511, 1518),
        ("Arab Muhammadxon", "Arab Muhammad Khan", "Xon", "Khan", 1602, 1621),
        ("Abulg'ozi Bahodirxon", "Abu al-Ghazi Bahadur", "Xon va Tarixchi", "Khan & Historian", 1643, 1663),
        ("Anushaxon", "Anusha Khan", "Xon", "Khan", 1663, 1685),
        ("Muhammad Amin inoq", "Muhammad Amin Inaq", "Qo'ng'irotlar asoschisi", "Inaq", 1763, 1790),
        ("Muhammad Rahimxon I", "Muhammad Rahim Khan I", "Xiva Xoni", "Khan of Khiva", 1806, 1825),
        ("Olloqulixon", "Allah Quli Khan", "Xon", "Khan", 1825, 1842),
        ("Muhammad Aminxon", "Muhammad Amin Khan", "Xon", "Khan", 1845, 1855),
        ("Muhammad Rahimxon II (Feruz)", "Muhammad Rahim Khan II (Feruz)", "Xon va Shoir", "Khan & Poet", 1864, 1910),
        ("Asfandiyorxon", "Isfandiyar Jurji Bahadur", "Xon", "Khan", 1910, 1918),
        ("Said Abdullaxon", "Sayyid Abdullah Khan", "So'nggi Xiva Xoni", "Last Khan of Khiva", 1918, 1920),
    ],
    "khanate-of-kokand": [
        ("Shohruxbiy", "Shahrukh Biy", "Minglar sulolasi asoschisi", "Founder Biy", 1709, 1721),
        ("Abdurahimbiy", "Abd al-Rahim Biy", "Biy", "Biy", 1721, 1733),
        ("Abdulkarimbiy", "Abd al-Karim Biy", "Qo'qon asoschisi", "Biy", 1733, 1750),
        ("Erdonabiy", "Irdana Biy", "Hukmdor", "Biy", 1751, 1770),
        ("Norbo'tabiy", "Narbuta Biy", "Hukmdor", "Biy", 1770, 1798),
        ("Olimxon", "Alim Khan", "Birinchi Qo'qon Xoni", "Khan of Kokand", 1798, 1810),
        ("Muhammad Umarxon (Amiriy)", "Muhammad Umar Khan", "Xon va Shoir", "Khan", 1810, 1822),
        ("Muhammad Alixon (Madalixon)", "Muhammad Ali Khan", "Xon", "Khan", 1822, 1842),
        ("Sheralixon", "Sher Ali Khan", "Xon", "Khan", 1842, 1845),
        ("Xudoyorxon", "Khudayar Khan", "Qo'qon Xoni", "Khan of Kokand", 1845, 1875),
        ("Nasriddinbek", "Nasruddin Khan", "So'nggi Xon", "Last Khan", 1875, 1876),
    ],
    "mughal-empire": [
        ("Zahiriddin Muhammad Bobur", "Zahir al-Din Muhammad Babur", "Asoschi Podshoh", "Padishah", 1526, 1530),
        ("Nosiriddin Humoyun", "Humayun", "Podshoh", "Padishah", 1530, 1556),
        ("Jaloliddin Muhammad Akbar", "Akbar the Great", "Podshoh", "Padishah", 1556, 1605),
        ("Nuriddin Jahongir", "Jahangir", "Podshoh", "Padishah", 1605, 1627),
        ("Shoh Jahon", "Shah Jahan", "Podshoh", "Padishah", 1628, 1658),
        ("Avrangzeb Olamgir", "Aurangzeb Alamgir", "Podshoh", "Padishah", 1658, 1707),
        ("Bahodirshoh I", "Bahadur Shah I", "Podshoh", "Padishah", 1707, 1712),
        ("Muhammadshoh", "Muhammad Shah", "Podshoh", "Padishah", 1719, 1748),
        ("Shoh Olam II", "Shah Alam II", "Podshoh", "Padishah", 1759, 1806),
        ("Bahodirshoh II Zafar", "Bahadur Shah II Zafar", "So'nggi Boburiy Podshoh", "Last Mughal Emperor", 1837, 1857),
    ],
    "ottoman-empire": [
        ("Usmon I G'oziy", "Osman I", "Sulola asoschisi", "Bey", 1299, 1324),
        ("O'rxon G'oziy", "Orhan", "Sulton / Bey", "Sultan", 1324, 1362),
        ("Murod I Xudovandigor", "Murad I", "Sulton", "Sultan", 1362, 1389),
        ("Boyazid I Yildirim", "Bayezid I", "Sulton", "Sultan", 1389, 1402),
        ("Mehmed I Chalabiy", "Mehmed I", "Sulton", "Sultan", 1413, 1421),
        ("Murod II", "Murad II", "Sulton", "Sultan", 1421, 1451),
        ("Mehmed II Fotih", "Mehmed II the Conqueror", "Sulton va Qaysar", "Sultan", 1451, 1481),
        ("Boyazid II", "Bayezid II", "Sulton", "Sultan", 1481, 1512),
        ("Salim I Yovuz", "Selim I", "Sulton va Xalifa", "Sultan & Caliph", 1512, 1520),
        ("Sulaymon I Qonuniy", "Suleiman the Magnificent", "Sulton", "Sultan", 1520, 1566),
        ("Salim II", "Selim II", "Sulton", "Sultan", 1566, 1574),
        ("Murod IV", "Murad IV", "Sulton", "Sultan", 1623, 1640),
        ("Mahmud II", "Mahmud II", "Islohotchi Sulton", "Sultan", 1808, 1839),
        ("Abdulmajid I (Tanzimot)", "Abdulmejid I", "Sulton", "Sultan", 1839, 1861),
        ("Abdulhamid II", "Abdul Hamid II", "Sulton", "Sultan", 1876, 1909),
        ("Mehmed VI Vahidettin", "Mehmed VI", "So'nggi Sulton", "Last Sultan", 1918, 1922),
    ],
    "mongol-empire": [
        ("Chingizxon (Temuchin)", "Genghis Khan", "Buyuk Qoon", "Khagan", 1206, 1227),
        ("O'qtoy qoon", "Ögedei Khan", "Buyuk Qoon", "Khagan", 1229, 1241),
        ("Guyuk qoon", "Güyük Khan", "Buyuk Qoon", "Khagan", 1246, 1248),
        ("Munke qoon", "Möngke Khan", "Buyuk Qoon", "Khagan", 1251, 1259),
        ("Xubilay qoon", "Kublai Khan", "Buyuk Qoon", "Khagan", 1260, 1294),
    ],
    "great-mongol-state": [
        ("Chingizxon (Temuchin)", "Genghis Khan", "Buyuk Qoon", "Khagan", 1206, 1227),
        ("O'qtoy qoon", "Ögedei Khan", "Buyuk Qoon", "Khagan", 1229, 1241),
        ("Guyuk qoon", "Güyük Khan", "Buyuk Qoon", "Khagan", 1246, 1248),
        ("Munke qoon", "Möngke Khan", "Buyuk Qoon", "Khagan", 1251, 1259),
    ],
    "gokturk-khaganate": [
        ("Bumin xoqon (Elxon)", "Bumin Qaghan", "Asoschi Xoqon", "Illig Qaghan", 552, 552),
        ("Istami yabg'u (G'arbiy qanot)", "Istämi Yabghu", "G'arb Yabg'usi", "Yabghu of the West", 552, 576),
        ("Muqan xoqon", "Muqan Qaghan", "Xoqon", "Qaghan", 553, 572),
        ("Taspar xoqon", "Taspar Qaghan", "Xoqon", "Qaghan", 572, 581),
        ("Ishbara xoqon", "Ishbara Qaghan", "Xoqon", "Qaghan", 581, 587),
        ("Qutlug' Elterish xoqon", "Ilterish Qaghan", "Ikkinchi xoqonlik asoschisi", "Qaghan", 682, 691),
        ("Qapag'an xoqon", "Qapaghan Qaghan", "Xoqon", "Qaghan", 691, 716),
        ("Bilga xoqon (va Kultegin)", "Bilge Qaghan", "Buyuk Xoqon", "Qaghan", 716, 734),
    ],
    "kushan-empire": [
        ("Kujula Kadfiz", "Kujula Kadphises", "Asoschi Podshoh", "Yabghu / King", 30, 80),
        ("Vima Takto", "Vima Takto", "Podshoh", "King", 80, 95),
        ("Vima Kadfiz", "Vima Kadphises", "Buyuk Podshoh", "Great King", 95, 127),
        ("Kanishka I Buyuk", "Kanishka the Great", "Shohanshoh", "Emperor", 127, 150),
        ("Xuvishka", "Huvishka", "Shohanshoh", "Emperor", 150, 190),
        ("Vasudeva I", "Vasudeva I", "Shohanshoh", "Emperor", 191, 232),
    ],
    "achaemenid-empire": [
        ("Kir II Buyuk", "Cyrus the Great", "Shohanshoh", "King of Kings", -550, -530),
        ("Kambiz II", "Cambyses II", "Shohanshoh", "King of Kings", -530, -522),
        ("Doro I Buyuk", "Darius I the Great", "Shohanshoh", "King of Kings", -522, -486),
        ("Kserks I", "Xerxes I", "Shohanshoh", "King of Kings", -486, -465),
        ("Artakserks I", "Artaxerxes I", "Shohanshoh", "King of Kings", -465, -424),
        ("Artakserks II", "Artaxerxes II", "Shohanshoh", "King of Kings", -404, -358),
        ("Artakserks III", "Artaxerxes III", "Shohanshoh", "King of Kings", -358, -338),
        ("Doro III", "Darius III", "So'nggi Shohanshoh", "King of Kings", -336, -330),
    ],
    "roman-empire": [
        ("Oktavian Avgust", "Augustus", "Printseps / Imperator", "Imperator", -27, 14),
        ("Tiberiy", "Tiberius", "Imperator", "Emperor", 14, 37),
        ("Klavdiy", "Claudius", "Imperator", "Emperor", 41, 54),
        ("Neron", "Nero", "Imperator", "Emperor", 54, 68),
        ("Vespasian", "Vespasian", "Imperator", "Emperor", 69, 79),
        ("Trayan", "Trajan", "Imperator", "Emperor", 98, 117),
        ("Adrian", "Hadrian", "Imperator", "Emperor", 117, 138),
        ("Mark Avreliy", "Marcus Aurelius", "Faylasuf Imperator", "Emperor", 161, 180),
        ("Septimiy Sever", "Septimius Severus", "Imperator", "Emperor", 193, 211),
        ("Diokletian", "Diocletian", "Imperator", "Emperor", 284, 305),
        ("Konstantin I Buyuk", "Constantine the Great", "Imperator", "Emperor", 306, 337),
        ("Feodosiy I", "Theodosius I", "Yagona Imperator", "Emperor", 379, 395),
    ],
    "abbasid-caliphate": [
        ("Abu al-Abbos as-Saffoh", "Al-Saffah", "Xalifa", "Caliph", 750, 754),
        ("Abu Ja'far al-Mansur", "Al-Mansur", "Xalifa (Bag'dod asoschisi)", "Caliph", 754, 775),
        ("Horun ar-Rashid", "Harun al-Rashid", "Xalifa", "Caliph", 786, 809),
        ("Al-Ma'mun (Bayt ul-Hikma)", "Al-Ma'mun", "Xalifa", "Caliph", 813, 833),
        ("Al-Mu'tasim", "Al-Mu'tasim", "Xalifa", "Caliph", 833, 842),
        ("An-Nosir", "Al-Nasir", "Xalifa", "Caliph", 1180, 1225),
        ("Al-Musta'sim", "Al-Musta'sim", "Bag'dodning so'nggi xalifasi", "Last Caliph of Baghdad", 1242, 1258),
    ],
    "safavid-empire": [
        ("Shoh Ismoil I Safaviy", "Ismail I", "Shohanshoh", "Shah", 1501, 1524),
        ("Shoh Tahmasp I", "Tahmasp I", "Shohanshoh", "Shah", 1524, 1576),
        ("Shoh Abbos I Buyuk", "Abbas I the Great", "Shohanshoh", "Shah", 1588, 1629),
        ("Shoh Safi", "Safi", "Shoh", "Shah", 1629, 1642),
        ("Shoh Abbos II", "Abbas II", "Shoh", "Shah", 1642, 1666),
        ("Shoh Sulton Husayn", "Sultan Husayn", "Shoh", "Shah", 1694, 1722),
    ],
    "union-of-soviet-socialist-republics": [
        ("Vladimir Lenin", "Vladimir Lenin", "XKS Raisi", "Chairman of Sovnarkom", 1922, 1924),
        ("Iosif Stalin", "Joseph Stalin", "Bosh kotib", "General Secretary", 1924, 1953),
        ("Nikita Xrushchyov", "Nikita Khrushchev", "Birinchi kotib", "First Secretary", 1953, 1964),
        ("Leonid Brejnev", "Leonid Brezhnev", "Bosh kotib", "General Secretary", 1964, 1982),
        ("Yuriy Andropov", "Yuri Andropov", "Bosh kotib", "General Secretary", 1982, 1984),
        ("Konstantin Chernenko", "Konstantin Chernenko", "Bosh kotib", "General Secretary", 1984, 1985),
        ("Mixail Gorbachyov", "Mikhail Gorbachev", "Bosh kotib / Prezident", "President of the USSR", 1985, 1991),
    ],
    "republic-of-uzbekistan": [
        ("Islom Karimov", "Islam Karimov", "Birinchi Prezident", "First President", 1991, 2016),
        ("Shavkat Mirziyoyev", "Shavkat Mirziyoyev", "O'zbekiston Respublikasi Prezidenti", "President of Uzbekistan", 2016, 2026),
    ],
    "eastern-roman-empire": [
        ("Arkadiy", "Arcadius", "Sharqiy Rim Imperatori", "Eastern Roman Emperor", 395, 408),
        ("Feodosiy II", "Theodosius II", "Imperator", "Emperor", 408, 450),
        ("Yustinian I Buyuk", "Justinian I the Great", "Imperator", "Emperor", 527, 565),
        ("Irakliy I", "Heraclius", "Imperator", "Emperor", 610, 641),
        ("Lev III Isavriy", "Leo III the Isaurian", "Imperator", "Emperor", 717, 741),
        ("Vasiliy II", "Basil II", "Imperator", "Emperor", 976, 1025),
        ("Aleksey I Komnin", "Alexios I Komnenos", "Imperator", "Emperor", 1081, 1118),
        ("Mixail VIII Paleolog", "Michael VIII Palaiologos", "Imperator", "Emperor", 1259, 1282),
        ("Konstantin XI Paleolog", "Constantine XI Palaiologos", "So'nggi Vizantiya Imperatori", "Last Byzantine Emperor", 1449, 1453),
    ],
    "mamluk-sultanate": [
        ("Izziddin Aybak", "Aybak", "Birinchi Mamluk Sultoni", "Sultan", 1250, 1257),
        ("Sayfiddin Qutuz", "Qutuz", "Sulton (Ayn Jolut qahramoni)", "Sultan", 1259, 1260),
        ("Az-Zohir Baybars I", "Baibars I", "Buyuk Sulton", "Sultan", 1260, 1277),
        ("Al-Mansur Qalavun", "Qalawun", "Sulton", "Sultan", 1279, 1290),
        ("An-Nosir Muhammad", "Al-Nasir Muhammad", "Sulton", "Sultan", 1293, 1341),
        ("Az-Zohir Barquq", "Barquq", "Burjiylar asoschisi", "Sultan", 1382, 1399),
        ("Al-Ashraf Barsbay", "Barsbay", "Sulton", "Sultan", 1422, 1438),
        ("Al-Ashraf Qaytbay", "Qaitbay", "Sulton", "Sultan", 1468, 1496),
        ("Qansuh al-G'avriy", "Al-Ashraf Qansuh al-Ghuri", "Sulton", "Sultan", 1501, 1516),
    ],
    "ilkhanate": [
        ("Hulokuxon", "Hulagu Khan", "Elxonlar asoschisi", "Ilkhan", 1256, 1265),
        ("Oboqaxon", "Abaqa Khan", "Elxon", "Ilkhan", 1265, 1282),
        ("Ahmad Tegudar", "Tekuder", "Elxon", "Ilkhan", 1282, 1284),
        ("Argunxon", "Arghun", "Elxon", "Ilkhan", 1284, 1291),
        ("Mahmud G'ozonxon", "Ghazan Khan", "Islohotchi Elxon", "Ilkhan", 1295, 1304),
        ("Muhammad O'ljaytuxon", "Öljeitü", "Elxon", "Ilkhan", 1304, 1316),
        ("Abu Said Bahodirxon", "Abu Sa'id Bahadur Khan", "Elxon", "Ilkhan", 1316, 1335),
    ],
    "great-seljuk-empire": [
        ("To'g'rulbek", "Tughril Beg", "Asoschi Sulton", "Sultan", 1037, 1063),
        ("Alp Arslon", "Alp Arslan", "Buyuk Sulton", "Sultan", 1063, 1072),
        ("Malikshoh I", "Malik-Shah I", "Buyuk Sulton", "Sultan", 1072, 1092),
        ("Barqiyoruq", "Barkiyaruq", "Sulton", "Sultan", 1094, 1105),
        ("Muhammad I Tapar", "Muhammad I Tapar", "Sulton", "Sultan", 1105, 1118),
        ("Sulton Sanjar", "Ahmad Sanjar", "Buyuk Saljuqiylar Sultoni", "Great Seljuk Sultan", 1118, 1157),
    ],
    "ghaznavid-empire": [
        ("Sabuktegin", "Sabuktigin", "Amir (Asoschi)", "Amir", 977, 997),
        ("Sulton Mahmud G'aznaviy", "Mahmud of Ghazni", "Buyuk Sulton", "Sultan", 998, 1030),
        ("Sulton Mas'ud I", "Mas'ud I", "Sulton", "Sultan", 1030, 1040),
        ("Ibrohim G'aznaviy", "Ibrahim of Ghazna", "Sulton", "Sultan", 1059, 1099),
        ("Bahromshoh", "Bahram-Shah", "Sulton", "Sultan", 1117, 1157),
    ],
    "kara-khanids": [
        ("Bilga Kul Qodirxon", "Bilge Kul Qadir Khan", "Xoqon", "Qaghan", 840, 893),
        ("Sulton Satuq Bug'roxon", "Sultan Satuq Bughra Khan", "Xoqon", "Qaghan", 934, 955),
        ("Nasr ibn Ali Iloqxon", "Nasr Khan", "Movarounnahr fotihi", "Ilek Khan", 992, 1012),
        ("Ibrohim Tamg'achxon", "Ibrahim Tamghach Khan", "G'arbiy Qoraxoniylar xoqoni", "Khan of Samarkand", 1040, 1068),
        ("Shams ul-Mulk Nasr I", "Shams al-Mulk Nasr", "Xoqon", "Khan", 1068, 1080),
        ("Arslonxon Muhammad", "Arslan Khan Muhammad", "Buxoro Minorai Kalon bunyodkori", "Khan", 1102, 1130),
        ("Usmon ibn Ibrohim", "Uthman ibn Ibrahim", "So'nggi G'arbiy Qoraxoniy", "Last Western Karakhanid", 1202, 1212),
    ],
    "sasanian-empire": [
        ("Ardasher I", "Ardashir I", "Shohanshoh", "Shahanshah", 224, 242),
        ("Shopur I", "Shapur I", "Shohanshoh", "Shahanshah", 240, 270),
        ("Shopur II Buyuk", "Shapur II", "Shohanshoh", "Shahanshah", 309, 379),
        ("Bahrom V Go'r", "Bahram V", "Shohanshoh", "Shahanshah", 420, 438),
        ("Qubod I", "Kavad I", "Shohanshoh", "Shahanshah", 488, 531),
        ("Xusrav I Anushirvon", "Khosrow I Anushirvan", "Odil Shohanshoh", "Shahanshah", 531, 579),
        ("Xusrav II Parviz", "Khosrow II", "Shohanshoh", "Shahanshah", 590, 628),
        ("Yazdigard III", "Yazdegerd III", "So'nggi Sosoniy Shohanshoh", "Last Sasanian Shahanshah", 632, 651),
    ],
    "parthian-empire": [
        ("Arshak I", "Arsaces I", "Asoschi Podshoh", "King", -247, -217),
        ("Mitridat I", "Mithridates I", "Buyuk Shoh", "King of Kings", -171, -132),
        ("Mitridat II", "Mithridates II", "Shohanshoh", "King of Kings", -124, -91),
        ("Orod II", "Orodes II", "Shohanshoh", "King of Kings", -57, -37),
        ("Vologez I", "Vologases I", "Shohanshoh", "King of Kings", 51, 78),
        ("Artabon IV", "Artabanus IV", "So'nggi Parfiya Shohi", "King of Kings", 213, 224),
    ],
    "kingdom-of-georgia": [
        ("Bagrat III", "Bagrat III", "Birlashgan Gruziya Qiroli", "King of Georgia", 1008, 1014),
        ("David IV Quruvchi", "David IV the Builder", "Qirol", "King", 1089, 1125),
        ("Malika Tamara Buyuk", "Queen Tamar the Great", "Malika (Oltin asr)", "Queen Regnant", 1184, 1213),
        ("Georgiy V Yaltiroq", "George V the Brilliant", "Qirol", "King", 1314, 1346),
        ("Bagrat V", "Bagrat V", "Qirol", "King", 1360, 1393),
        ("Georgiy VII", "George VII", "Qirol", "King", 1393, 1407),
        ("Aleksandr I Buyuk", "Alexander I the Great", "Qirol", "King", 1412, 1442),
        ("Georgiy VIII", "George VIII", "So'nggi yagona Qirol", "King", 1446, 1465),
    ],
    "tughlaq-dynasty": [
        ("G'iyosiddin Tug'loq", "Ghiyath al-Din Tughluq", "Dehli Sultoni", "Sultan", 1320, 1325),
        ("Muhammad bin Tug'loq", "Muhammad bin Tughluq", "Sulton", "Sultan", 1325, 1351),
        ("Firuzshoh Tug'loq", "Firuz Shah Tughlaq", "Sulton", "Sultan", 1351, 1388),
        ("Nosiriddin Mahmudshoh", "Nasir-ud-Din Mahmud Shah Tughluq", "So'nggi Tug'loq Sultoni", "Sultan", 1394, 1413),
    ],
    "muzaffarids": [
        ("Muboriziddin Muhammad", "Mubariz al-Din Muhammad", "Sulola asoschisi", "Amir", 1314, 1358),
        ("Shoh Shujo", "Shah Shoja Mozaffari", "Fors va Kerman hukmdori", "Shah", 1358, 1384),
        ("Zayn al-Obidin", "Zayn al-Abidin", "Hukmdor", "Shah", 1384, 1387),
        ("Shoh Mansur", "Shah Mansur", "So'nggi Muzaffariy hukmdor", "Shah", 1387, 1393),
    ],
    "sarbadars": [
        ("Abdurazzoq ibn Fazlulloh", "Abd al-Razzaq ibn Fazlullah", "Sarbadorlar asoschisi", "Leader", 1337, 1338),
        ("Vajihiddin Mas'ud", "Wajih al-Din Mas'ud", "Sabzavor hukmdori", "Amir", 1338, 1344),
        ("Shamsiddin Ali", "Shams al-Din Ali", "Hukmdor", "Amir", 1348, 1352),
        ("Xoja Ali Muayyad", "Khwaja Ali-yi Mu'ayyad", "So'nggi Sarbadorlar rahbari", "Amir", 1362, 1381),
    ],
    "ming-dynasty": [
        ("Chju Yuanchjan (Xunvu)", "Hongwu Emperor (Zhu Yuanzhang)", "Asoschi Imperator", "Emperor", 1368, 1398),
        ("Chju Di (Yunle)", "Yongle Emperor", "Imperator", "Emperor", 1402, 1424),
        ("Syuande Imperatori", "Xuande Emperor", "Imperator", "Emperor", 1425, 1435),
        ("Vanli Imperatori", "Wanli Emperor", "Imperator", "Emperor", 1572, 1620),
        ("Chunchjen Imperatori", "Chongzhen Emperor", "So'nggi Min Imperatori", "Emperor", 1627, 1644),
    ],
    "qing-dynasty": [
        ("Nurxatsi", "Nurhaci", "Asoschi Xon", "Khan", 1616, 1626),
        ("Shunchji Imperatori", "Shunzhi Emperor", "Imperator", "Emperor", 1644, 1661),
        ("Kansi Imperatori", "Kangxi Emperor", "Buyuk Imperator", "Emperor", 1661, 1722),
        ("Yunchjen Imperatori", "Yongzheng Emperor", "Imperator", "Emperor", 1722, 1735),
        ("Syanlun Imperatori", "Qianlong Emperor", "Imperator", "Emperor", 1735, 1796),
        ("Guansyuy Imperatori", "Guangxu Emperor", "Imperator", "Emperor", 1875, 1908),
        ("Pu I (Syuantun)", "Puyi (Xuantong)", "So'nggi Imperator", "Last Emperor", 1908, 1912),
    ],
    "han-dynasty": [
        ("Lyu Ban (Gaotszu)", "Emperor Gaozu of Han", "Asoschi Imperator", "Emperor", -202, -195),
        ("Xan Ven-di", "Emperor Wen of Han", "Imperator", "Emperor", -180, -157),
        ("Xan U-di (Ipak yo'li ochuvchisi)", "Emperor Wu of Han", "Buyuk Imperator", "Emperor", -141, -87),
        ("Guan U-di (Sharqiy Xan)", "Emperor Guangwu of Han", "Imperator", "Emperor", 25, 57),
        ("Xan Syan-di", "Emperor Xian of Han", "So'nggi Xan Imperatori", "Emperor", 189, 220),
    ],
    "tang-dynasty": [
        ("Li Yuan (Gaotszu)", "Emperor Gaozu of Tang", "Asoschi Imperator", "Emperor", 618, 626),
        ("Li Shimin (Taytszun)", "Emperor Taizong of Tang", "Buyuk Imperator", "Emperor", 626, 649),
        ("Gaotszun", "Emperor Gaozong of Tang", "Imperator", "Emperor", 649, 683),
        ("U Tszetyan", "Wu Zetian", "Imperatritsa", "Empress Regnant", 690, 705),
        ("Syuantszun", "Emperor Xuanzong of Tang", "Imperator", "Emperor", 712, 756),
        ("Sutszyun", "Emperor Suzong of Tang", "Imperator", "Emperor", 756, 762),
        ("Ay-di", "Emperor Ai of Tang", "So'nggi Tan Imperatori", "Emperor", 904, 907),
    ],
    "umayyad-caliphate": [
        ("Muoviya I ibn Abu Sufyon", "Mu'awiya I", "Umaviylar asoschisi", "Caliph", 661, 680),
        ("Abdulmalik ibn Marvon", "Abd al-Malik ibn Marwan", "Xalifa", "Caliph", 685, 705),
        ("Al-Valid I", "Al-Walid I", "Xalifa", "Caliph", 705, 715),
        ("Umar ibn Abdulaziz (Umar II)", "Umar II", "Odil Xalifa", "Caliph", 717, 720),
        ("Hishom ibn Abdulmalik", "Hisham ibn Abd al-Malik", "Xalifa", "Caliph", 724, 743),
        ("Marvon II", "Marwan II", "So'nggi Damashq Umaviy xalifasi", "Caliph", 744, 750),
    ],
    "rashidun-caliphate": [
        ("Abu Bakr Siddiq", "Abu Bakr", "Birinchi Xalifa", "Caliph", 632, 634),
        ("Umar ibn Xattob", "Umar ibn al-Khattab", "Ikkinchi Xalifa", "Caliph", 634, 644),
        ("Usmon ibn Affon", "Uthman ibn Affan", "Uchinchi Xalifa", "Caliph", 644, 656),
        ("Ali ibn Abu Tolib", "Ali ibn Abi Talib", "To'rtinchi Xalifa", "Caliph", 656, 661),
    ],
}

CURATED_RULERS: dict[str, list[dict[str, Any]]] = {
    slug: [_r(slug, i + 1, *item) for i, item in enumerate(items)]
    for slug, items in CURATED_RULERS_RAW.items()
}


def _parse_iso_year(iso_str: str) -> int | None:
    """Parse Wikidata ISO timestamp including negative BCE years like '-0529-01-01T00:00:00Z'."""
    if not iso_str:
        return None
    m = re.match(r"^([+-]?\d+)-", iso_str.strip())
    if not m:
        return None
    y = int(m.group(1))
    return -1 if y == 0 else y


_LABELS_BLOCK = """
      OPTIONAL {{ ?ruler rdfs:label ?en FILTER(LANG(?en)="en") }}
      OPTIONAL {{ ?ruler rdfs:label ?uz FILTER(LANG(?uz)="uz") }}
"""

_OFFICE_LABELS = """
        OPTIONAL {{ ?office rdfs:label ?posEn FILTER(LANG(?posEn)="en") }}
        OPTIONAL {{ ?office rdfs:label ?posUz FILTER(LANG(?posUz)="uz") }}
"""

# Stage 1: direct head-of-state statements (fast, ~1s)
_SPARQL_DIRECT = (
    """
    SELECT ?ruler ?en ?uz (MIN(?s) AS ?start) (MAX(?e) AS ?end) (SAMPLE(?posEn) AS ?titleEn) (SAMPLE(?posUz) AS ?titleUz) WHERE {{
      {{
        wd:{qid} p:P35 ?stmt .
        ?stmt ps:P35 ?ruler .
        OPTIONAL {{ ?stmt pq:P580 ?s . }}
        OPTIONAL {{ ?stmt pq:P582 ?e . }}
      }} UNION {{
        wd:{qid} wdt:P1906|wdt:P1313 ?office .
        ?ruler p:P39 ?stmt .
        ?stmt ps:P39 ?office .
        OPTIONAL {{ ?stmt pq:P580 ?s . }}
        OPTIONAL {{ ?stmt pq:P582 ?e . }}
"""
    + _OFFICE_LABELS
    + """
      }}
      FILTER(BOUND(?s))
"""
    + _LABELS_BLOCK
    + """
    }}
    GROUP BY ?ruler ?en ?uz
    ORDER BY ?start
    LIMIT 80
    """
)

# Stage 2: monarch offices linked to the polity + dynasty members (broader, ~2-5s)
_SPARQL_BROAD = (
    """
    SELECT ?ruler ?en ?uz (MIN(?s) AS ?start) (MAX(?e) AS ?end) (SAMPLE(?posEn) AS ?titleEn) (SAMPLE(?posUz) AS ?titleUz) WHERE {{
      {{
        ?office wdt:P1001|wdt:P17 wd:{qid} ;
                wdt:P279/wdt:P279? wd:Q116 .
        ?ruler p:P39 ?stmt .
        ?stmt ps:P39 ?office .
        OPTIONAL {{ ?stmt pq:P580 ?s . }}
        OPTIONAL {{ ?stmt pq:P582 ?e . }}
"""
    + _OFFICE_LABELS
    + """
      }} UNION {{
        ?ruler wdt:P53 wd:{qid} ;
               p:P39 ?stmt .
        ?stmt ps:P39 ?office .
        ?office wdt:P279/wdt:P279? wd:Q116 .
        OPTIONAL {{ ?stmt pq:P580 ?s . }}
        OPTIONAL {{ ?stmt pq:P582 ?e . }}
"""
    + _OFFICE_LABELS
    + """
      }}
      FILTER(BOUND(?s))
"""
    + _LABELS_BLOCK
    + """
    }}
    GROUP BY ?ruler ?en ?uz
    ORDER BY ?start
    LIMIT 80
    """
)


def _run_sparql(query: str, timeout: float) -> list[dict[str, Any]]:
    url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(query)
    req = urllib.request.Request(url, headers={"User-Agent": "ChronoAtlasHistoricalResearch/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data.get("results", {}).get("bindings", [])
    except Exception:
        return []


def _parse_rows(
    rows: list[dict[str, Any]],
    polity_slug: str,
    polity_from_year: int,
    polity_to_year: int,
) -> list[dict[str, Any]]:
    parsed: list[dict[str, Any]] = []
    seen: set[str] = set()
    # Allow small tolerance so founders crowned slightly before the polity's first map slice still appear
    lo = polity_from_year - 15
    hi = polity_to_year + 5

    for idx, row in enumerate(rows):
        name_en = row.get("en", {}).get("value") or row.get("uz", {}).get("value")
        if not name_en or re.match(r"^Q\d+$", name_en):
            continue
        name_uz = row.get("uz", {}).get("value") or name_en
        start_y = _parse_iso_year(row.get("start", {}).get("value", ""))
        if start_y is None:
            continue
        end_y = _parse_iso_year(row.get("end", {}).get("value", ""))
        if end_y is None:
            end_y = min(2026, max(start_y, polity_to_year))
        if end_y < start_y:
            end_y = start_y

        # Drop rulers entirely outside polity lifespan (removes predecessor/successor dynasty noise)
        if end_y < lo or start_y > hi:
            continue

        key = f"{name_en.lower()}:{start_y}"
        if key in seen:
            continue
        seen.add(key)

        parsed.append(
            _r(
                polity_slug,
                idx + 1,
                name_uz=name_uz,
                name_en=name_en,
                title_uz=row.get("titleUz", {}).get("value") or "Hukmdor",
                title_en=row.get("titleEn", {}).get("value") or "Ruler",
                start_year=start_y,
                end_year=end_y,
            )
        )

    parsed.sort(key=lambda x: (x["reign_start_jdn"], x["reign_end_jdn"]))
    return parsed


def fetch_wikidata_rulers(
    wikidata_qid: str,
    polity_slug: str,
    polity_from_year: int,
    polity_to_year: int,
) -> list[dict[str, Any]]:
    """Fetch chronological monarchs / heads of state for any Wikidata QID (2-stage SPARQL)."""
    if not wikidata_qid or not re.match(r"^Q\d+$", wikidata_qid):
        return []

    rows = _run_sparql(_SPARQL_DIRECT.format(qid=wikidata_qid), timeout=6)
    parsed = _parse_rows(rows, polity_slug, polity_from_year, polity_to_year)
    if len(parsed) >= 2:
        return parsed

    rows_broad = _run_sparql(_SPARQL_BROAD.format(qid=wikidata_qid), timeout=9)
    parsed_broad = _parse_rows(rows_broad, polity_slug, polity_from_year, polity_to_year)
    return parsed_broad if len(parsed_broad) > len(parsed) else parsed
