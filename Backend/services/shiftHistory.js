/* ------------------------------------------------ */
/* SHIFT CHANGE LOG – READING                       */
/* Which shift was changed, by whom and when.       */
/* ------------------------------------------------ */

import db from "../db.js";
import { NEWEST_FIRST, pageOf } from "../lib/logQuery.js";

const isoDay = (year, monthIndex) => new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 10);

/**
 * year + month: shifts of one calendar month (the day of the shift).
 * start / end:  moment of the change.
 * source:       e.g. MANUAL_SHIFT_CHANGE for changes made by hand.
 */
export function buildShiftHistoryQuery({ year, month, employee_name: employeeName, source, start, end, limit, offset } = {}) {
  const conditions = [];
  const params = [];
  const add = (condition, value) => {
    params.push(value);
    conditions.push(`${condition} $${params.length}`);
  };

  if (Number(year) && Number(month)) {
    add("date >=", isoDay(Number(year), Number(month) - 1));
    add("date <", isoDay(Number(year), Number(month)));
  }
  if (employeeName) add("employee_name =", employeeName);
  if (source) add("source =", source);
  if (start) add("created_at >=", start);
  if (end) add("created_at <=", end);

  const where = conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "";
  const page = pageOf({ limit, offset }, { fallback: 100, max: 500 });
  params.push(page.limit, page.offset);
  return {
    sql: `SELECT * FROM shift_change_log${where} ${NEWEST_FIRST} LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  };
}

export async function queryShiftHistory(filter) {
  const { sql, params } = buildShiftHistoryQuery(filter);
  const { rows } = await db.query(sql, params);
  return rows;
}
