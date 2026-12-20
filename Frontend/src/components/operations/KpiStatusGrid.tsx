import { useEffect, useState } from "react";
import { TrendingUp, TrendingDown, Minus, Loader2, BarChart3 } from "lucide-react";
import { KpiStatusBadge } from "./StatusBadge";
import { OpsEmptyState } from "./OpsUi";
import { readKpis, type KpiCategory, type KpiOverviewEntry } from "../../api/operations";

function formatValue(entry: KpiOverviewEntry): string {
  const value = entry.currentPeriod?.value;
  if (value == null) return "–";
  const decimals = entry.kpi.decimals ?? 1;
  const formatted = Number(value).toFixed(decimals);
  const unit = entry.kpi.unit === "percent" ? "%" : entry.kpi.unit === "custom" ? ` ${entry.kpi.unitLabel || ""}` : ` ${entry.kpi.unit}`;
  return `${formatted}${unit}`;
}

export default function KpiStatusGrid({ surface, category, isGerman, compact }: { surface: "extension" | "web"; category: KpiCategory; isGerman: boolean; compact: boolean }) {
  const [entries, setEntries] = useState<KpiOverviewEntry[] | null>(null);

  useEffect(() => {
    let active = true;
    setEntries(null);
    readKpis(surface, category).then((rows) => { if (active) setEntries(rows); });
    return () => { active = false; };
  }, [surface, category]);

  if (entries === null) return <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (entries.length === 0) return <OpsEmptyState icon={BarChart3} message={isGerman ? "Keine KPIs in dieser Kategorie verfügbar." : "No KPIs available in this category."} />;

  // Same look as the Statistik tab: glass tiles with a status-coloured glow and bar.
  const TONE: Record<string, string> = { good: "#3fbf79", warning: "#e0a43a", critical: "#ef6a6a", no_data: "#64748b", not_evaluated: "#64748b" };
  return (
    <div className={`grid gap-3 sm:gap-4 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"}`}>
      {entries.map((entry) => {
        const tone = TONE[entry.status] || TONE.not_evaluated;
        const hasValue = entry.currentPeriod?.value != null;
        return (
          <div
            key={entry.kpi.id}
            className="group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-white/[0.03] to-transparent p-5 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)] transition duration-300 hover:-translate-y-0.5 hover:border-white/20"
          >
            <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-30 blur-2xl transition duration-500 group-hover:opacity-50" style={{ background: tone }} />
            <div className="relative flex items-start justify-between gap-2">
              <span className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{entry.kpi.shortLabel || entry.kpi.name}</span>
              <KpiStatusBadge status={entry.status} isGerman={isGerman} />
            </div>
            <div className="relative mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums tracking-tight text-foreground sm:text-4xl">{formatValue(entry)}</span>
              {entry.trend && (
                <span className="grid h-6 w-6 place-items-center rounded-full bg-white/[0.05]">
                  {entry.trend.direction === "up" ? <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                    : entry.trend.direction === "down" ? <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
                      : <Minus className="h-3.5 w-3.5 text-muted-foreground" />}
                </span>
              )}
            </div>
            <div className="relative mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: hasValue ? "100%" : "0%", background: `linear-gradient(90deg, ${tone}55, ${tone})` }} />
            </div>
            <div className="relative mt-2.5 flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
              <span>{!compact && entry.kpi.targetValue != null ? `${isGerman ? "Ziel" : "Target"}: ${entry.kpi.targetValue}${entry.kpi.unit === "percent" ? "%" : ""}` : ""}</span>
              {entry.stale && <span className="font-semibold text-amber-400">{isGerman ? "Daten veraltet" : "Data is stale"}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
