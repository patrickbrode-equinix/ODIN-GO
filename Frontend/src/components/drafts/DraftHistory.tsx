/* Who changed what in this draft? Newest change first. */
import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { OpsEmpty, OpsNotice, OpsSkeleton } from "../operations/OpsKit";
import { describeDays } from "./draftCells";
import { errorOf, readChanges, type LoggedChange } from "./draftsApi";

export function DraftHistory({ draftId, month, revision, isGerman }: { draftId: number; month: string; revision: unknown; isGerman: boolean }) {
  const de = isGerman;
  const [data, setData] = useState<{ total: number; changes: LoggedChange[] } | null>(null);
  const [failed, setFailed] = useState("");
  useEffect(() => {
    let live = true;
    readChanges(draftId).then((found) => { if (live) { setData(found); setFailed(""); } }).catch((error) => { if (live) setFailed(errorOf(error, de ? "Der Verlauf konnte nicht geladen werden." : "The history could not be loaded.")); });
    return () => { live = false; };
  }, [de, draftId, revision]);
  if (failed) return <OpsNotice tone="critical">{failed}</OpsNotice>;
  if (!data) return <OpsSkeleton rows={4} />;
  if (data.changes.length === 0) return <OpsEmpty icon={History} title={de ? "Noch keine Änderungen" : "No changes yet"} text={de ? "Sobald jemand im Plan eine Schicht ändert, steht hier, wer es war und was geändert wurde." : "As soon as someone changes a shift, you will see here who did it and what changed."} />;
  const steps: Array<{ id: string; by: string; at: string; cells: LoggedChange[] }> = [];
  for (const change of data.changes) {
    const last = steps[steps.length - 1];
    if (last?.id === change.change_group) last.cells.push(change); else steps.push({ id: change.change_group, by: change.changed_by_name, at: change.created_at, cells: [change] });
  }
  const monthName = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).toLocaleDateString(de ? "de-DE" : "en-GB", { month: "long" });
  const code = (value: string) => value || (de ? "frei" : "free");
  return (
    <section className="ops-card">
      <div className="ops-card-head"><h2>{de ? "Wer hat was geändert?" : "Who changed what?"}</h2><span className="ops-muted">{data.total} {de ? (data.total === 1 ? "Tag geändert" : "Tage geändert") : "days changed"}</span></div>
      <ul className="ops-rows">{steps.map((step) => {
        const lines = new Map<string, { name: string; from: string; to: string; days: number[] }>();
        for (const cell of step.cells) {
          const id = [cell.employee_name, cell.previous_code, cell.new_code].join("|");
          if (!lines.has(id)) lines.set(id, { name: cell.employee_name, from: cell.previous_code, to: cell.new_code, days: [] });
          lines.get(id)!.days.push(cell.day);
        }
        return <li key={step.id}><div className="ops-row"><span className="ops-row-icon"><History aria-hidden="true" /></span><div>{[...lines.values()].map((line) => <b key={`${line.name}${line.from}${line.to}`}>{line.name}, {describeDays(line.days, de)} {monthName}: {code(line.from)} → {code(line.to)}</b>)}<small>{step.by} · {new Date(step.at).toLocaleString(de ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}</small></div></div></li>;
      })}</ul>
    </section>
  );
}
