import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Columns2, Plus, Rows2, Trash2 } from "lucide-react";
import { OpsButton, OpsMore } from "./OpsKit";
import {
  TV_CATEGORY_LABELS, TV_CATEGORY_ORDER, TV_LAYOUT_PRESETS, activeZoneItems,
  collectZones, computeZoneAreas, findParentSplit, findZone, removeZone, setSplitRatio, splitZone, updateZone,
  type TvCategory, type TvLayoutNode, type TvZoneNode,
} from "./tvLayout";

/* ------------------------------------------------------------------ */
/* What runs on the TV: pick a template, then choose the topics of each */
/* area. The picture on the left always shows the current state.        */
/* ------------------------------------------------------------------ */

const MAX_ZONES = 12;

export function TvLayoutPicture({ node, selectedId, onSelect, isGerman, small }: {
  node: TvLayoutNode; selectedId?: string; onSelect?: (id: string) => void; isGerman: boolean; small?: boolean;
}) {
  if (node.kind === "split") {
    return (
      <div className={`tvp-split is-${node.direction}`}>
        <div style={{ flex: `${node.ratio} 1 0%` }}><TvLayoutPicture node={node.first} selectedId={selectedId} onSelect={onSelect} isGerman={isGerman} small={small} /></div>
        <div style={{ flex: `${1 - node.ratio} 1 0%` }}><TvLayoutPicture node={node.second} selectedId={selectedId} onSelect={onSelect} isGerman={isGerman} small={small} /></div>
      </div>
    );
  }
  if (small) return <span className="tvp-zone" />;
  const items = activeZoneItems(node);
  const content = items.length
    ? <>{items.map((item, i) => <span key={`${item.category}-${i}`}>{isGerman ? TV_CATEGORY_LABELS[item.category].de : TV_CATEGORY_LABELS[item.category].en}</span>)}</>
    : <em>{isGerman ? "Noch leer" : "Still empty"}</em>;
  return onSelect
    ? <button type="button" className="tvp-zone" aria-pressed={node.id === selectedId} onClick={() => onSelect(node.id)}>{content}</button>
    : <div className="tvp-zone">{content}</div>;
}

export function durationWords(seconds: number, isGerman: boolean): string {
  if (seconds < 60) return isGerman ? `${seconds} Sekunden` : `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes} ${isGerman ? "Min." : "min"}${rest ? ` ${rest} ${isGerman ? "Sek." : "sec"}` : ""}`;
}

