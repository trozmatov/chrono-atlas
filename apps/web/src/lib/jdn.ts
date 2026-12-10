export type Language = "uz" | "en";
export type DatePrecision = "year" | "month" | "day" | "circa";

export interface HistoricalDateParts {
  year: number; // Negative = BCE (-1 is 1 BCE, -3000 is 3000 BCE), Positive = CE (no year 0)
  month: number; // 1..12
  day: number; // 1..31
}

export const MIN_HISTORICAL_YEAR = -3000;
export const MAX_HISTORICAL_YEAR = 2026;

const UZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
];

const EN_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Normalize a continuous slider integer where 0 might occur by snapping 0 -> 1 or -1.
 */
export function normalizeHistoricalYear(rawYear: number): number {
  const rounded = Math.round(rawYear);
  if (rounded === 0) return 1;
  return Math.max(MIN_HISTORICAL_YEAR, Math.min(MAX_HISTORICAL_YEAR, rounded));
}

/**
 * Convert historical date (no year 0) to integer Julian Day Number (JDN).
 * Matches Python `date_to_jdn` bit-for-bit.
 */
export function dateToJdn(year: number, month = 1, day = 1): number {
  const safeYear = year === 0 ? 1 : year;
  const astroYear = safeYear < 0 ? safeYear + 1 : safeYear;
  const a = Math.floor((14 - month) / 12);
  const y = astroYear + 4800 - a;
  const m = month + 12 * a - 3;

  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/**
 * Convert integer JDN back to historical year, month, day (no year 0).
 */
export function jdnToDate(jdn: number): HistoricalDateParts {
  const a = Math.round(jdn) + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);

  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const astroYear = 100 * b + d - 4800 + Math.floor(m / 10);
  const year = astroYear <= 0 ? astroYear - 1 : astroYear;

  return { year, month, day };
}

export function formatJdnLabel(
  jdn: number,
  lang: Language = "uz",
  precision: DatePrecision = "year"
): string {
  const { year, month, day } = jdnToDate(jdn);
  const isBce = year < 0;
  const absYear = Math.abs(year);

  if (lang === "uz") {
    const prefix = precision === "circa" ? "taxm. " : "";
    const yearStr = isBce ? `${prefix}mil. avv. ${absYear}-yil` : `${prefix}${absYear}-yil`;
    if (precision === "month") {
      return `${yearStr}, ${UZ_MONTHS[month - 1]}`;
    }
    if (precision === "day") {
      return `${yearStr}, ${day}-${UZ_MONTHS[month - 1]}`;
    }
    return yearStr;
  }

  const prefix = precision === "circa" ? "c. " : "";
  const era = isBce ? "BCE" : "CE";
  if (precision === "month") {
    return `${prefix}${EN_MONTHS[month - 1]} ${absYear} ${era}`;
  }
  if (precision === "day") {
    return `${prefix}${day} ${EN_MONTHS[month - 1]} ${absYear} ${era}`;
  }
  return `${prefix}${absYear} ${era}`;
}

export const MIN_JDN = dateToJdn(MIN_HISTORICAL_YEAR, 1, 1);
export const MAX_JDN = dateToJdn(MAX_HISTORICAL_YEAR, 12, 31);

export interface HistoricalEpoch {
  id: string;
  name_uz: string;
  name_en: string;
  startYear: number;
  endYear: number;
}

export const HISTORICAL_EPOCHS: HistoricalEpoch[] = [
  { id: "bronze", name_uz: "Qadimgi Sharq va Bronza davri", name_en: "Bronze Age & Early Antiquity", startYear: -3000, endYear: -1200 },
  { id: "classical", name_uz: "Antik davr va Klassik imperiyalar", name_en: "Iron Age & Classical Antiquity", startYear: -1200, endYear: 500 },
  { id: "medieval", name_uz: "O'rta asrlar", name_en: "Middle Ages", startYear: 500, endYear: 1500 },
  { id: "early_modern", name_uz: "Yangi davr", name_en: "Early Modern Era", startYear: 1500, endYear: 1914 },
  { id: "contemporary", name_uz: "Eng yangi davr", name_en: "Contemporary Era", startYear: 1914, endYear: 2026 },
];
