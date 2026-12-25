import { useState } from "react";
import { CalendarRange, Plus, Trash2 } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { adminCreateKpiComparison, adminDeleteKpiComparison, adminListKpiComparisons, type KpiComparisonDef } from "../../api/operations";
import { OpsButton, OpsChoice, OpsEmpty, OpsField, OpsIntro, OpsNotice, OpsSkeleton, OpsSwitch } from "./OpsKit";
import { LoadFailed } from "./TodayBoard";
import { errorText, useOpsData } from "./useOpsData";

type PeriodKind = "year" | "quarter";
export interface PeriodChoice { kind: PeriodKind; year: number; quarter: number }

const pad = (n: number) => String(n).padStart(2, "0");

/** Same range rules as the backend: a year is Jan 1 to Dec 31, a quarter is three months. */
export function rangeOfPeriod(p: PeriodChoice): { label: string; start: string; end: string } {
  if (p.kind === "year") return { label: String(p.year), start: `${p.year}-01-01`, end: `${p.year}-12-31` };
  const startMonth = (p.quarter - 1) * 3 + 1;
  const lastDay = new Date(Date.UTC(p.year, startMonth + 2, 0)).getUTCDate();
  return { label: `Q${p.quarter} ${p.year}`, start: `${p.year}-${pad(startMonth)}-01`, end: `${p.year}-${pad(startMonth + 2)}-${pad(lastDay)}` };
}

