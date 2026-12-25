/* ------------------------------------------------ */
/* A task that is due today is not late yet: it is    */
/* overdue from the following day on. Dates are       */
/* compared as calendar days in the operational       */
/* timezone, never as instants.                       */
/* ------------------------------------------------ */

import { dateKeyInTimeZone } from "./shiftWindow.js";

function dayKey(value, timeZone) {
  // DATE columns arrive as Date (local midnight) or as "YYYY-MM-DD".
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const utcMidnight = value.getUTCHours() === 0 && value.getUTCMinutes() === 0;
    if (utcMidnight) return value.toISOString().slice(0, 10);
    const pad = (n) => String(n).padStart(2, "0");
    if (value.getHours() === 0 && value.getMinutes() === 0) return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
    return dateKeyInTimeZone(value, timeZone);
  }
  return null;
}

const FINISHED = new Set(["completed", "cancelled"]);

export function isActionOverdue(action, now = new Date(), timeZone = "Europe/Berlin") {
  if (!action?.dueDate || FINISHED.has(action.status)) return false;
  const due = dayKey(action.dueDate, timeZone);
  return Boolean(due) && due < dateKeyInTimeZone(now, timeZone);
}
