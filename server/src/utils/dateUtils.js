/**
 * Date and Time utilities for MyJourney
 * Primary display timezone: Asia/Kolkata (+05:30)
 */

const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Validates a YYYY-MM-DD calendar date string (rejects invalid dates like 2026-02-31, allows leap days like 2028-02-29).
 */
export const isValidDateString = (dateStr) => {
  if (typeof dateStr !== 'string') return false;
  const match = DATE_REGEX.exec(dateStr.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
};

/**
 * Returns today's date string (YYYY-MM-DD) in Asia/Kolkata timezone.
 */
export const getTodayIST = () => {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
};

/**
 * Returns calendar components for a YYYY-MM-DD date string.
 * month: 1..12, day: 1..31, dayOfWeek: 0 (Sun) .. 6 (Sat)
 */
export const getISTDateParts = (dateStr) => {
  if (!isValidDateString(dateStr)) {
    throw new Error('Invalid date format. Expected valid YYYY-MM-DD');
  }
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const utcMidday = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return {
    year,
    month,
    day,
    dayOfWeek: utcMidday.getUTCDay()
  };
};

/**
 * Adds `days` to a YYYY-MM-DD string and returns a new YYYY-MM-DD string.
 */
export const addDaysToDateString = (dateStr, days) => {
  const { year, month, day } = getISTDateParts(dateStr);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Builds a UTC Date representing a wall-clock HH:mm time in Asia/Kolkata on YYYY-MM-DD.
 */
export const buildISTDateTime = (dateStr, timeHHMM) => {
  if (!isValidDateString(dateStr)) {
    throw new Error('Invalid date format. Expected valid YYYY-MM-DD');
  }
  const match = TIME_REGEX.exec(String(timeHHMM || '').trim());
  if (!match) {
    throw new Error('Invalid time format. Expected HH:mm (24-hour)');
  }
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0) - IST_OFFSET_MS);
};

/**
 * Returns UTC Date range (start and end) for a given YYYY-MM-DD date in Asia/Kolkata timezone.
 * India Standard Time is UTC+5:30 (no DST).
 * 00:00:00 IST on YYYY-MM-DD corresponds to prev day 18:30:00 UTC.
 * 23:59:59.999 IST corresponds to YYYY-MM-DD 18:29:59.999 UTC.
 */
export const getDayRangeInAsiaKolkata = (dateStr) => {
  if (!isValidDateString(dateStr)) {
    throw new Error('Invalid date format. Expected valid YYYY-MM-DD');
  }
  const [year, month, day] = dateStr.trim().split('-').map(Number);

  // Start of day in IST (00:00:00.000)
  const startOfDayUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const startOfDay = new Date(startOfDayUtcMs);

  // End of day in IST (23:59:59.999)
  const endOfDayUtcMs = Date.UTC(year, month - 1, day, 23, 59, 59, 999) - IST_OFFSET_MS;
  const endOfDay = new Date(endOfDayUtcMs);

  return { startOfDay, endOfDay };
};

/**
 * Calculates human-readable duration between departure and arrival
 */
export const calculateDuration = (departureAt, arrivalAt) => {
  const diffMs = new Date(arrivalAt).getTime() - new Date(departureAt).getTime();
  if (diffMs <= 0) return '0h 0m';

  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
};
