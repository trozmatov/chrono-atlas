"""Astronomical Julian Day Number (JDN) historical calendar engine.

Supports historical dates from 3000 BCE (-3000) to 2100 CE (2100) with no Year 0
in human historical representation (-1 = 1 BCE, +1 = 1 CE).
"""
from __future__ import annotations

from dataclasses import dataclass


MIN_HISTORICAL_YEAR = -3000
MAX_HISTORICAL_YEAR = 2026


@dataclass(frozen=True)
class HistoricalDate:
    """Historical date without year zero (negative = BCE, positive = CE)."""

    year: int
    month: int = 1
    day: int = 1

    def __post_init__(self) -> None:
        if self.year == 0:
            raise ValueError("Historical calendar has no year 0 (use -1 for 1 BCE, 1 for 1 CE).")
        if not (1 <= self.month <= 12):
            raise ValueError(f"Month out of range: {self.month}")
        if not (1 <= self.day <= 31):
            raise ValueError(f"Day out of range: {self.day}")

    @property
    def astronomical_year(self) -> int:
        return self.year + 1 if self.year < 0 else self.year

    def to_jdn(self) -> int:
        return date_to_jdn(self.year, self.month, self.day)

    def format_label(self, lang: str = "uz", precision: str = "year") -> str:
        is_bce = self.year < 0
        abs_year = abs(self.year)

        uz_months = [
            "yanvar", "fevral", "mart", "aprel", "may", "iyun",
            "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
        ]
        en_months = [
            "Jan", "Feb", "Mar", "Apr", "May", "Jun",
            "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
        ]

        if lang == "uz":
            year_str = f"mil. avv. {abs_year}-yil" if is_bce else f"{abs_year}-yil"
            if precision == "month":
                return f"{year_str}, {uz_months[self.month - 1]}"
            if precision == "day":
                return f"{year_str}, {self.day}-{uz_months[self.month - 1]}"
            return year_str

        era = "BCE" if is_bce else "CE"
        if precision == "month":
            return f"{en_months[self.month - 1]} {abs_year} {era}"
        if precision == "day":
            return f"{self.day} {en_months[self.month - 1]} {abs_year} {era}"
        return f"{abs_year} {era}"


def date_to_jdn(year: int, month: int = 1, day: int = 1) -> int:
    """Convert historical year (no 0: -1 = 1 BCE), month, day to integer JDN."""
    if year == 0:
        raise ValueError("Historical year cannot be 0.")
    astro_year = year + 1 if year < 0 else year
    a = (14 - month) // 12
    y = astro_year + 4800 - a
    m = month + 12 * a - 3
    return (
        day
        + (153 * m + 2) // 5
        + 365 * y
        + y // 4
        - y // 100
        + y // 400
        - 32045
    )


def year_end_to_jdn(year: int) -> int:
    """Return JDN for Dec 31 of a historical year."""
    return date_to_jdn(year, 12, 31)


def jdn_to_date(jdn: int) -> HistoricalDate:
    """Convert integer JDN back to a HistoricalDate."""
    a = jdn + 32044
    b = (4 * a + 3) // 146097
    c = a - (146097 * b) // 4
    d = (4 * c + 3) // 1461
    e = c - (1461 * d) // 4
    m = (5 * e + 2) // 153

    day = e - (153 * m + 2) // 5 + 1
    month = m + 3 - 12 * (m // 10)
    astro_year = 100 * b + d - 4800 + (m // 10)
    hist_year = astro_year - 1 if astro_year <= 0 else astro_year
    return HistoricalDate(year=hist_year, month=month, day=day)
