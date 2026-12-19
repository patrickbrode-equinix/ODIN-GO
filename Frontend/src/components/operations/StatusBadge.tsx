import type { KpiStatus, Priority } from "../../api/operations";

/* ———————————————————————————————— */
/* Shared status/priority pills.                    */
/* Color is never the only signal — every badge      */
/* carries a text label too (green/yellow/red/gray). */
/* ———————————————————————————————— */

const KPI_STATUS_STYLE: Record<KpiStatus, { label: { de: string; en: string }; className: string }> = {
  good: { label: { de: "Im Ziel", en: "On target" }, className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  warning: { label: { de: "Warnung", en: "Warning" }, className: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  critical: { label: { de: "Kritisch", en: "Critical" }, className: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
  no_data: { label: { de: "Keine Daten", en: "No data" }, className: "border-border/40 bg-background/80 text-muted-foreground" },
  not_evaluated: { label: { de: "Nicht bewertet", en: "Not evaluated" }, className: "border-border/40 bg-background/80 text-muted-foreground" },
};

export function KpiStatusBadge({ status, isGerman }: { status: KpiStatus; isGerman: boolean }) {
  const s = KPI_STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${s.className}`}>
      {isGerman ? s.label.de : s.label.en}
    </span>
  );
}

const PRIORITY_STYLE: Record<Priority, string> = {
  normal: "border-border/40 bg-background/80 text-muted-foreground",
  high: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  critical: "border-rose-500/40 bg-rose-500/10 text-rose-300",
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold capitalize ${PRIORITY_STYLE[priority]}`}>
      {priority}
    </span>
  );
}

export function OverdueBadge({ isGerman }: { isGerman: boolean }) {
  return (
    <span className="inline-flex items-center rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
      {isGerman ? "Überfällig" : "Overdue"}
    </span>
  );
}
