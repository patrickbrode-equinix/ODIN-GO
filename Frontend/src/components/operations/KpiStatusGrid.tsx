import { useEffect, useState } from "react";
import { TrendingUp, TrendingDown, Minus, Loader2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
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

  return (
    <div className={`grid gap-3 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"}`}>
      {entries.map((entry) => (
        <EnterpriseCard key={entry.kpi.id} className="gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">{entry.kpi.shortLabel || entry.kpi.name}</span>
            <KpiStatusBadge status={entry.status} isGerman={isGerman} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold tabular-nums text-foreground">{formatValue(entry)}</span>
            {entry.trend && (
              entry.trend.direction === "up" ? <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                : entry.trend.direction === "down" ? <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
                  : <Minus className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </div>
          {!compact && entry.kpi.targetValue != null && (
            <span className="text-[11px] text-muted-foreground">{isGerman ? "Ziel" : "Target"}: {entry.kpi.targetValue}{entry.kpi.unit === "percent" ? "%" : ""}</span>
          )}
          {entry.stale && <span className="text-[10px] text-amber-400">{isGerman ? "Daten veraltet" : "Data is stale"}</span>}
        </EnterpriseCard>
      ))}
    </div>
  );
}