export default function KpiComparisonAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const year = new Date().getFullYear();
  const quarter = Math.floor(new Date().getMonth() / 3) + 1;
  const years = Array.from({ length: 8 }, (_, i) => year + 1 - i);
  const { data, failed, reload } = useOpsData(adminListKpiComparisons, "comparisons");
  const [preset, setPreset] = useState<"year" | "quarter" | "custom">("year");
  const [before, setBefore] = useState<PeriodChoice>({ kind: "year", year: year - 1, quarter: 1 });
  const [after, setAfter] = useState<PeriodChoice>({ kind: "year", year, quarter: 1 });
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "good" | "critical"; text: string } | null>(null);
  const a = rangeOfPeriod(before);
  const b = rangeOfPeriod(after);
  const same = a.start === b.start && a.end === b.end;
  const suggestion = isGerman ? `${b.label} gegen ${a.label}` : `${b.label} against ${a.label}`;

  function choose(id: "year" | "quarter" | "custom") {
    setPreset(id);
    if (id === "custom") return;
    setBefore({ kind: id, year: year - 1, quarter });
    setAfter({ kind: id, year, quarter });
  }

  async function create() {
    setBusy(true);
    try {
      await adminCreateKpiComparison({ name: name.trim() || suggestion, labelA: a.label, startA: a.start, endA: a.end, labelB: b.label, startB: b.start, endB: b.end });
      setName("");
      await reload();
      setNotice({ tone: "good", text: isGerman ? "Der Vergleich steht jetzt auf der Seite „Kennzahlen“." : "The comparison is now on the page “Key figures”." });
    } catch (error) { setNotice({ tone: "critical", text: errorText(error, isGerman ? "Speichern hat nicht geklappt." : "Saving failed.") }); } finally { setBusy(false); }
  }

  async function remove(item: KpiComparisonDef) {
    if (!window.confirm(isGerman ? `Vergleich „${item.name}“ löschen? Die Werte bleiben erhalten.` : `Delete comparison “${item.name}”? The values are kept.`)) return;
    try { await adminDeleteKpiComparison(item.id); await reload(); setNotice(null); } catch (error) { setNotice({ tone: "critical", text: errorText(error, isGerman ? "Löschen hat nicht geklappt." : "Deleting failed.") }); }
  }

  const picker = (label: string, value: PeriodChoice, onChange: (next: PeriodChoice) => void) => (
    <div className="ops-field"><span className="ops-field-label">{label}</span>
      <OpsSwitch<PeriodKind> label={label} value={value.kind} onChange={(kind) => onChange({ ...value, kind })} options={[{ id: "year", label: isGerman ? "Ganzes Jahr" : "Whole year" }, { id: "quarter", label: isGerman ? "Ein Quartal" : "One quarter" }]} />
      <span className="ops-inline">
        {value.kind === "quarter" ? <select className="ops-input" aria-label={isGerman ? "Quartal" : "Quarter"} value={value.quarter} onChange={(event) => onChange({ ...value, quarter: Number(event.target.value) })}>
          {(isGerman ? ["Januar bis März", "April bis Juni", "Juli bis September", "Oktober bis Dezember"] : ["January to March", "April to June", "July to September", "October to December"]).map((text, i) => <option key={i} value={i + 1}>{text}</option>)}
        </select> : null}
        <select className="ops-input" aria-label={isGerman ? "Jahr" : "Year"} value={value.year} onChange={(event) => onChange({ ...value, year: Number(event.target.value) })}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      </span>
    </div>
  );

  return (
    <>
      <OpsIntro title={isGerman ? "Zeiträume vergleichen" : "Compare periods"} text={isGerman ? "Sind wir besser geworden? Wähle zwei Zeiträume, den Rest rechnet ODIN GO aus." : "Have we improved? Choose two periods, ODIN GO works out the rest."} />
      {notice ? <OpsNotice tone={notice.tone}>{notice.text}</OpsNotice> : null}
      <section className="ops-card ops-card-pad ops-stack is-wide-gap">
        <div className="ops-choices">
          <OpsChoice selected={preset === "year"} onSelect={() => choose("year")} title={isGerman ? "Dieses und letztes Jahr" : "This year and last year"} text={`${year} – ${year - 1}`} />
          <OpsChoice selected={preset === "quarter"} onSelect={() => choose("quarter")} title={isGerman ? "Dieses Quartal und vor einem Jahr" : "This quarter and one year ago"} text={`Q${quarter} ${year} – Q${quarter} ${year - 1}`} />
          <OpsChoice selected={preset === "custom"} onSelect={() => choose("custom")} title={isGerman ? "Selbst auswählen" : "Choose yourself"} />
        </div>
        {preset === "custom" ? <div className="ops-form">{picker(isGerman ? "Früher" : "Then", before, setBefore)}{picker(isGerman ? "Heute" : "Now", after, setAfter)}</div> : null}
        <OpsField label={isGerman ? "Überschrift" : "Heading"} optional={isGerman ? "freiwillig" : "optional"}><input className="ops-input" maxLength={120} placeholder={suggestion} value={name} onChange={(event) => setName(event.target.value)} /></OpsField>
        {same ? <OpsNotice tone="warning">{isGerman ? "Beide Zeiträume sind gleich. Bitte einen anderen wählen." : "Both periods are the same. Please choose a different one."}</OpsNotice> : null}
        <div><OpsButton icon={Plus} busy={busy} disabled={same} onClick={() => void create()}>{isGerman ? "Vergleich anzeigen" : "Show comparison"}</OpsButton></div>
      </section>
      <h2 className="ops-h2">{isGerman ? "Das wird gerade verglichen" : "Currently compared"}</h2>
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!data ? (failed ? null : <OpsSkeleton rows={2} />) : data.length === 0 ? <OpsEmpty icon={CalendarRange} title={isGerman ? "Noch kein Vergleich" : "No comparison yet"} /> : (
        <div className="ops-items">{data.map((item) => (
          <article key={item.id} className="ops-item"><div><h3>{item.name}</h3><p>{item.labelA} → {item.labelB}</p></div>
            <div className="ops-item-side"><button type="button" className="ops-icon-btn" onClick={() => void remove(item)} title={isGerman ? "Löschen" : "Delete"} aria-label={`${isGerman ? "Löschen" : "Delete"}: ${item.name}`}><Trash2 /></button></div></article>
        ))}</div>
      )}
    </>
  );
}
