"""Wikipedia MediaWiki API chronological rulers parser for Cliopatria polities.

Extracts historical rulers from:
1. `Infobox former country` / `Infobox country` (`leader1..N`, `year_leader1..N`, `title_leader`)
2. Dedicated `== Rulers / Monarchs / Kings / Sultans / Khans / Emirs ==` wikitext sections
   (bullet lists & wikitables with reign year spans like `1347–1358` or `1347-1358`)
3. Optional linked `{{Main|List of ...}}` monarch list page if the main article only links to it.
"""
from __future__ import annotations

import json
import re
import urllib.parse
import urllib.request
from typing import Any

from app.core.jdn import date_to_jdn, year_end_to_jdn

WIKI_API = "https://en.wikipedia.org/w/api.php"


def _fetch_wikitext(title: str, timeout: float = 6.0) -> str:
    if not title:
        return ""
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "prop": "revisions",
            "rvprop": "content",
            "rvslots": "main",
            "redirects": "1",
            "format": "json",
            "titles": title,
        }
    )
    req = urllib.request.Request(
        f"{WIKI_API}?{params}",
        headers={"User-Agent": "ChronoAtlasHistoricalResearch/1.0 (academic GIS)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        pages = data.get("query", {}).get("pages", {})
        for page in pages.values():
            revs = page.get("revisions")
            if revs:
                return revs[0].get("slots", {}).get("main", {}).get("*", "")
    except Exception:
        return ""
    return ""


def _clean_wikitext(raw: str) -> str:
    # Strip wiki table cell attribute prefix like `style="text-align:center;"|Name`
    text = re.sub(
        r'^[^|\n]*(?:style|align|colspan|rowspan|class|bgcolor|scope)\s*=\s*[^|\n]*\|',
        "",
        raw.strip(),
        flags=re.IGNORECASE,
    )
    # Remove <ref>...</ref> and self-closing <ref .../>
    text = re.sub(r"<ref[^>]*>.*?</ref>", "", text, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r"<ref[^/>]*/\s*>", "", text, flags=re.IGNORECASE)
    # Remove HTML tags & comments
    text = re.sub(r"<!--.*?-->", "", text, flags=re.DOTALL)
    text = re.sub(r"<[^>]+>", " ", text)
    # Unwrap wikilinks [[Target|Label]] -> Label, [[Target]] -> Target
    text = re.sub(r"\[\[[^|\]]+\|([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    # Remove simple templates {{...}}
    for _ in range(3):
        text = re.sub(r"\{\{[^{}]*\}\}", "", text)
    # Strip wiki bold/italic quotes, infobox (first)/(last) notes, and footnotes
    text = text.replace("'''", "").replace("''", "")
    text = re.sub(r"\s*\((?:first|last|de facto|nominal|co-ruler)\)\s*", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"\s+", " ", text).strip(" ;:,–—-*|#")
    return text


def _parse_year_span(span_text: str, polity_from: int, polity_to: int) -> tuple[int, int] | None:
    """Extract (start_year, end_year) from strings like '1347–1358', '550–530 BC', '1405-47'."""
    cleaned = _clean_wikitext(span_text)
    if not cleaned:
        return None
    is_bce = bool(re.search(r"\b(BC|BCE)\b", cleaned, flags=re.IGNORECASE)) or polity_to < 0

    m = re.search(r"(\d{1,4})\s*[–—\-/]\s*(\d{1,4})", cleaned)
    if m:
        y1 = int(m.group(1))
        y2_raw = m.group(2)
        y2 = int(y2_raw)
        # Handle shorthand like 1405-47 -> 1447
        if not is_bce and len(y2_raw) == 2 and y1 >= 1000 and y2 < 100:
            y2 = (y1 // 100) * 100 + y2
        if is_bce:
            y1, y2 = -abs(y1), -abs(y2)
            if y2 < y1:
                y1, y2 = y2, y1
        if y2 < y1:
            y2 = y1
        return y1, y2

    m_single = re.search(r"\b(\d{1,4})\b", cleaned)
    if m_single:
        y1 = int(m_single.group(1))
        if is_bce:
            y1 = -abs(y1)
        if polity_from - 50 <= y1 <= polity_to + 20:
            return y1, y1
    return None


def _make_entry(
    polity_slug: str,
    idx: int,
    name: str,
    title: str,
    start_y: int,
    end_y: int,
) -> dict[str, Any]:
    sy = -1 if start_y == 0 else start_y
    ey = 1 if end_y == 0 else end_y
    return {
        "id": f"wiki-{polity_slug}-{idx}",
        "polity_slug": polity_slug,
        "name_uz": name,
        "name_en": name,
        "title_uz": title or "Hukmdor",
        "title_en": title or "Ruler",
        "reign_start_jdn": date_to_jdn(sy, 1, 1),
        "reign_end_jdn": year_end_to_jdn(ey),
        "start_year": sy,
        "end_year": ey,
    }


def _extract_from_infobox(
    wikitext: str, polity_slug: str, polity_from: int, polity_to: int
) -> list[dict[str, Any]]:
    title_m = re.search(r"\|\s*title_leader\s*=\s*([^\n]+)", wikitext)
    default_title = _clean_wikitext(title_m.group(1)) if title_m else "Ruler"
    if len(default_title) > 40:
        default_title = default_title[:40]

    leaders: dict[int, str] = {}
    years: dict[int, str] = {}
    for m in re.finditer(r"\|\s*leader(\d+)\s*=\s*([^\n]+)", wikitext):
        leaders[int(m.group(1))] = _clean_wikitext(m.group(2))
    for m in re.finditer(r"\|\s*year_leader(\d+)\s*=\s*([^\n]+)", wikitext):
        years[int(m.group(1))] = m.group(2)

    results: list[dict[str, Any]] = []
    for num in sorted(leaders.keys()):
        name = leaders[num]
        if not name or len(name) < 2 or len(name) > 85:
            continue
        span = _parse_year_span(years.get(num, ""), polity_from, polity_to)
        if not span:
            continue
        sy, ey = span
        if ey < polity_from - 50 or sy > polity_to + 30:
            continue
        results.append(_make_entry(polity_slug, len(results) + 1, name, default_title, sy, ey))
    return results


def _extract_from_sections(
    wikitext: str, polity_slug: str, polity_from: int, polity_to: int
) -> tuple[list[dict[str, Any]], str | None]:
    """Extract rulers from bullet lists or wikitable rows under Rulers/Monarchs/Sultans sections."""
    sec_pattern = re.compile(
        r"^={2,4}\s*(?:List of\s+)?(?:Rulers|Monarchs|Kings|Sultans|Khans|Emirs|Shahs|Emperors|Dynasty|Sovereigns|Presidents|Leaders)[^=\n]*={2,4}\s*$",
        flags=re.IGNORECASE | re.MULTILINE,
    )
    match = sec_pattern.search(wikitext)
    if not match:
        return [], None

    section_start = match.end()
    next_heading = re.search(r"^={2}\s*[^=\n]+={2}\s*$", wikitext[section_start:], flags=re.MULTILINE)
    section_body = (
        wikitext[section_start : section_start + next_heading.start()]
        if next_heading
        else wikitext[section_start : section_start + 15000]
    )

    # Check for {{Main|List of ...}} pointer
    main_link = None
    main_m = re.search(
        r"\{\{\s*(?:Main|See also)\s*\|\s*(List of [^|}\n]+)",
        section_body,
        flags=re.IGNORECASE,
    )
    if main_m:
        main_link = main_m.group(1).strip()

    entries: list[dict[str, Any]] = []
    seen: set[str] = set()

    # 1) Bullet lines: "* [[Name]] (1347–1358)" or "* 1347–1358: [[Name]]"
    for line in section_body.splitlines():
        s = line.strip()
        if not s.startswith(("*", "#")):
            continue
        span = _parse_year_span(s, polity_from, polity_to)
        if not span:
            continue
        sy, ey = span
        if ey < polity_from - 40 or sy > polity_to + 25:
            continue
        # Extract linked person name or text before parenthesis
        link_m = re.search(r"\[\[([^|\]]+)(?:\|([^\]]+))?\]\]", s)
        raw_name = (link_m.group(2) or link_m.group(1)) if link_m else re.split(r"[\(:–—]", s[1:])[0]
        name = _clean_wikitext(raw_name)
        if not name or len(name) < 3 or len(name) > 75 or name.lower().startswith(("file:", "image:", "category:")):
            continue
        key = f"{name.lower()}:{sy}"
        if key not in seen:
            seen.add(key)
            entries.append(_make_entry(polity_slug, len(entries) + 1, name, "Ruler", sy, ey))

    # 2) Wikitable rows if bullets yielded < 3 entries
    if len(entries) < 3 and "{|" in section_body:
        rows = section_body.split("|-")
        for row in rows[1:65]:
            cells = [c.strip() for c in re.split(r"\|\||\n\|", row) if c.strip() and not c.strip().startswith("!")]
            if len(cells) < 2:
                continue
            span = None
            name = ""
            for cell in cells[:5]:
                if not span:
                    cand_span = _parse_year_span(cell, polity_from, polity_to)
                    if cand_span and (polity_from - 40 <= cand_span[0] <= polity_to + 25):
                        span = cand_span
                        continue
                if not name:
                    lm = re.search(r"\[\[([^|\]]+)(?:\|([^\]]+))?\]\]", cell)
                    cand = _clean_wikitext(lm.group(2) or lm.group(1)) if lm else _clean_wikitext(cell)
                    if (
                        cand
                        and 3 <= len(cand) <= 65
                        and not cand.lower().startswith(("file:", "image:"))
                        and not re.match(r"^[\d\s–—\-().,]+$", cand)
                    ):
                        name = cand
            if name and span:
                sy, ey = span
                key = f"{name.lower()}:{sy}"
                if key not in seen:
                    seen.add(key)
                    entries.append(_make_entry(polity_slug, len(entries) + 1, name, "Ruler", sy, ey))

    entries.sort(key=lambda x: (x["reign_start_jdn"], x["reign_end_jdn"]))
    return entries[:60], main_link


def fetch_wikipedia_rulers(
    wikipedia_title: str,
    polity_slug: str,
    polity_from_year: int,
    polity_to_year: int,
) -> list[dict[str, Any]]:
    """Fetch chronological rulers from Wikipedia infobox, ruler sections, or linked List page."""
    if not wikipedia_title:
        return []
    wikitext = _fetch_wikitext(wikipedia_title)
    if not wikitext:
        return []

    section_rulers, main_list_page = _extract_from_sections(
        wikitext, polity_slug, polity_from_year, polity_to_year
    )
    if len(section_rulers) >= 3:
        return section_rulers

    # Follow {{Main|List of monarchs of ...}} if present
    if main_list_page:
        list_text = _fetch_wikitext(main_list_page)
        if list_text:
            list_rulers, _ = _extract_from_sections(
                "== Rulers ==\n" + list_text, polity_slug, polity_from_year, polity_to_year
            )
            if len(list_rulers) >= 3:
                return list_rulers

    infobox_rulers = _extract_from_infobox(
        wikitext, polity_slug, polity_from_year, polity_to_year
    )
    return section_rulers if len(section_rulers) > len(infobox_rulers) else infobox_rulers
