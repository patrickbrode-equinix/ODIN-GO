import { readablePlanText } from "../../utils/planText";
import { AlertTriangle, CheckCircle2, CircleDot, XCircle } from "lucide-react";

export interface PlanSummary { status: "valid" | "unsolved"; fulfilled: string[]; openGoals: string[]; critical: string[]; unsolved: string[] }

/** The four lists after every plan creation: met, partly met, critical, unsolvable. */
export function PlanSummaryReport({ summary, isGerman, title, note }: { summary: PlanSummary; isGerman: boolean; title?: string; note?: string }) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const valid = summary.status !== "unsolved";
  const lists = [
    { key: "unsolved", icon: XCircle, tone: "text-red-600 dark:text-red-400", label: t("Nicht lösbare Pflichtvorgaben", "Unsolvable mandatory requirements"), items: summary.unsolved, none: t("Keine", "None") },
    { key: "critical", icon: AlertTriangle, tone: "text-amber-600 dark:text-amber-400", label: t("Kritische Konflikte", "Critical conflicts"), items: summary.critical, none: t("Keine", "None") },
    { key: "open", icon: CircleDot, tone: "text-muted-foreground", label: t("Nicht vollständig erreichte Ziele", "Goals not fully met"), items: summary.openGoals, none: t("Alle Ziele erreicht", "All goals met") },
    { key: "fulfilled", icon: CheckCircle2, tone: "text-emerald-600 dark:text-emerald-400", label: t("Erfüllte Vorgaben", "Requirements met"), items: summary.fulfilled, none: "–" },
  ];
  return (
    <section aria-label={title || t("Bericht zur Planerstellung", "Plan report")} className={`min-w-0 rounded-lg border p-4 ${valid ? "border-border" : "border-red-500/60 bg-red-500/5"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-foreground">{title || t("Bericht zur Planerstellung", "Plan report")}</h3>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium text-foreground ${valid ? "border-emerald-500/50 bg-emerald-500/10" : "border-red-500/60 bg-red-500/10"}`}>{valid ? t("alle Pflichtvorgaben erfüllt", "all mandatory requirements met") : t("kein gültiger Plan", "not a valid plan")}</span>
      </div>
      {!valid ? <p className="mt-1 text-sm text-foreground">{t("Mindestens eine verbindliche Vorgabe ist nicht erfüllt. Der Plan muss angepasst werden oder braucht beim Aktivieren eine ausdrückliche Bestätigung.", "At least one binding requirement is not met. The plan must be adjusted or needs an explicit confirmation when it is activated.")}</p> : null}
      {note ? <p className="mt-1 text-[13px] text-muted-foreground">{note}</p> : null}
      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-3">
        {lists.map(({ key, icon: Icon, tone, label, items, none }) => (
          <details key={key} open={items.length > 0 && items.length <= 12} className="min-w-0 rounded-lg border border-border bg-background/60 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-foreground"><Icon className={`mx-1.5 inline h-4 w-4 align-[-3px] ${tone}`} />{label} ({items.length})</summary>
            {items.length === 0 ? <p className="mt-1.5 text-sm text-muted-foreground">{none}</p> : <ul className="mt-1.5 max-h-80 list-disc space-y-1 overflow-y-auto pl-5 text-[13px] leading-5 text-foreground">{items.map((item, index) => <li key={index} className="break-words">{readablePlanText(item, isGerman)}</li>)}</ul>}
          </details>
        ))}
      </div>
    </section>
  );
}
