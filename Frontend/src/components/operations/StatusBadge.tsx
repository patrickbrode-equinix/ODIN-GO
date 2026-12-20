import type { KpiStatus, Priority } from "../../api/operations";
import { OpsChip } from "./OpsUi";

/* ———————————————————————————————— */
/* Shared status/priority chips.                    */
/* Color is never the only signal — every chip       */
/* carries a text label too (green/yellow/red/gray). */
/* ———————————————————————————————— */

const KPI_STATUS_TONE: Record<KpiStatus, { tone: "good" | "warning" | "critical" | "neutral"; label: { de: string; en: string } }> = {
  good: { tone: "good", label: { de: "Im Ziel", en: "On target" } },
  warning: { tone: "warning", label: { de: "Warnung", en: "Warning" } },
  critical: { tone: "critical", label: { de: "Kritisch", en: "Critical" } },
  no_data: { tone: "neutral", label: { de: "Keine Daten", en: "No data" } },
  not_evaluated: { tone: "neutral", label: { de: "Nicht bewertet", en: "Not evaluated" } },
};

export function KpiStatusBadge({ status, isGerman }: { status: KpiStatus; isGerman: boolean }) {
  const s = KPI_STATUS_TONE[status];
  return <OpsChip tone={s.tone}>{isGerman ? s.label.de : s.label.en}</OpsChip>;
}

const PRIORITY_TONE: Record<Priority, "neutral" | "warning" | "critical"> = {
  normal: "neutral",
  high: "warning",
  critical: "critical",
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <OpsChip tone={PRIORITY_TONE[priority]} className="capitalize">{priority}</OpsChip>;
}

export function OverdueBadge({ isGerman }: { isGerman: boolean }) {
  return <OpsChip tone="warning">{isGerman ? "Überfällig" : "Overdue"}</OpsChip>;
}
