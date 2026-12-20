import { useEffect, useState } from "react";
import { TrendingUp, TrendingDown, Minus, Loader2, BarChart3 } from "lucide-react";
import { OpsEmptyState } from "./OpsUi";
import { readKpis, type KpiCategory, type KpiOverviewEntry } from "../../api/operations";

/* ------------------------------------------------------------------ */
/* KPI-Kacheln mit Klartext: jede Farbe bekommt ein Wort und einen    */
/* Satz. Schrift und Abstände passen sich der Kachelgröße an          */
/* (Container-Einheiten), daher kein Abschneiden auf Bildschirmen     */
/* verschiedener Größe.                                               */
/* ------------------------------------------------------------------ */

type Tone = "good" | "warning" | "critical" | "neutral";

const TONE_COLOR: Record<Tone, string> = {
  good: "#3fbf79",
  warning: "#e0a43a",
  critical: "#ef6a6a",
  neutral: "#64748b",
};

/** Status aus der Auswertung in eine Ampel-Gruppe und einen Klartext übersetzen. */
function statusInfo(status: string, isGerman: boolean): { tone: Tone; word: string; sentence: string } {
  switch (status) {
    case "good":
      return { tone: "good", word: isGerman ? "Im Ziel" : "On target", sentence: isGerman ? "Alles in Ordnung." : "All good." };
    case "warning":
      return { tone: "warning", word: isGerman ? "Beobachten" : "Watch", sentence: isGerman ? "Der Wert ist in den gelben Bereich gerutscht." : "The value has moved into the yellow range." };
    case "critical":
      return { tone: "critical", word: isGerman ? "Handeln" : "Act", sentence: isGerman ? "Der Wert ist im roten Bereich. Bitte jetzt prüfen." : "The value is in the red range. Please check now." };
    case "no_data":
      return { tone: "neutral", word: isGerman ? "Noch kein Wert" : "No value yet", sentence: isGerman ? "Für diesen Zeitraum wurde noch nichts erfasst." : "Nothing has been recorded for this period yet." };
    default:
      return { tone: "neutral", word: isGerman ? "Nur Anzeige" : "Info only", sentence: isGerman ? "Diese Kennzahl wird nur angezeigt, nicht bewertet." : "This KPI is only shown, not rated." };
  }
}

function formatValue(entry: KpiOverviewEntry): string {
  const value = entry.currentPeriod?.value;
  if (value == null) return "–";
  const decimals = entry.kpi.decimals ?? 1;
  const formatted = Number(value).toFixed(decimals);
  const unit = entry.kpi.unit === "percent" ? "%" : entry.kpi.unit === "custom" ? ` ${entry.kpi.unitLabel || ""}` : entry.kpi.unit === "minutes" ? " Min." : ` ${entry.kpi.unit}`;
  return `${formatted}${unit}`;
}

function targetText(entry: KpiOverviewEntry, isGerman: boolean): string | null {
  const target = entry.kpi.targetValue;
  if (target == null) return null;
  const suffix = entry.kpi.unit === "percent" ? " %" : "";
  return `${isGerman ? "Ziel" : "Target"}: ${target}${suffix}`;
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
  if (entries.length === 0) return <OpsEmptyState icon={BarChart3} message={isGerman ? "Noch keine Kennzahlen in dieser Kategorie. Lege sie unter Einstellungen → KPIs an." : "No KPIs in this category yet. Create them under Settings → KPIs."} />;

  // Kacheln füllen die verfügbare Breite automatisch: schmal = wenige Spalten, breit = viele.
  const minTile = compact ? 200 : 260;
  return (
    <div className="space-y-3">
      <Legend isGerman={isGerman} />
      <div className="grid gap-3 sm:gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minTile}px), 1fr))` }}>
        {entries.map((entry) => {
          const info = statusInfo(entry.status, isGerman);
          const color = TONE_COLOR[info.tone];
          const hasValue = entry.currentPeriod?.value != null;
          const target = targetText(entry, isGerman);
          return (
            <div
              key={entry.kpi.id}
              className="relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-white/[0.03] to-transparent p-4 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)] [container-type:inline-size] sm:p-5"
              style={{ borderTop: `3px solid ${color}` }}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 text-[clamp(0.8rem,5cqi,1.05rem)] font-semibold text-foreground" style={{ overflowWrap: "anywhere" }}>
                  {entry.kpi.name}
                </span>
              </div>

              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-bold tabular-nums tracking-tight text-foreground text-[clamp(1.6rem,15cqi,3.5rem)] leading-none">
                  {formatValue(entry)}
                </span>
                {entry.trend && (
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/[0.05]"
                    title={isGerman ? "Veränderung gegenüber der letzten Periode" : "Change compared with the last period"}>
                    {entry.trend.direction === "up" ? <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                      : entry.trend.direction === "down" ? <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
                        : <Minus className="h-3.5 w-3.5 text-muted-foreground" />}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="rounded-full px-2.5 py-1 text-[clamp(0.7rem,3.5cqi,0.9rem)] font-bold uppercase tracking-[0.06em]"
                  style={{ color, background: `${color}22`, border: `1px solid ${color}88` }}>
                  {info.word}
                </span>
                {target && <span className="text-[clamp(0.7rem,3.5cqi,0.9rem)] text-muted-foreground">{target}</span>}
              </div>

              <p className="mt-2 text-[clamp(0.75rem,4cqi,0.95rem)] leading-snug text-muted-foreground">
                {hasValue ? info.sentence : statusInfo("no_data", isGerman).sentence}
              </p>

              {entry.kpi.description && !compact && (
                <p className="mt-2 text-[clamp(0.7rem,3.5cqi,0.85rem)] text-muted-foreground/80">{entry.kpi.description}</p>
              )}

              {entry.stale && (
                <p className="mt-2 text-[clamp(0.7rem,3.5cqi,0.85rem)] font-semibold text-amber-400">
                  {isGerman ? "Achtung: Der Wert ist veraltet und sollte aktualisiert werden." : "Note: this value is outdated and should be updated."}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Erklärt die Farben, damit niemand raten muss. */
function Legend({ isGerman }: { isGerman: boolean }) {
  const items: Array<{ tone: Tone; text: string }> = [
    { tone: "good", text: isGerman ? "Grün: im Ziel" : "Green: on target" },
    { tone: "warning", text: isGerman ? "Gelb: beobachten" : "Yellow: watch" },
    { tone: "critical", text: isGerman ? "Rot: handeln" : "Red: act" },
    { tone: "neutral", text: isGerman ? "Grau: kein Wert oder nur Anzeige" : "Grey: no value or info only" },
  ];
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
      {items.map((item) => (
        <span key={item.tone} className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: TONE_COLOR[item.tone] }} />
          {item.text}
        </span>
      ))}
    </div>
  );
}
