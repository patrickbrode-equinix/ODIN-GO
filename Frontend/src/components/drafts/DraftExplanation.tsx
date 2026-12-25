/* How was this plan created? Administrators only: the steps of the generator in order, and the reason of every shift. */
import { useEffect, useMemo, useState } from "react";
import { FileQuestion } from "lucide-react";
import { readablePlanText } from "../../utils/planText";
import { OpsEmpty, OpsNotice, OpsSkeleton } from "../operations/OpsKit";
import { SearchableSelect } from "../ui/SearchableSelect";
import { errorOf, readExplanation, type PlanExplanation } from "./draftsApi";

export function DraftExplanation({ draftId, month, revision, isGerman }: { draftId: number; month: string; revision: unknown; isGerman: boolean }) {
  const de = isGerman;
  const [data, setData] = useState<PlanExplanation | null>(null);
  const [failed, setFailed] = useState("");
  const [person, setPerson] = useState("");
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    let live = true;
    readExplanation(draftId).then((found) => { if (live) { setData(found); setFailed(""); } }).catch((error) => { if (live) setFailed(errorOf(error, de ? "Die Erklärung konnte nicht geladen werden." : "The explanation could not be loaded.")); });
    return () => { live = false; };
  }, [de, draftId, revision]);
  const people = useMemo(() => [...new Set((data?.cells || []).map((cell) => cell.employee))], [data]);
  if (failed) return <OpsNotice tone="critical">{failed}</OpsNotice>;
  if (!data) return <OpsSkeleton rows={6} />;
  if (data.total === 0) return <OpsEmpty icon={FileQuestion} title={de ? "In diesem Entwurf stehen keine Schichten" : "This draft contains no shifts"} />;
  const chosen = people.includes(person) ? person : people[0];
  const cells = data.cells.filter((cell) => cell.employee === chosen && (!origin || cell.origin === origin));
  // Neighbouring days with the same shift and the same reasons become one line ("not absent on …" is checked every day and says nothing).
  const blocks: Array<{ from: number; to: number; code: string; origin: string; text: string }> = [];
  for (const cell of cells) {
    const text = cell.reasons.filter((reason) => !/^Nicht abwesend am /.test(reason)).map((reason) => readablePlanText(reason, de)).join(" · ");
    const last = blocks[blocks.length - 1];
    if (last && last.to + 1 === cell.day && last.code === cell.code && last.text.replace(/Tag \d+/g, "") === text.replace(/Tag \d+/g, "")) last.to = cell.day;
    else blocks.push({ from: cell.day, to: cell.day, code: cell.code, origin: cell.origin, text });
  }
  const dayOf = (day: number) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, day).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "short", day: "2-digit", month: "2-digit" });
  const share = (count: number) => Math.round((count / data.total) * 100);
  return (
    <div className="ops-stack">
      <section className="ops-card ops-card-pad">
        <h2 className="ops-h2">{de ? "So ist dieser Plan entstanden" : "How this plan was created"}</h2>
        <p className="ops-muted">{de ? "Der Generator arbeitet immer in dieser Reihenfolge. Rechts steht, was dabei in diesem Plan passiert ist." : "The generator always works in this order. On the right you see what happened in this plan (texts in German)."} {de ? "Diesen Bereich sehen nur Administratoren." : "Only administrators see this section."}</p>
        <ol className="why-steps">{data.steps.map((step) => (
          <li key={step.title}><div><h3>{step.title}</h3><p>{step.text}</p></div>{step.facts.length > 0 ? <ul>{step.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul> : null}</li>
        ))}</ol>
      </section>

      <section className="ops-card ops-card-pad">
        <h2 className="ops-h2">{de ? "Woher kommen die Schichten?" : "Where do the shifts come from?"}</h2>
        <p className="ops-muted">{de ? `Jede der ${data.total} Schichten gehört zu genau einer Gruppe: Es zählt der letzte Schritt, der sie eingetragen hat.` : `Each of the ${data.total} shifts belongs to exactly one group: the last step that entered it counts.`}</p>
        <ul className="why-origins">{data.origins.map((entry) => (
          <li key={entry.key}><div><b>{entry.label}</b><span>{entry.text}</span></div><div className="why-bar" aria-hidden="true"><i style={{ width: `${Math.max(share(entry.count), 1)}%` }} /></div><strong>{entry.count}<small>{share(entry.count)} %</small></strong></li>
        ))}</ul>
      </section>

      <section className="ops-card ops-card-pad">
        <h2 className="ops-h2">{de ? "Warum hat jemand diese Schicht?" : "Why does somebody have this shift?"}</h2>
        <div className="why-filter">
          <div className="ops-field"><span className="ops-field-label">{de ? "Person" : "Person"}</span><SearchableSelect value={chosen} onChange={(value) => setPerson(value)} searchPlaceholder={de ? "Person suchen" : "Find a person"} options={people.map((name) => ({ value: name, label: name }))} /></div>
          <label className="ops-field"><span className="ops-field-label">{de ? "Herkunft" : "Origin"}</span><select className="ops-input" value={origin} onChange={(event) => setOrigin(event.target.value)}><option value="">{de ? "Alle" : "All"}</option>{data.origins.map((entry) => <option key={entry.key} value={entry.label}>{entry.label}</option>)}</select></label>
        </div>
        {cells.length === 0 ? <p className="ops-muted">{de ? "Dafür gibt es bei dieser Person keine Schicht." : "This person has no such shift."}</p> : (
          <ul className="why-cells">{blocks.map((block) => <li key={block.from}><time>{dayOf(block.from)}{block.to > block.from ? ` – ${dayOf(block.to)}` : ""}</time><b>{block.code}</b><div><strong>{block.origin}</strong><span>{block.text || (de ? "Zu dieser Schicht ist kein Grund gespeichert." : "No reason is stored for this shift.")}</span></div></li>)}</ul>
        )}
      </section>

      {data.settings.length > 0 ? (
        <section className="ops-card ops-card-pad">
          <h2 className="ops-h2">{de ? "Verwendete Einstellungen" : "Settings used"}</h2>
          <p className="ops-muted">{de ? "Stand bei der Erstellung. Spätere Änderungen an den Einstellungen gelten erst für neue Pläne." : "As of the creation. Later changes apply to new plans only."}</p>
          <dl className="why-settings">{data.settings.map((entry) => <div key={entry.label}><dt>{entry.label}</dt><dd>{entry.value}</dd></div>)}</dl>
        </section>
      ) : null}
    </div>
  );
}
