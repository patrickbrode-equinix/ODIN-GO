import type { KpiDefinition, KpiValue } from "../../api/operations";
import { num } from "./opsModel";

/* Pure helpers of the value entry, so they can be tested without a browser. */

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(year, number - 1 + by, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Values are entered when a month is over, so the last finished month is the natural start. */
export const defaultEntryMonth = (now = new Date()) => shiftMonth(monthOf(now), -1);

export function monthBounds(month: string): { periodStart: string; periodEnd: string } {
  const [year, number] = month.split("-").map(Number);
  return { periodStart: `${month}-01`, periodEnd: `${month}-${String(new Date(year, number, 0).getDate()).padStart(2, "0")}` };
}

/** "1.234,5" and "1234.5" both mean 1234.5. NaN = not a number, null = empty. */
export function parseNumber(text: string): number | null {
  const plain = text.trim().replace(/\s/g, "");
  if (!plain) return null;
  const normal = plain.includes(",") ? plain.replace(/\./g, "").replace(",", ".") : plain;
  return /^-?\d*\.?\d+$/.test(normal) ? Number(normal) : NaN;
}

export function toText(value: unknown, isGerman: boolean): string {
  const parsed = num(value);
  return parsed === null ? "" : isGerman ? String(parsed).replace(".", ",") : String(parsed);
}

export interface EntryRow { value: string; done: string; total: string; comment: string }

/** What is stored for a KPI in a month: a waiting draft wins over the published value. */
export function storedFor(values: KpiValue[], kpiId: number) {
  const mine = values.filter((value) => value.kpiId === kpiId);
  const draft = mine.find((value) => value.status === "draft") || null;
  const published = mine.find((value) => value.status === "published") || null;
  return { draft, published, current: draft || published };
}

export function toRow(stored: KpiValue | null, isGerman: boolean): EntryRow {
  return { value: toText(stored?.value, isGerman), done: toText(stored?.numerator, isGerman), total: toText(stored?.denominator, isGerman), comment: stored?.comment || "" };
}

export const sameRow = (a: EntryRow, b: EntryRow) => a.value.trim() === b.value.trim() && a.done.trim() === b.done.trim() && a.total.trim() === b.total.trim() && a.comment.trim() === b.comment.trim();

/** The number a row stands for: typed directly, or worked out from "45 of 50" for percentages. */
export function rowNumber(row: EntryRow, kpi: Pick<KpiDefinition, "unit">): number | null {
  if (kpi.unit === "percent" && row.done.trim() && row.total.trim()) {
    const done = parseNumber(row.done);
    const total = parseNumber(row.total);
    if (done === null || total === null || Number.isNaN(done) || Number.isNaN(total) || total === 0) return NaN;
    return (done / total) * 100;
  }
  return parseNumber(row.value);
}
