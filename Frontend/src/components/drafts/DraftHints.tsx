/* What should somebody look at? Short sentences, closed by default, nothing here changes the plan. */
import { useEffect, useState } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";
import { hintGroups, type Hints } from "./draftHintText";
import { readHints } from "./draftsApi";

export function DraftHints({ draftId, month, revision, isGerman, onShow }: {
  draftId: number; month: string; revision: unknown; isGerman: boolean;
  /** Shows a person or a day in the plan. */
  onShow: (target: { employee?: string; day?: number; to?: number }) => void;
}) {
  const de = isGerman;
  const [hints, setHints] = useState<Hints | null>(null);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<Set<string>>(new Set());
  useEffect(() => { setHints(null); setOpen(false); setAll(new Set()); }, [draftId]);
  useEffect(() => {
    let live = true;
    // Hints are an extra: when they cannot be loaded the plan works as before.
    readHints(draftId).then((found) => { if (live) setHints(found); }).catch(() => { if (live) setHints(null); });
    return () => { live = false; };
  }, [draftId, revision]);
  if (!hints?.enabled) return null;
  const groups = hintGroups(hints, month, de);
  if (groups.length === 0) return <p className="hint-none"><Lightbulb aria-hidden="true" />{de ? "Keine Auffälligkeiten: Die Schichten sind besetzt und gleichmäßig verteilt." : "Nothing unusual: the shifts are staffed and evenly distributed."}</p>;
  return (
    <section className={`hint-card ${open ? "is-open" : ""}`}>
      <button type="button" className="hint-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Lightbulb aria-hidden="true" />
        <span><b>{de ? "Darauf solltest du achten" : "Worth a look"}</b><small>{groups.map((group) => group.short).join(" · ")}</small></span>
        <ChevronDown aria-hidden="true" />
      </button>
      {open ? (
        <div className="hint-body">
          <p className="ops-muted">{de ? "Das sind nur Hinweise, am Plan wird nichts geändert. Klicke auf eine Zeile, um die Stelle im Plan zu sehen." : "These are only hints, the plan is not changed. Click a line to see the place in the plan."}</p>
          <div className="hint-groups">{groups.map((group) => {
            const shown = all.has(group.id) ? group.lines : group.lines.slice(0, 5);
            return (
              <div key={group.id}>
                <h3><i className={`tone-${group.tone}`} aria-hidden="true" />{group.title}</h3>
                <p>{group.text}</p>
                <ul>{shown.map((line) => <li key={line.text}><button type="button" onClick={() => onShow(line)}>{line.text}</button></li>)}</ul>
                {group.lines.length > shown.length ? <button type="button" className="hint-more" onClick={() => setAll(new Set([...all, group.id]))}>{de ? `${group.lines.length - shown.length} weitere anzeigen` : `Show ${group.lines.length - shown.length} more`}</button> : null}
              </div>
            );
          })}</div>
        </div>
      ) : null}
    </section>
  );
}
