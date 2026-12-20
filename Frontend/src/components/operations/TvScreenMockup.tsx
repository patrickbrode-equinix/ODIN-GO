import { activeZoneItems, TV_CATEGORY_LABELS, computeZoneAreas, type TvLayoutNode, type TvZoneNode } from "./tvLayout";

/* ————————————————————————————————————————————————— */
/* Fernseher-Vorschau: zeigt das eingestellte Layout   */
/* in einem Bildschirm-Rahmen, so wie es am TV aussieht. */
/* Rein darstellend, keine Daten, keine Eingabe.         */
/* ————————————————————————————————————————————————— */

export interface TvScreenMockupProps {
  layout: TvLayoutNode;
  statusBar?: { enabled?: boolean; showClock?: boolean; showWeather?: boolean; showStock?: boolean } | null;
  isGerman: boolean;
}

const ZONE_ACCENT = ["#5b8def", "#8b6bd6", "#3fbf79", "#e6b445", "#ef6a6a", "#22c3d6", "#e0a43a"];

export default function TvScreenMockup({ layout, statusBar, isGerman }: TvScreenMockupProps) {
  const areas = computeZoneAreas(layout);
  const bar = statusBar ?? {};
  const showBar = Boolean(bar.enabled);
  const clock = new Date().toLocaleTimeString(isGerman ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" });

  return (
    <figure className="mx-auto w-full max-w-3xl select-none">
      {/* Gehäuse: dünner Rahmen mit leichtem Glanz */}
      <div className="rounded-[1.1rem] bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-900 p-[9px] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.7)]">
        <div className="relative aspect-video overflow-hidden rounded-[0.5rem] bg-[#070b14] ring-1 ring-black/80">
          <div className="absolute inset-0 flex flex-col gap-1.5 p-2.5">
            {showBar && (
              <div className="flex shrink-0 items-center justify-between rounded-md border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] text-white/80 sm:text-xs">
                {bar.showClock !== false && <span className="font-semibold tabular-nums">{clock}</span>}
                {bar.showWeather !== false && <span className="tabular-nums text-white/70">{isGerman ? "Wetter · 7 °C" : "Weather · 7 °C"}</span>}
                {bar.showStock !== false && <span className="tabular-nums text-white/70">EQIX · 0.00</span>}
              </div>
            )}
            <div className="min-h-0 flex-1">
              <MockNode node={layout} areas={areas} isGerman={isGerman} />
            </div>
          </div>
          {/* Glanzlicht über dem Bildschirm */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-white/[0.07] via-transparent to-transparent" />
        </div>
      </div>
      {/* Standfuß */}
      <div className="mx-auto h-4 w-1/4 bg-gradient-to-b from-zinc-700 to-zinc-800" style={{ clipPath: "polygon(10% 0, 90% 0, 100% 100%, 0 100%)" }} />
      <div className="mx-auto h-1.5 w-1/2 rounded-full bg-zinc-800 shadow-[0_6px_14px_-4px_rgba(0,0,0,0.6)]" />
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">
        {isGerman
          ? "Vorschau: so sieht der Bildschirm am Fernseher aus (vereinfacht)."
          : "Preview: how the screen looks on the television (simplified)."}
      </figcaption>
    </figure>
  );
}

function MockNode({ node, areas, isGerman }: { node: TvLayoutNode; areas: Record<string, number>; isGerman: boolean }) {
  if (node.kind === "zone") return <MockZone zone={node} share={areas[node.id] ?? 1} isGerman={isGerman} />;
  const horizontal = node.direction === "row";
  return (
    <div className={`flex h-full w-full min-h-0 min-w-0 gap-1.5 ${horizontal ? "flex-row" : "flex-col"}`}>
      <div className="min-h-0 min-w-0" style={{ flex: `${node.ratio} 1 0%` }}>
        <MockNode node={node.first} areas={areas} isGerman={isGerman} />
      </div>
      <div className="min-h-0 min-w-0" style={{ flex: `${1 - node.ratio} 1 0%` }}>
        <MockNode node={node.second} areas={areas} isGerman={isGerman} />
      </div>
    </div>
  );
}

function MockZone({ zone, share, isGerman }: { zone: TvZoneNode; share: number; isGerman: boolean }) {
  const active = activeZoneItems(zone);
  const pinnedOnly = zone.items.some((item) => item.pinned);
  const accent = ZONE_ACCENT[Math.abs(zone.id.length + zone.id.charCodeAt(0)) % ZONE_ACCENT.length];
  const modeLabel = active.length === 1
    ? (isGerman ? "dauerhaft" : "permanent")
    : (isGerman ? "rotiert" : "rotating");

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden rounded-md border border-white/12 bg-white/[0.04] p-1.5"
      style={{ boxShadow: `inset 0 1px 0 rgba(255,255,255,0.08), 0 0 0 1px ${accent}22` }}>
      <div className="flex items-center justify-between text-[9px] uppercase tracking-[0.1em] text-white/45 sm:text-[10px]">
        <span>{Math.round(share * 100)} %</span>
        <span>{active.length === 0 ? (isGerman ? "leer" : "empty") : modeLabel}</span>
      </div>
      <div className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-hidden">
        {active.length === 0 && (
          <div className="pt-2 text-center text-[10px] text-white/35">{isGerman ? "Keine Inhalte" : "No content"}</div>
        )}
        {active.map((item, i) => (
          <div key={`${item.category}-${i}`} className="flex items-center gap-1.5 truncate text-[10px] text-white/85 sm:text-xs">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: accent }} />
            <span className="truncate">{isGerman ? TV_CATEGORY_LABELS[item.category].de : TV_CATEGORY_LABELS[item.category].en}</span>
            {pinnedOnly && <span className="ml-auto shrink-0 text-[9px] text-amber-300">{isGerman ? "fest" : "pinned"}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
