export const DAILY_MODE_ID = "normal";
export const DAILY_SHOT_LIMIT = 10;

const DAY_MS = 86_400_000;
const EPOCH = Date.UTC(2026, 0, 1);

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function previousUtcDay(day: string) {
  return utcDay(new Date(Date.parse(day) - DAY_MS));
}

export function isDailyDay(day: unknown, today = utcDay()): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return false;
  const timestamp = Date.parse(day);
  return timestamp >= EPOCH && utcDay(new Date(timestamp)) === day;
}

export function dailySeed(day: string) {
  const dayIndex = (Date.parse(day) - EPOCH) / DAY_MS;
  return Math.imul(dayIndex + 1, 0x9e3779b9) >>> 0;
}
