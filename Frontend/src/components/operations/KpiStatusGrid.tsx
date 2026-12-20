import { useEffect, useState } from "react";
import { TrendingUp, TrendingDown, Minus, Loader2 } from "lucide-react";
import { KpiStatusBadge } from "./StatusBadge";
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

  if (entries === null) return <div className="flex items-center justify-center py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">{isGerman ? "Keine KPIs in dieser Kategorie verfügbar." : "No KPIs available in this category."}</p>;

  // Same look as the Statistik tab: glass cards with a status-coloured glow and bar.
  const TONE: Record<string, string> = { good: "#3fbf79", warning: "#e0a43a", critical: "#ef6a6a", no_data: "#64748b", not_evaluated: "#64748b" };
  return (
    <div className={`grid gap-4 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"}`}>
      {entries.map((entry) => {
        const tone = TONE[entry.status] || TONE.not_evaluated;
        const hasValue = entry.currentPeriod?.value != null;
        return (
          <div key={entry.kpi.id} className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.02] p-5">
            <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-25 blur-2xl" style={{ background: tone }} />
            <div className="flex items-start justify-between gap-2">
              <span className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{entry.kpi.shortLabel || entry.kpi.name}</span>
              <KpiStatusBadge status={entry.status} isGerman={isGerman} />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums tracking-tight text-foreground">{formatValue(entry)}</span>
              {entry.trend && (
                entry.trend.direction === "up" ? <TrendingUp className="h-4 w-4 text-emerald-400" />
                  : entry.trend.direction === "down" ? <TrendingDown className="h-4 w-4 text-rose-400" />
                    : <Minus className="h-4 w-4 text-muted-foreground" />
              )}
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: hasValue ? "100%" : "0%", background: tone }} />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{!compact && entry.kpi.targetValue != null ? `${isGerman ? "Ziel" : "Target"}: ${entry.kpi.targetValue}${entry.kpi.unit === "percent" ? "%" : ""}` : ""}</span>
              {entry.stale && <span className="font-semibold text-amber-400">{isGerman ? "Daten veraltet" : "Data is stale"}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