export default function TvLayoutEditor({ value, onChange, isGerman }: { value: TvLayoutNode; onChange: (next: TvLayoutNode) => void; isGerman: boolean }) {
  const say = (de: string, en: string) => (isGerman ? de : en);
  const zones = useMemo(() => collectZones(value), [value]);
  const areas = useMemo(() => computeZoneAreas(value), [value]);
  const [selectedId, setSelectedId] = useState(() => zones[0]?.id ?? "");
  const zone = findZone(value, selectedId) ?? zones[0];
  const parent = findParentSplit(value, zone.id);
  const share = parent ? Math.round((parent.side === "first" ? parent.split.ratio : 1 - parent.split.ratio) * 100) : 100;
  const pinned = zone.items.some((item) => item.pinned);
  const running = activeZoneItems(zone);
  const label = (category: TvCategory) => say(TV_CATEGORY_LABELS[category].de, TV_CATEGORY_LABELS[category].en);
  const unused = TV_CATEGORY_ORDER.filter((category) => !zone.items.some((item) => item.category === category));

  const setItems = (items: TvZoneNode["items"]) => onChange(updateZone(value, zone.id, (old) => ({ ...old, items })));
  const move = (index: number, by: -1 | 1) => {
    const items = [...zone.items];
    [items[index], items[index + by]] = [items[index + by], items[index]];
    setItems(items);
  };
  const setDuration = (index: number, seconds: number) => setItems(zone.items.map((item, i) => (i === index ? { ...item, durationSeconds: Math.min(3600, Math.max(3, Math.round(seconds) || 3)) } : item)));
  const applyPreset = (build: () => TvLayoutNode) => { const next = build(); onChange(next); setSelectedId(collectZones(next)[0].id); };

  return (
    <div className="ops-stack">
      <div className="ops-field">
        <span className="ops-field-label">{say("Mit einer Vorlage beginnen", "Start with a template")}</span>
        <div className="tvp-presets">
          {TV_LAYOUT_PRESETS.map((preset) => (
            <button key={preset.id} type="button" onClick={() => applyPreset(preset.build)}>
              <span className="tvp-mini"><TvLayoutPicture node={PRESET_PICTURES[preset.id]} isGerman={isGerman} small /></span>
              {say(preset.de, preset.en)}
            </button>
          ))}
        </div>
        <span className="ops-field-hint">{say("Eine Vorlage ersetzt die jetzige Auswahl.", "A template replaces the current choice.")}</span>
      </div>

      <div className="tvp-editor">
        <div className="ops-stack is-tight">
          <div className="tvp-screen"><TvLayoutPicture node={value} selectedId={zones.length > 1 ? zone.id : undefined} onSelect={zones.length > 1 ? setSelectedId : undefined} isGerman={isGerman} /></div>
          {zones.length > 1 ? <span className="ops-field-hint">{say("Klick auf ein Feld, um seine Themen zu ändern.", "Click an area to change its topics.")}</span> : null}
        </div>

        <div className="ops-stack">
          <div>
            <h3 className="ops-h2">{zones.length > 1 ? say("Themen im markierten Feld", "Topics in the marked area") : say("Themen auf dem Bildschirm", "Topics on the screen")}</h3>
            <p className="ops-muted">{running.length === 0 ? say("Füge unten mindestens ein Thema hinzu.", "Add at least one topic below.")
              : pinned ? say("Nur die fest eingestellten Themen werden gezeigt.", "Only the fixed topics are shown.")
                : running.length === 1 ? say("Dieses Thema bleibt dauerhaft stehen.", "This topic stays on the screen.")
                  : say(`Sie wechseln sich ab. Ein Durchlauf dauert mindestens ${durationWords(running.reduce((sum, item) => sum + item.durationSeconds, 0), true)}.`, `They take turns. One round takes at least ${durationWords(running.reduce((sum, item) => sum + item.durationSeconds, 0), false)}.`)}</p>
          </div>
          {zone.items.length ? (
            <ol className="tvp-topics">
              {zone.items.map((item, index) => (
                <li key={item.category} className={pinned && !item.pinned ? "is-off" : ""}>
                  <b>{label(item.category)}</b>
                  <label><input type="number" min={3} max={3600} key={item.durationSeconds} defaultValue={item.durationSeconds} onBlur={(e) => setDuration(index, Number(e.target.value))} aria-label={say(`Dauer für ${label(item.category)} in Sekunden`, `Seconds for ${label(item.category)}`)} />{say("Sek.", "sec")}</label>
                  <span>
                    <button type="button" className="ops-icon-btn" disabled={index === 0} onClick={() => move(index, -1)} aria-label={say("Früher zeigen", "Show earlier")} title={say("Früher zeigen", "Show earlier")}><ArrowUp /></button>
                    <button type="button" className="ops-icon-btn" disabled={index === zone.items.length - 1} onClick={() => move(index, 1)} aria-label={say("Später zeigen", "Show later")} title={say("Später zeigen", "Show later")}><ArrowDown /></button>
                    <button type="button" className="ops-icon-btn" onClick={() => setItems(zone.items.filter((_, i) => i !== index))} aria-label={say("Entfernen", "Remove")} title={say("Entfernen", "Remove")}><Trash2 /></button>
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          {unused.length ? (
            <div className="ops-field">
              <span className="ops-field-label">{say("Thema hinzufügen", "Add a topic")}</span>
              <div className="tvp-add">{unused.map((category) => (
                <button key={category} type="button" onClick={() => setItems([...zone.items, { category, durationSeconds: TV_CATEGORY_LABELS[category].defaultDuration }])}><Plus aria-hidden="true" />{label(category)}</button>
              ))}</div>
            </div>
          ) : null}
          <OpsMore label={say("Bildschirm aufteilen", "Divide the screen")}>
            <div className="ops-stack">
              <p className="ops-muted">{say("Mehrere Felder zeigen mehrere Themen gleichzeitig. Die Schrift wird dabei kleiner.", "Several areas show several topics at once. The text gets smaller.")}</p>
              <div className="ops-inline">
                <OpsButton kind="plain" icon={Columns2} disabled={zones.length >= MAX_ZONES} onClick={() => onChange(splitZone(value, zone.id, "row"))}>{say("Feld rechts daneben", "Area to the right")}</OpsButton>
                <OpsButton kind="plain" icon={Rows2} disabled={zones.length >= MAX_ZONES} onClick={() => onChange(splitZone(value, zone.id, "column"))}>{say("Feld darunter", "Area below")}</OpsButton>
                {parent ? <OpsButton kind="danger" icon={Trash2} onClick={() => { const next = removeZone(value, zone.id); onChange(next); setSelectedId(collectZones(next)[0].id); }}>{say("Markiertes Feld entfernen", "Remove marked area")}</OpsButton> : null}
              </div>
              {parent ? (
                <label className="ops-field"><span className="ops-field-label">{say(`Größe des markierten Feldes: ${share} %`, `Size of the marked area: ${share} %`)}</span>
                  <input type="range" min={10} max={90} step={5} value={share} onChange={(e) => { const next = Number(e.target.value) / 100; onChange(setSplitRatio(value, parent.split.id, parent.side === "first" ? next : 1 - next)); }} />
                  <span className="ops-field-hint">{say(`Das sind ${Math.round((areas[zone.id] ?? 1) * 100)} % des ganzen Bildschirms.`, `That is ${Math.round((areas[zone.id] ?? 1) * 100)} % of the whole screen.`)}</span></label>
              ) : null}
              {zone.items.length > 1 ? (
                <fieldset className="tvp-pins"><legend>{say("Fest stehen lassen (wechselt nicht mehr)", "Keep fixed (no longer changes)")}</legend>
                  {zone.items.map((item, index) => <label key={item.category}><input type="checkbox" checked={Boolean(item.pinned)} onChange={() => setItems(zone.items.map((old, i) => (i === index ? { ...old, pinned: !old.pinned } : old)))} />{label(item.category)}</label>)}
                </fieldset>
              ) : null}
            </div>
          </OpsMore>
        </div>
      </div>
    </div>
  );
}

const PRESET_PICTURES: Record<string, TvLayoutNode> = Object.fromEntries(TV_LAYOUT_PRESETS.map((preset) => [preset.id, preset.build()]));
