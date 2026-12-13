export const DEMO_MIN_YEAR = 1300;
export const DEMO_MAX_YEAR = 1750;
export const DEMO_GLOBE_YEAR = 1402;
export const DEMO_ALLOWED_QUIZ_REGIONS: readonly string[] = ["uzbekistan", "europe"];
export const DEMO_QUIZ_QUESTION_LIMIT = 5;

export function isYearAllowedInDemo(year: number): boolean {
  return year >= DEMO_MIN_YEAR && year <= DEMO_MAX_YEAR;
}

export const PRO_CONTACT = {
  telegramHandle: "@chronoatlas_admin",
  telegramUrl: "https://t.me/chronoatlas_admin",
  phone: "+998 90 123 45 67",
  email: "info@tarixiy-xarita.uz",
  channelHandle: "@chronoatlas_uz",
  channelUrl: "https://t.me/chronoatlas_uz",
};
