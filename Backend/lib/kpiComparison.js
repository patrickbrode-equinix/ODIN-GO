/* ------------------------------------------------ */
/* KPI comparison helpers (pure, no I/O)             */
/*  - a range (year / quarter) is aggregated from    */
/*    the published values inside it                 */
/*  - ratio KPIs: sum(numerator) / sum(denominator)  */
/*  - all other KPIs: plain average of the values    */
/* ------------------------------------------------ */

const REPORTING_TO_PERIOD_TYPE = {
  daily: "day",
  weekly: "week",
  monthly: "month",
  quarterly: "quarter",
  custom: "custom",
};

/** Value rows of a KPI are stored per period_type; the KPI's reporting interval says which one to use. */
export function periodTypeForReportingInterval(reportingInterval) {
  return REPORTING_TO_PERIOD_TYPE[reportingInterval] ?? null;
}

export function aggregateKpiValues(rows) {
  const usable = rows.filter((row) => row.value != null || (row.numerator != null && row.denominator != null));
  if (usable.length === 0) return { value: null, count: 0, method: null };

  const ratioRows = usable.filter((row) => row.numerator != null && row.denominator != null);
  if (ratioRows.length === usable.length) {
    const numerator = ratioRows.reduce((sum, row) => sum + Number(row.numerator), 0);
    const denominator = ratioRows.reduce((sum, row) => sum + Number(row.denominator), 0);
    if (denominator > 0) return { value: numerator / denominator, count: usable.length, method: "ratio" };
  }

  const values = usable.map((row) => (row.value != null ? Number(row.value) : Number(row.numerator) / Number(row.denominator)));
  const average = values.reduce((sum, v) => sum + v, 0) / values.length;
  return { value: average, count: usable.length, method: "average" };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Start and end (inclusive) of a year or a quarter as ISO dates. */
export function periodPresetRange(kind, year, quarter = null) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new Error("Ungültiges Jahr");
  if (kind === "year") return { label: String(y), start: `${y}-01-01`, end: `${y}-12-31` };
  if (kind === "quarter") {
    const q = Number(quarter);
    if (![1, 2, 3, 4].includes(q)) throw new Error("Ungültiges Quartal");
    const startMonth = (q - 1) * 3 + 1;
    const lastDay = new Date(Date.UTC(y, startMonth + 2, 0)).getUTCDate();
    const endMonth = String(startMonth + 2).padStart(2, "0");
    return {
      label: `Q${q} ${y}`,
      start: `${y}-${String(startMonth).padStart(2, "0")}-01`,
      end: `${y}-${endMonth}-${String(lastDay).padStart(2, "0")}`,
    };
  }
  throw new Error("Unbekannter Zeitraumtyp");
}

/** Validates a comparison body. Returns { ok, error?, value? } with the normalized fields. */
export function validateKpiComparisonInput(input) {
  const name = String(input?.name ?? "").trim();
  if (!name) return { ok: false, error: "Name ist erforderlich" };
  if (name.length > 120) return { ok: false, error: "Name ist zu lang (max. 120 Zeichen)" };
  const periods = {};
  for (const key of ["A", "B"]) {
    const label = String(input?.[`label${key}`] ?? "").trim();
    const start = String(input?.[`start${key}`] ?? "");
    const end = String(input?.[`end${key}`] ?? "");
    if (!label) return { ok: false, error: `Bezeichnung für Zeitraum ${key} fehlt` };
    if (!ISO_DATE.test(start) || !ISO_DATE.test(end)) return { ok: false, error: `Zeitraum ${key} hat kein gültiges Datum` };
    if (end < start) return { ok: false, error: `Zeitraum ${key}: Ende liegt vor Beginn` };
    periods[key] = { label: label.slice(0, 60), start, end };
  }
  return {
    ok: true,
    value: {
      name,
      labelA: periods.A.label, startA: periods.A.start, endA: periods.A.end,
      labelB: periods.B.label, startB: periods.B.start, endB: periods.B.end,
    },
  };
}
