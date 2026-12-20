import { useMemo, useState } from "react";
import { ArrowUp, ArrowDown, Pin, SplitSquareHorizontal, SplitSquareVertical, Trash2 } from "lucide-react";
import { FieldHelp } from "./OpsUi";
import {
  TV_CATEGORY_LABELS, TV_CATEGORY_ORDER, TV_LAYOUT_PRESETS, activeZoneItems,
  collectZones, computeZoneAreas, findParentSplit, findZone, removeZone, setSplitRatio, splitZone, updateZone,
  type TvCategory, type TvLayoutNode, type TvZoneNode,
} from "./tvLayout";

const ZONE_COLORS: Record<TvCategory, string> = {
  shift_overview: "#4a86e8",
  operational_performance: "#3fbf79",
  workforce_performance: "#8b6bd6",
  shift_handover: "#e6b445",
  escalations: "#ef6a6a",
  continuous_improvement: "#22c3d6",
  weekly_actions: "#e0a43a",
  shift_early: "#e6b445",
  shift_late: "#4a86e8",
  shift_night: "#8b6bd6",
};

const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1 text-sm text-foreground";

export default function TvLayoutEditor({ value, onChange, isGerman, pageSizeFor, liveCounts }: {
  value: TvLayoutNode;
  onChange: (next: TvLayoutNode) => void;
  isGerman: boolean;
  pageSizeFor: (category: string) => number;
  liveCounts: Record<string, number> | null;
}) {
  const zones = useMemo(() => collectZones(value), [value]);
  const [selectedId, setSelectedId] = useState<string>(() => zones[0]?.id ?? "");
  const selected = findZone(value, selectedId) ?? zones[0] ?? null;
  const areas = useMemo(() => computeZoneAreas(value), [value]);
  const parent = selected ? findParentSplit(value, selected.id) : null;

  const de = isGerman;
  const label = (category: TvCategory) => (de ? TV_CATEGORY_LABELS[category].de : TV_CATEGORY_LABELS[category].en);

  function pagesFor(category: TvCategory): number {
    if (!liveCounts) return 1;
    return Math.max(1, Math.ceil((liveCounts[category] ?? 0) / Math.max(1, pageSizeFor(category))));
  }

  function setZoneItems(zoneId: string, items: TvZoneNode["items"]) {
    onChange(updateZone(value, zoneId, (zone) => ({ ...zone, items })));
  }

  function toggleCategory(zone: TvZoneNode, category: TvCategory) {
    const exists = zone.items.some((item) => item.category === category);
    const items = exists
      ? zone.items.filter((item) => item.category !== category)
      : [...zone.items, { category, durationSeconds: TV_CATEGORY_LABELS[category].defaultDuration }];
    setZoneItems(zone.id, items);
  }

  function togglePinned(zone: TvZoneNode, index: number) {
    setZoneItems(zone.id, zone.items.map((item, i) => (i === index ? { ...item, pinned: !item.pinned } : item)));
  }

  function moveItem(zone: TvZoneNode, index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= zone.items.length) return;
    const items = [...zone.items];
    [items[index], items[target]] = [items[target], items[index]];
    setZoneItems(zone.id, items);
  }

  function setDuration(zone: TvZoneNode, index: number, seconds: number) {
    const clamped = Math.min(3600, Math.max(3, Math.round(seconds) || 3));
    setZoneItems(zone.id, zone.items.map((item, i) => (i === index ? { ...item, durationSeconds: clamped } : item)));
  }

  function setShare(share: number) {
    if (!parent) return;
    const clamped = Math.min(0.9, Math.max(0.1, share));
    onChange(setSplitRatio(value, parent.split.id, parent.side === "first" ? clamped : 1 - clamped));
  }

  const share = parent ? (parent.side === "first" ? parent.split.ratio : 1 - parent.split.ratio) : 1;

  // One full round through the zone: every slide once, using the chosen durations.
  const rotating = selected ? activeZoneItems(selected) : [];
  const hasPinned = Boolean(selected?.items.some((item) => item.pinned));
  const roundSeconds = rotating.reduce((sum, item) => sum + item.durationSeconds * pagesFor(item.category), 0);
  const slideCount = rotating.reduce((sum, item) => sum + pagesFor(item.category), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          {de ? "Vorlage" : "Preset"}
          <FieldHelp text={de
            ? "Eine Vorlage ersetzt das gesamte Layout durch einen fertigen Aufbau. Vorher ungespeicherte Änderungen gehen verloren."
            : "A preset replaces the whole layout with a ready-made arrangement. Unsaved changes are lost."} />
        </span>
        {TV_LAYOUT_PRESETS.map((preset) => (
          <button key={preset.id} type="button" onClick={() => { const next = preset.build(); onChange(next); setSelectedId(collectZones(next)[0]?.id ?? ""); }}
            className="rounded-lg border border-border/40 bg-background/70 px-3 py-1.5 text-xs font-semibold text-foreground hover:border-indigo-400/50 hover:text-indigo-300">
            {de ? preset.de : preset.en}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Live preview: a miniature of the TV screen. Click a zone to edit it. */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-muted-foreground">{de ? "Vorschau (so sieht es am TV aus)" : "Preview (this is how it looks on the TV)"}</div>
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 p-2" style={{ background: "radial-gradient(60% 60% at 20% 0%, rgba(91,141,239,0.18), transparent 70%), #070b14" }}>
            <div className="h-full w-full">
              <PreviewNode node={value} selectedId={selected?.id ?? ""} onSelect={setSelectedId} de={de} label={label} areas={areas} />
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {de
              ? "Änderungen erscheinen nach dem Speichern automatisch am TV (innerhalb von ca. 10 Sekunden)."
              : "After saving, changes show on the TV automatically (within about 10 seconds)."}
          </p>
        </div>

        {/* Selected zone */}
        <div className="space-y-3 rounded-xl border border-border/40 bg-background/40 p-4">
          {selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-foreground">
                  {de ? "Ausgewählte Zone" : "Selected zone"} <span className="text-xs font-normal text-muted-foreground">· {Math.round((areas[selected.id] ?? 1) * 100)} % {de ? "der Bildfläche" : "of the screen"}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => onChange(splitZone(value, selected.id, "row"))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/40 px-3 py-1.5 text-xs font-semibold text-foreground hover:border-indigo-400/50">
                  <SplitSquareHorizontal className="h-3.5 w-3.5" /> {de ? "Teilen nebeneinander" : "Split side by side"}
                </button>
                <button type="button" onClick={() => onChange(splitZone(value, selected.id, "column"))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/40 px-3 py-1.5 text-xs font-semibold text-foreground hover:border-indigo-400/50">
                  <SplitSquareVertical className="h-3.5 w-3.5" /> {de ? "Teilen untereinander" : "Split stacked"}
                </button>
                <button type="button" disabled={zones.length <= 1}
                  onClick={() => { const next = removeZone(value, selected.id); onChange(next); setSelectedId(collectZones(next)[0]?.id ?? ""); }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-40">
                  <Trash2 className="h-3.5 w-3.5" /> {de ? "Zone entfernen" : "Remove zone"}
                </button>
                <FieldHelp text={de
                  ? "Teilen: macht aus dieser Zone zwei Zonen, nebeneinander oder untereinander. Jede Zone rotiert dann eigenständig. Entfernen: löscht die Zone, die Nachbarzone übernimmt den Platz. Die letzte Zone kann nicht entfernt werden."
                  : "Split: turns this zone into two zones side by side or stacked. Each zone then rotates on its own. Remove: deletes the zone, the neighbour takes its place. The last zone cannot be removed."} />
              </div>

              {parent && (
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">{de ? "Anteil dieser Zone" : "Share of this zone"}: <b className="text-foreground">{Math.round(share * 100)} %</b></span>
                  <FieldHelp text={de ? "Wie viel der Bildfläche diese Zone bekommt, im Verhältnis zur Nachbarzone. Der Regler verschiebt die Trennlinie zwischen beiden Zonen." : "How much of the screen this zone gets, relative to its neighbour. The slider moves the dividing line between both zones."} />
                  <input type="range" min={10} max={90} step={5} value={Math.round(share * 100)} onChange={(e) => setShare(Number(e.target.value) / 100)} className="w-full" />
                </label>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-muted-foreground">{de ? "Inhalte dieser Zone" : "Content of this zone"}</div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {TV_CATEGORY_ORDER.map((category) => {
                    const checked = selected.items.some((item) => item.category === category);
                    return (
                      <label key={category} className="flex items-center gap-2 rounded-md border border-border/30 px-2 py-1.5 text-xs text-foreground">
                        <input type="checkbox" checked={checked} onChange={() => toggleCategory(selected, category)} />
                        <span className="h-2 w-2 rounded-full" style={{ background: ZONE_COLORS[category] }} />
                        {label(category)}
                        <FieldHelp text={de ? "Ein Haken legt diesen Inhalt in die markierte Zone, ohne Haken wird er daraus entfernt. Mehrere Inhalte in einer Zone wechseln sich ab." : "A tick puts this content into the selected zone, no tick removes it again. Several contents in one zone take turns."} />
                      </label>
                    );
                  })}
                </div>
              </div>

              {selected.items.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-muted-foreground">
                    {hasPinned
                      ? (de ? "Dauerhaft angeheftet: nur diese Inhalte bleiben in der Zone" : "Pinned: only these items stay in the zone")
                      : rotating.length === 1
                        ? (de ? "Dauerhaft eingeblendet (ein Inhalt)" : "Permanent (one item)")
                        : (de ? "Rotation in dieser Reihenfolge" : "Rotation in this order")}
                  </div>
                  {selected.items.map((item, index) => (
                    <div key={`${item.category}-${index}`} className="flex items-center gap-2 rounded-md border border-border/30 bg-background/60 px-2 py-1.5">
                      <button type="button" onClick={() => togglePinned(selected, index)} aria-pressed={Boolean(item.pinned)}
                        title={de ? "Dauerhaft anzeigen" : "Keep permanently visible"}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${item.pinned ? "border-amber-400/60 bg-amber-500/15 text-amber-300" : "border-border/40 text-muted-foreground hover:text-foreground"}`}>
                        <Pin className="h-3 w-3" /> {de ? "Dauerhaft" : "Pinned"}
                      </button>
                      <FieldHelp text={de
                        ? "Dauerhaft: dieser Inhalt bleibt in der Zone stehen und rotiert nicht mehr weg. Sind Inhalte angeheftet, zeigt die Zone nur noch diese. Ohne Anheftung rotieren alle Inhalte nacheinander."
                        : "Pinned: this item stays in the zone and does not rotate away. If any item is pinned, the zone shows only pinned items. Without pins, all items rotate in turn."} />
                      <span className="flex-1 truncate text-xs text-foreground">{label(item.category)}</span>
                      <input type="number" min={3} max={3600} className={`${inputCls} w-20`} value={item.durationSeconds}
                        onChange={(e) => setDuration(selected, index, Number(e.target.value))} />
                      <FieldHelp text={de ? "Wie lange dieser Inhalt in Sekunden auf dem Bildschirm steht, bevor er wechselt. Mindestens 3, höchstens 3600 Sekunden." : "How many seconds this item stays on screen before it switches. At least 3, at most 3600 seconds."} />
                      <span className="text-[10px] text-muted-foreground">s</span>
                      <button type="button" disabled={index === 0} onClick={() => moveItem(selected, index, -1)} className="rounded border border-border/40 p-1 text-muted-foreground disabled:opacity-30"><ArrowUp className="h-3 w-3" /></button>
                      <FieldHelp text={de ? "Schiebt diesen Inhalt in der Reihenfolge eine Stelle nach oben, also früher in der Rotation." : "Moves this item one place up in the order, so it comes earlier in the rotation."} />
                      <button type="button" disabled={index === selected.items.length - 1} onClick={() => moveItem(selected, index, 1)} className="rounded border border-border/40 p-1 text-muted-foreground disabled:opacity-30"><ArrowDown className="h-3 w-3" /></button>
                      <FieldHelp text={de ? "Schiebt diesen Inhalt in der Reihenfolge eine Stelle nach unten, also später in der Rotation." : "Moves this item one place down in the order, so it comes later in the rotation."} />
                    </div>
                  ))}
                  <p className="text-[11px] text-muted-foreground">
                    {de
                      ? `Ein Umlauf: ca. ${roundSeconds} s · ${slideCount} Slide(s) (inkl. automatisch erzeugter Zusatz-Seiten bei vielen Einträgen).`
                      : `One round: about ${roundSeconds} s · ${slideCount} slide(s) (incl. extra pages for many entries).`}
                  </p>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{de ? "Keine Zone vorhanden." : "No zone."}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function PreviewNode({ node, selectedId, onSelect, de, label, areas }: {
  node: TvLayoutNode; selectedId: string; onSelect: (id: string) => void; de: boolean;
  label: (category: TvCategory) => string; areas: Record<string, number>;
}) {
  if (node.kind === "zone") {
    const isSelected = node.id === selectedId;
    return (
      <button type="button" onClick={() => onSelect(node.id)}
        className={`flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border p-2 text-left transition ${isSelected ? "border-indigo-400 bg-indigo-500/15 ring-2 ring-indigo-400/60" : "border-white/15 bg-white/[0.04] hover:border-white/30"}`}>
        <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-white/40">
          <span>{Math.round((areas[node.id] ?? 1) * 100)} %</span>
          <span>{node.items.length === 0 ? (de ? "leer" : "empty") : activeZoneItems(node).length === 1 ? (de ? "dauerhaft" : "permanent") : (de ? "rotiert" : "rotating")}</span>
        </div>
        <div className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-hidden">
          {node.items.map((item, i) => (
            <div key={`${item.category}-${i}`} className={`flex items-center gap-1.5 truncate text-[11px] ${item.pinned || !node.items.some((x) => x.pinned) ? "text-white/85" : "text-white/35"}`}>
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: ZONE_COLORS[item.category] }} />
              {item.pinned && <Pin className="h-2.5 w-2.5 shrink-0 text-amber-300" />}
              <span className="truncate">{label(item.category)}</span>
              <span className="ml-auto shrink-0 tabular-nums text-white/40">{item.durationSeconds}s</span>
            </div>
          ))}
        </div>
      </button>
    );
  }
  const horizontal = node.direction === "row";
  return (
    <div className={`flex h-full w-full min-h-0 min-w-0 gap-1.5 ${horizontal ? "flex-row" : "flex-col"}`}>
      <div className="min-h-0 min-w-0" style={{ flex: `${node.ratio} 1 0%` }}>
        <PreviewNode node={node.first} selectedId={selectedId} onSelect={onSelect} de={de} label={label} areas={areas} />
      </div>
      <div className="min-h-0 min-w-0" style={{ flex: `${1 - node.ratio} 1 0%` }}>
        <PreviewNode node={node.second} selectedId={selectedId} onSelect={onSelect} de={de} label={label} areas={areas} />
      </div>
    </div>
  );
}
