export const DAILY_SHOT_LIMIT = 10;

const DAY_MS = 86_400_000;
const EARLIEST_TIME_ZONE_MS = -12 * 3_600_000;
const LATEST_TIME_ZONE_MS = 14 * 3_600_000;
const EPOCH = Date.UTC(2026, 0, 1);
const FIRST_EXPERT_DAY = "2026-12-31";
const DAILY_DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function localDay(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function previousDay(day: string) {
  return utcDay(new Date(Date.parse(day) - DAY_MS));
}

export function formatDailyDay(day: string) {
  return DAILY_DATE_FORMAT.format(Date.parse(day));
}

export function latestDailyDay(now = new Date()) {
  return utcDay(new Date(now.getTime() + LATEST_TIME_ZONE_MS));
}

export function isDailyDay(day: unknown, latestDay = latestDailyDay()): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day > latestDay) return false;
  const timestamp = Date.parse(day);
  return timestamp >= EPOCH && utcDay(new Date(timestamp)) === day;
}

export function isDailySummaryDay(day: unknown, now = new Date()): day is string {
  const earliestLocalDay = utcDay(new Date(now.getTime() + EARLIEST_TIME_ZONE_MS));
  return isDailyDay(day, previousDay(latestDailyDay(now))) && day >= previousDay(earliestLocalDay);
}

export function dailySeed(day: string) {
  const dayIndex = (Date.parse(day) - EPOCH) / DAY_MS;
  return Math.imul(dayIndex + 1, 0x9e3779b9) >>> 0;
}

export function dailyModeId(day: string) {
  return day < FIRST_EXPERT_DAY ? "normal" : "expert";
}
