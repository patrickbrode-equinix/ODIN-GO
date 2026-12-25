import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { EmployeePicker, loadEmployees, type EmployeeOption } from "../shared/EmployeePicker";
import { PRIORITY_WORDS, dayWord, say } from "./opsModel";
import { OpsButton, OpsDialog, OpsEmpty, OpsField, OpsIntro, OpsMore, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch, OpsToggle } from "./OpsKit";
import { ENTRY_KINDS, firstProblem, fromForm, sortEntries, toForm, type Entry, type EntryField, type EntryKind, type EntryKindId } from "./entryKinds";
import { LoadFailed } from "./TodayBoard";
import { errorText, useOpsData } from "./useOpsData";

type View = "open" | "done";

export default function EntryBoard({ kind: kindId, surface, isGerman, canWrite, intro = true }: {
  kind: EntryKindId; surface: "extension" | "web"; isGerman: boolean; canWrite: boolean; intro?: boolean;
}) {
  const kind = ENTRY_KINDS[kindId];
  const editable = kind.open || canWrite;
  const { user } = useAuth();
  const { data, failed, reload } = useOpsData(() => kind.list(canWrite, surface), `${kindId}|${canWrite}|${surface}`);
  const [people, setPeople] = useState<EmployeeOption[]>([]);
  const [view, setView] = useState<View>("open");
  const [form, setForm] = useState<{ entry: Entry | null } | null>(null);
  const [removing, setRemoving] = useState<Entry | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "critical"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  useEffect(() => { loadEmployees().then(setPeople).catch(() => setPeople([])); }, []);

  const isDone = (entry: Entry) => Boolean(kind.statuses[entry.status]?.done);
  const entries = useMemo(() => sortEntries(kind, data || []), [data, kind]);
  const open = entries.filter((entry) => !isDone(entry));
  const shown = view === "open" ? open : entries.filter(isDone);
  const nameOf = (id: number) => people.find((person) => person.id === id)?.name;

  async function changeStatus(entry: Entry, status: string) {
    setBusyId(entry.id);
    try {
      await kind.update(entry.id, { status });
      await reload();
      setNotice({ tone: "good", text: `„${entry.title}“: ${say(isGerman, kind.statuses[status])}` });
    } catch (error) {
      setNotice({ tone: "critical", text: errorText(error, isGerman ? "Der Stand konnte nicht geändert werden." : "The status could not be changed.") });
    } finally { setBusyId(null); }
  }

  const addButton = editable ? <OpsButton icon={Plus} onClick={() => setForm({ entry: null })}>{say(isGerman, kind.add)}</OpsButton> : undefined;

  return (
    <>
      {intro ? <OpsIntro title={say(isGerman, kind.title)} text={say(isGerman, kind.text)} action={addButton} /> : null}
      {notice ? <OpsNotice tone={notice.tone} onRetry={() => setNotice(null)} retryLabel={isGerman ? "Ausblenden" : "Hide"}>{notice.text}</OpsNotice> : null}
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!data ? (failed ? null : <OpsSkeleton rows={3} />) : (
        <>
          {entries.length > 0 ? <OpsSwitch<View> label={isGerman ? "Anzeigen" : "Show"} value={view} onChange={setView} options={[
            { id: "open", label: isGerman ? "Offen" : "Open", count: open.length },
            { id: "done", label: isGerman ? "Erledigt" : "Done", count: entries.length - open.length },
          ]} /> : null}
          {shown.length === 0 ? (
            <OpsEmpty icon={kind.icon} title={view === "open" ? say(isGerman, kind.empty) : isGerman ? "Noch nichts erledigt" : "Nothing done yet"} text={view === "open" ? say(isGerman, kind.emptyText) : undefined}
              action={view === "open" ? addButton : undefined} />
          ) : (
            <div className="ops-items">
              {shown.map((entry) => {
                const status = kind.statuses[entry.status];
                const date = kind.dateKey ? entry[kind.dateKey] as string | null : null;
                // For problems "overdue" means the promised update, not the date in this line.
                const late = Boolean(entry.overdue) && kindId === "tasks";
                const owner = nameOf(Number(entry.responsibleUserId)) || null;
                const names = (entry.employeeIds || []).map(nameOf).filter(Boolean) as string[];
                return (
                  <article key={entry.id} className={`ops-item ${status?.done ? "is-done" : ""}`}>
                    <div>
                      <h3>{entry.title}</h3>
                      {kind.texts.map((text) => entry[text.key] ? <p key={text.key}>{text.lead ? <b>{say(isGerman, text.lead)}: </b> : null}{String(entry[text.key])}</p> : null)}
                      <div className="ops-item-facts">
                        {entry.priority && entry.priority !== "normal" && !status?.done ? <OpsPill tone={PRIORITY_WORDS[entry.priority].tone}>{say(isGerman, PRIORITY_WORDS[entry.priority])}</OpsPill> : null}
                        {date ? <span className={late ? "ops-fact tone-critical" : "ops-fact"}><CalendarDays aria-hidden="true" />{late ? (isGerman ? "Überfällig seit" : "Overdue since") : kind.dateLead ? say(isGerman, kind.dateLead) : ""} {dayWord(date, isGerman)}</span> : null}
                        {names.length || owner ? <span className="ops-fact"><UserRound aria-hidden="true" />{(names.length ? names : [owner]).join(", ")}</span> : null}
                      </div>
                    </div>
                    <div className="ops-item-side">
                      {editable ? (
                        <>
                          <select className="ops-input is-small" aria-label={isGerman ? `Stand von „${entry.title}“` : `Status of “${entry.title}”`} value={entry.status} disabled={busyId === entry.id}
                            onChange={(event) => void changeStatus(entry, event.target.value)}>
                            {Object.entries(kind.statuses).map(([value, words]) => <option key={value} value={value}>{say(isGerman, words)}</option>)}
                          </select>
                          <button type="button" className="ops-icon-btn" onClick={() => setForm({ entry })} title={isGerman ? "Ändern" : "Change"} aria-label={`${isGerman ? "Ändern" : "Change"}: ${entry.title}`}><Pencil /></button>
                          <button type="button" className="ops-icon-btn" onClick={() => setRemoving(entry)} title={isGerman ? "Löschen" : "Delete"} aria-label={`${isGerman ? "Löschen" : "Delete"}: ${entry.title}`}><Trash2 /></button>
                        </>
                      ) : status ? <OpsPill tone={status.tone}>{say(isGerman, status)}</OpsPill> : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
      {form ? <EntryForm kind={kind} entry={form.entry} people={people} ownName={user?.displayName || ""} isGerman={isGerman} onClose={() => setForm(null)}
        onSaved={async (title) => { setForm(null); setView("open"); setNotice({ tone: "good", text: isGerman ? `„${title}“ ist gespeichert.` : `“${title}” is saved.` }); await reload(); }} /> : null}
      {removing ? <RemoveDialog kind={kind} entry={removing} isGerman={isGerman} onClose={() => setRemoving(null)}
        onDone={async () => { setRemoving(null); setNotice({ tone: "good", text: isGerman ? "Der Eintrag ist gelöscht." : "The entry is deleted." }); await reload(); }} /> : null}
    </>
  );
}

function RemoveDialog({ kind, entry, isGerman, onClose, onDone }: { kind: EntryKind; entry: Entry; isGerman: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    try { await kind.remove(entry.id); await onDone(); } catch (e) { setError(errorText(e, isGerman ? "Löschen hat nicht geklappt." : "Deleting failed.")); setBusy(false); }
  }
  return (
    <OpsDialog title={isGerman ? "Wirklich löschen?" : "Really delete?"} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" data-autofocus onClick={onClose}>{isGerman ? "Behalten" : "Keep"}</OpsButton><OpsButton kind="danger" className="is-solid-danger" icon={Trash2} busy={busy} onClick={() => void remove()}>{isGerman ? "Endgültig löschen" : "Delete for good"}</OpsButton></>}>
      <p>{isGerman ? <>„{entry.title}“ wird gelöscht und kann nicht zurückgeholt werden. Wenn es nur erledigt ist, ändere stattdessen den Stand.</> : <>“{entry.title}” will be deleted and cannot be restored. If it is simply done, change the status instead.</>}</p>
      {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
    </OpsDialog>
  );
}

function EntryForm({ kind, entry, people, ownName, isGerman, onClose, onSaved }: {
  kind: EntryKind; entry: Entry | null; people: EmployeeOption[]; ownName: string; isGerman: boolean; onClose: () => void; onSaved: (title: string) => Promise<void>;
}) {
  const [form, setForm] = useState(() => {
    const start = toForm(kind, entry);
    const own = people.find((person) => person.name.toLowerCase() === ownName.toLowerCase());
    if (!entry && kind.id === "ideas" && own) start.employeeIds = [own.id];
    return start;
  });
  const [options, setOptions] = useState<Record<string, NonNullable<EntryField["options"]>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ key?: string; text: string } | null>(null);
  useEffect(() => { kind.options?.().then(setOptions).catch(() => undefined); }, [kind]);

  const set = (key: string, value: unknown) => { setForm((before) => ({ ...before, [key]: value })); if (error?.key === key) setError(null); };

  async function save() {
    const problem = firstProblem(kind, form);
    if (problem) { setError({ key: problem.key, text: say(isGerman, problem.text) }); document.getElementById(`entry-${problem.key}`)?.scrollIntoView({ block: "center" }); return; }
    setBusy(true);
    setError(null);
    try {
      const input = fromForm(kind, form);
      if (entry) await kind.update(entry.id, input); else await kind.create(input);
      await onSaved(String(input.title));
    } catch (e) {
      setError({ text: errorText(e, isGerman ? "Speichern hat nicht geklappt. Bitte noch einmal versuchen." : "Saving failed. Please try again.") });
      setBusy(false);
    }
  }

  function render(field: EntryField) {
    const label = say(isGerman, field.label);
    const hint = field.hint ? say(isGerman, field.hint) : undefined;
    const optional = field.required ? undefined : isGerman ? "freiwillig" : "optional";
    const value = form[field.key];
    const wrong = error?.key === field.key;
    const common = { id: `entry-${field.key}`, className: "ops-input", "aria-invalid": wrong || undefined };
    const wide = field.type === "text" || field.type === "area";
    let control;
    switch (field.type) {
      case "toggle":
        return <div key={field.key} className="is-wide"><OpsToggle checked={Boolean(value)} onChange={(next) => set(field.key, next)} title={label} text={hint} /></div>;
      case "people":
        return <div key={field.key} id={common.id} className="ops-field is-wide" role="group" aria-label={label}><span className="ops-field-label">{label}</span>
          <EmployeePicker selected={(value as number[]) || []} onChange={(next) => set(field.key, next)} addLabel={isGerman ? "Person hinzufügen …" : "Add a person …"} searchPlaceholder={isGerman ? "Name suchen …" : "Search name …"} noResultsLabel={isGerman ? "Niemand gefunden" : "Nobody found"} emptyLabel={isGerman ? "Noch niemand ausgewählt" : "Nobody chosen yet"} />
          {wrong ? <span className="ops-field-error">{error?.text}</span> : null}</div>;
      case "priority":
        return <div key={field.key} className="ops-field"><span className="ops-field-label">{label}</span>
          <OpsSwitch label={label} value={String(value || "normal")} onChange={(next) => set(field.key, next)} options={Object.entries(PRIORITY_WORDS).map(([id, words]) => ({ id, label: say(isGerman, words) }))} /></div>;
      case "area": control = <textarea {...common} rows={3} maxLength={field.max} value={String(value ?? "")} onChange={(event) => set(field.key, event.target.value)} />; break;
      case "date": case "endOfDay": control = <input {...common} type="date" value={String(value ?? "")} onChange={(event) => set(field.key, event.target.value)} />; break;
      case "choice": case "person": {
        const list = field.type === "person" ? people.map((person) => ({ value: String(person.id), label: { de: person.name, en: person.name } })) : field.options || options[field.key] || [];
        if (field.type === "choice" && list.length === 0) return null;
        control = <select {...common} value={String(value ?? "")} onChange={(event) => set(field.key, event.target.value)}>
          {field.required ? null : <option value="">{isGerman ? "Nicht festgelegt" : "Not set"}</option>}
          {list.map((option) => <option key={option.value} value={option.value}>{say(isGerman, option.label)}</option>)}
        </select>;
        break;
      }
      default: control = <input {...common} maxLength={field.max} value={String(value ?? "")} onChange={(event) => set(field.key, event.target.value)} />;
    }
    return <OpsField key={field.key} label={label} hint={hint} optional={optional} wide={wide}>{control}{wrong ? <span className="ops-field-error">{error?.text}</span> : null}</OpsField>;
  }

  return (
    <OpsDialog title={say(isGerman, entry ? kind.edit : kind.add)} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" onClick={onClose}>{isGerman ? "Abbrechen" : "Cancel"}</OpsButton><OpsButton busy={busy} onClick={() => void save()}>{isGerman ? "Speichern" : "Save"}</OpsButton></>}>
      <div className="ops-stack">
        <div className="ops-form">{kind.fields.filter((field) => !field.more).map(render)}</div>
        <OpsMore label={isGerman ? "Weitere Angaben" : "More details"}><div className="ops-form">{kind.fields.filter((field) => field.more).map(render)}</div></OpsMore>
        {error && !error.key ? <OpsNotice tone="critical">{error.text}</OpsNotice> : null}
      </div>
    </OpsDialog>
  );
}
