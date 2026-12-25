import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, MessageSquarePlus, MessagesSquare, Monitor, Pencil, Plus, RefreshCw, RotateCcw, Search, Trash2, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  addMeetingEntry, createMeetingTopic, deleteMeetingEntry, deleteMeetingTopic, readMeetingTopics, updateMeetingEntry, updateMeetingTopic,
  type MeetingEntry, type MeetingEntryInput, type MeetingTopic,
} from "../../api/operations";
import { loadEmployees, type EmployeeOption } from "../shared/EmployeePicker";
import { dayWord } from "./opsModel";
import { OpsButton, OpsDialog, OpsEmpty, OpsField, OpsIntro, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch, OpsToggle } from "./OpsKit";
import { findTopics, groupByMeeting, initialsOf, localDay, spokenName, visibleEntries } from "./meetingModel";
import { LoadFailed } from "./TodayBoard";
import { errorText, useOpsData } from "./useOpsData";
import "../../styles/meeting.css";

/* ------------------------------------------------------------------ */
/* Meeting: which topic, who said what, and what has happened since.   */
/* Everybody may read and add; own words can only be changed by their  */
/* author or the Operations administration (checked by the server).    */
/* ------------------------------------------------------------------ */

type Kind = MeetingEntry["kind"];
type Draft = { speaker: string; body: string };
type Notice = { tone: "good" | "critical"; text: string };
const SPEAKERS = "meeting-speakers";

export default function MeetingBoard({ isGerman }: { isGerman: boolean }) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const { user } = useAuth();
  const { data, failed, reload } = useOpsData(readMeetingTopics, "meeting");
  const [people, setPeople] = useState<EmployeeOption[]>([]);
  const [view, setView] = useState<"open" | "done">("open");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<{ topic: MeetingTopic | null } | null>(null);
  const [removing, setRemoving] = useState<{ topic: MeetingTopic; entry?: MeetingEntry } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => { loadEmployees().then(setPeople).catch(() => setPeople([])); }, []);

  const names = useMemo(() => new Map(people.map((person) => [spokenName(person.name), person])), [people]);
  /** A known name is stored with the person; a guest stays plain text. */
  const toInput = (kind: Kind, draft: Draft): MeetingEntryInput => {
    const person = names.get(draft.speaker.trim());
    return { kind, speakerName: person?.name ?? draft.speaker.trim(), speakerUserId: person?.id ?? null, body: draft.body.trim() };
  };
  const ownName = useMemo(() => {
    const own = spokenName(user?.displayName || "");
    return names.has(own) ? own : "";
  }, [names, user?.displayName]);

  const topics = data || [];
  const open = topics.filter((topic) => topic.status === "open");
  const shown = findTopics(view === "open" ? open : topics.filter((topic) => topic.status === "done"), search);

  async function run(work: () => Promise<unknown>, done: string): Promise<string | null> {
    try {
      await work();
      await reload();
      setNotice({ tone: "good", text: done });
      return null;
    } catch (error) {
      return errorText(error, t("Das hat nicht geklappt. Bitte noch einmal versuchen.", "That did not work. Please try again."));
    }
  }
  const quick = async (work: () => Promise<unknown>, done: string) => {
    const problem = await run(work, done);
    if (problem) setNotice({ tone: "critical", text: problem });
  };

  const add = <OpsButton icon={Plus} onClick={() => setForm({ topic: null })}>{t("Neues Thema", "New topic")}</OpsButton>;
  return (
    <>
      <OpsIntro icon={MessagesSquare} title={t("Meeting", "Meeting")} text={t("Haltet fest, worüber ihr gesprochen habt und wer was gesagt hat. Gibt es später etwas Neues, ergänzt ihr ein Update.", "Note what you talked about and who said what. When there is news later, add an update.")} action={add} />
      <datalist id={SPEAKERS}>{[...names.keys()].map((name) => <option key={name} value={name} />)}</datalist>
      {notice ? <OpsNotice tone={notice.tone} onRetry={() => setNotice(null)} retryLabel={t("Ausblenden", "Hide")}>{notice.text}</OpsNotice> : null}
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!data ? (failed ? null : <OpsSkeleton rows={3} tall />) : topics.length === 0 ? (
        <OpsEmpty icon={MessagesSquare} title={t("Noch kein Thema eingetragen", "No topic yet")} text={t("Lege im nächsten Meeting das erste Thema an. Das dauert nur einen Moment.", "Add the first topic in your next meeting. It only takes a moment.")} action={add} />
      ) : (
        <>
          <div className="ops-bar">
            <OpsSwitch label={t("Anzeigen", "Show")} value={view} onChange={setView} options={[
              { id: "open", label: t("Offen", "Open"), count: open.length }, { id: "done", label: t("Erledigt", "Done"), count: topics.length - open.length },
            ]} />
            <label className="plan-search"><Search aria-hidden="true" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Thema, Name oder Text suchen …", "Search topic, name or text …")} aria-label={t("Meeting durchsuchen", "Search meeting notes")} /></label>
          </div>
          {shown.length === 0 ? <OpsEmpty icon={MessagesSquare} title={search.trim() ? t("Nichts gefunden", "Nothing found") : view === "open" ? t("Alle Themen sind erledigt", "All topics are done") : t("Noch nichts erledigt", "Nothing done yet")} /> : groupByMeeting(shown).map((group) => (
            <section key={group.date} className="meet-day">
              <h2><span>{t("Meeting", "Meeting")} {dayWord(group.date, isGerman)}</span><small>{new Date(`${group.date}T12:00:00`).toLocaleDateString(isGerman ? "de-DE" : "en-US", { day: "numeric", month: "long", year: "numeric" })}</small></h2>
              {group.topics.map((topic) => (
                <TopicCard key={topic.id} topic={topic} isGerman={isGerman} ownName={ownName} searching={Boolean(search.trim())}
                  onEdit={() => setForm({ topic })} onRemove={(entry) => setRemoving({ topic, entry })}
                  onStatus={() => void quick(() => updateMeetingTopic(topic.id, { status: topic.status === "open" ? "done" : "open" }), topic.status === "open" ? t(`„${topic.title}“ ist erledigt.`, `“${topic.title}” is done.`) : t(`„${topic.title}“ ist wieder offen.`, `“${topic.title}” is open again.`))}
                  onTv={() => void quick(() => updateMeetingTopic(topic.id, { visibilityTv: !topic.visibilityTv }), topic.visibilityTv ? t(`„${topic.title}“ wird nicht mehr auf dem TV gezeigt.`, `“${topic.title}” is no longer shown on the TV.`) : t(`„${topic.title}“ erscheint gleich auf dem TV.`, `“${topic.title}” will appear on the TV shortly.`))}
                  onAdd={(kind, draft) => run(() => addMeetingEntry(topic.id, toInput(kind, draft)), kind === "update" ? t("Das Update ist eingetragen.", "The update is added.") : t("Der Beitrag ist eingetragen.", "The contribution is added."))}
                  onChange={(entry, draft) => run(() => updateMeetingEntry(entry.id, toInput(entry.kind, draft)), t("Die Änderung ist gespeichert.", "The change is saved."))} />
              ))}
            </section>
          ))}
        </>
      )}
      {form ? <TopicForm topic={form.topic} ownName={ownName} isGerman={isGerman} onClose={() => setForm(null)}
        onSave={async (values, drafts) => {
          const topic = form.topic;
          const problem = await run(() => topic ? updateMeetingTopic(topic.id, values) : createMeetingTopic({ ...values, entries: drafts.map((draft) => toInput("statement", draft)) }), t(`„${values.title}“ ist gespeichert.`, `“${values.title}” is saved.`));
          if (!problem) { setForm(null); if (!topic) { setView("open"); setSearch(""); } }
          return problem;
        }} /> : null}
      {removing ? <RemoveDialog removing={removing} isGerman={isGerman} onClose={() => setRemoving(null)}
        onConfirm={async () => {
          const problem = await run(() => removing.entry ? deleteMeetingEntry(removing.entry.id) : deleteMeetingTopic(removing.topic.id), t("Der Eintrag ist gelöscht.", "The entry is deleted."));
          if (!problem) setRemoving(null);
          return problem;
        }} /> : null}
    </>
  );
}

/* ------------------------------ one topic ------------------------------ */

function TopicCard({ topic, isGerman, ownName, searching, onEdit, onRemove, onStatus, onTv, onAdd, onChange }: {
  topic: MeetingTopic; isGerman: boolean; ownName: string; searching: boolean;
  onEdit: () => void; onRemove: (entry?: MeetingEntry) => void; onStatus: () => void; onTv: () => void;
  onAdd: (kind: Kind, draft: Draft) => Promise<string | null>; onChange: (entry: MeetingEntry, draft: Draft) => Promise<string | null>;
}) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const [adding, setAdding] = useState<Kind | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const { shown, hidden } = visibleEntries(topic.entries, all || searching);
  const updates = topic.entries.filter((entry) => entry.kind === "update").length;
  const done = topic.status === "done";
  return (
    <article className={`ops-card meet-topic ${done ? "is-done" : ""}`}>
      <header>
        <div>
          <h3>{topic.title}</h3>
          <div className="ops-item-facts">
            <OpsPill tone={done ? "good" : "info"}>{done ? t("Erledigt", "Done") : t("Offen", "Open")}</OpsPill>
            {updates ? <span className="ops-fact"><RefreshCw aria-hidden="true" />{updates === 1 ? "1 Update" : `${updates} Updates`}</span> : null}
          </div>
        </div>
        <div className="ops-item-side">
          {done ? null : (
            <button type="button" className="meet-tv" role="switch" aria-checked={topic.visibilityTv} onClick={onTv} title={topic.visibilityTv ? t("Nicht mehr auf dem TV zeigen", "Stop showing on the TV") : t("Auf dem TV zeigen", "Show on the TV")}>
              <Monitor aria-hidden="true" /><span>{topic.visibilityTv ? t("Auf dem TV", "On the TV") : t("Auf TV zeigen", "Show on TV")}</span><i aria-hidden="true" />
            </button>
          )}
          {topic.mayChange ? <>
            <button type="button" className="ops-icon-btn" onClick={onEdit} title={t("Thema ändern", "Change topic")} aria-label={`${t("Thema ändern", "Change topic")}: ${topic.title}`}><Pencil /></button>
            <button type="button" className="ops-icon-btn" onClick={() => onRemove()} title={t("Thema löschen", "Delete topic")} aria-label={`${t("Thema löschen", "Delete topic")}: ${topic.title}`}><Trash2 /></button>
          </> : null}
        </div>
      </header>
      <ol className="meet-thread">
        {shown.map((entry, i) => {
          const name = spokenName(entry.speakerName);
          return (
            <li key={entry.id} className={entry.kind === "update" ? "is-update" : ""}>
              <span className="meet-face" aria-hidden="true">{entry.kind === "update" ? <RefreshCw /> : initialsOf(entry.speakerName)}</span>
              {editing === entry.id ? (
                <Composer kind={entry.kind} isGerman={isGerman} start={{ speaker: name, body: entry.body }} saveLabel={t("Speichern", "Save")} onCancel={() => setEditing(null)}
                  onSave={async (draft) => { const problem = await onChange(entry, draft); if (!problem) setEditing(null); return problem; }} />
              ) : (
                <div className="meet-words">
                  <div className="meet-who">
                    {entry.kind === "update" ? <em>Update</em> : null}
                    <b>{name}</b>
                    <time dateTime={entry.createdAt}>{dayWord(entry.createdAt, isGerman)}, {new Date(entry.createdAt).toLocaleTimeString(isGerman ? "de-DE" : "en-US", { hour: "2-digit", minute: "2-digit" })}</time>
                    {entry.editedAt ? <small>{t("geändert", "edited")}</small> : null}
                    {entry.mayChange ? <span className="meet-tools">
                      <button type="button" onClick={() => setEditing(entry.id)} title={t("Ändern", "Change")} aria-label={t(`Beitrag von ${name} ändern`, `Change contribution of ${name}`)}><Pencil /></button>
                      {topic.entries.length > 1 ? <button type="button" onClick={() => onRemove(entry)} title={t("Löschen", "Delete")} aria-label={t(`Beitrag von ${name} löschen`, `Delete contribution of ${name}`)}><Trash2 /></button> : null}
                    </span> : null}
                  </div>
                  <p>{entry.body}</p>
                </div>
              )}
              {hidden > 0 && i === 0 ? <button type="button" className="meet-more" onClick={() => setAll(true)}>{t(`${hidden} weitere Beiträge anzeigen`, `Show ${hidden} more`)}</button> : null}
            </li>
          );
        })}
      </ol>
      {adding ? (
        <div className="meet-compose">
          <Composer key={adding} kind={adding} isGerman={isGerman} start={{ speaker: ownName, body: "" }} saveLabel={adding === "update" ? t("Update eintragen", "Add update") : t("Beitrag eintragen", "Add contribution")} onCancel={() => setAdding(null)}
            onSave={async (draft) => { const problem = await onAdd(adding, draft); if (!problem) setAdding(null); return problem; }} />
        </div>
      ) : (
        <footer>
          {done ? null : <>
            <OpsButton kind="plain" icon={RefreshCw} onClick={() => setAdding("update")}>{t("Update hinzufügen", "Add update")}</OpsButton>
            <OpsButton kind="quiet" icon={MessageSquarePlus} onClick={() => setAdding("statement")}>{t("Beitrag ergänzen", "Add contribution")}</OpsButton>
          </>}
          <OpsButton kind="quiet" className="is-end" icon={done ? RotateCcw : CheckCircle2} onClick={onStatus}>{done ? t("Wieder öffnen", "Open again") : t("Als erledigt markieren", "Mark as done")}</OpsButton>
        </footer>
      )}
    </article>
  );
}

/* ----------------------------- writing ----------------------------- */

const missing = (draft: Draft, isGerman: boolean): { field: keyof Draft; text: string } | null =>
  !draft.speaker.trim() ? { field: "speaker", text: isGerman ? "Bitte eintragen, wer es gesagt hat." : "Please enter who said it." }
    : !draft.body.trim() ? { field: "body", text: isGerman ? "Bitte eintragen, was gesagt wurde." : "Please enter what was said." } : null;

function WordsFields({ kind, draft, isGerman, problem, autoFocus, onChange }: {
  kind: Kind; draft: Draft; isGerman: boolean; problem?: keyof Draft; autoFocus?: boolean; onChange: (next: Draft) => void;
}) {
  const update = kind === "update";
  return (
    <div className="meet-fields">
      <OpsField label={update ? (isGerman ? "Von wem?" : "By whom?") : (isGerman ? "Wer hat es gesagt?" : "Who said it?")}>
        <input className="ops-input" list={SPEAKERS} maxLength={160} autoComplete="off" value={draft.speaker} aria-invalid={problem === "speaker" || undefined}
          autoFocus={autoFocus && !draft.speaker} placeholder={isGerman ? "Name eingeben" : "Enter a name"} onChange={(event) => onChange({ ...draft, speaker: event.target.value })} />
      </OpsField>
      <OpsField label={update ? (isGerman ? "Was ist neu?" : "What is new?") : (isGerman ? "Was wurde gesagt?" : "What was said?")}>
        <textarea className="ops-input" rows={3} maxLength={2000} value={draft.body} aria-invalid={problem === "body" || undefined}
          autoFocus={autoFocus && Boolean(draft.speaker)} onChange={(event) => onChange({ ...draft, body: event.target.value })} />
      </OpsField>
    </div>
  );
}

function Composer({ kind, start, isGerman, saveLabel, onSave, onCancel }: {
  kind: Kind; start: Draft; isGerman: boolean; saveLabel: string; onSave: (draft: Draft) => Promise<string | null>; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: keyof Draft; text: string } | null>(null);
  async function save() {
    const gap = missing(draft, isGerman);
    if (gap) { setError(gap); return; }
    setBusy(true);
    const problem = await onSave(draft);
    if (problem) { setError({ text: problem }); setBusy(false); }
  }
  return (
    <div className="ops-stack meet-composer">
      <WordsFields kind={kind} draft={draft} isGerman={isGerman} problem={error?.field} autoFocus onChange={(next) => { setDraft(next); setError(null); }} />
      {error ? <span className="ops-field-error" role="alert">{error.text}</span> : null}
      <div className="meet-actions">
        <OpsButton busy={busy} onClick={() => void save()}>{saveLabel}</OpsButton>
        <OpsButton kind="quiet" disabled={busy} onClick={onCancel}>{isGerman ? "Abbrechen" : "Cancel"}</OpsButton>
      </div>
    </div>
  );
}

function TopicForm({ topic, ownName, isGerman, onClose, onSave }: {
  topic: MeetingTopic | null; ownName: string; isGerman: boolean; onClose: () => void;
  onSave: (values: { title: string; meetingDate: string; visibilityTv: boolean }, drafts: Draft[]) => Promise<string | null>;
}) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const [title, setTitle] = useState(topic?.title ?? "");
  const [date, setDate] = useState(topic?.meetingDate ?? localDay());
  const [tv, setTv] = useState(topic?.visibilityTv ?? false);
  const [drafts, setDrafts] = useState<Draft[]>(topic ? [] : [{ speaker: ownName, body: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ row?: number; field?: keyof Draft | "title" | "date"; text: string } | null>(null);
  const setDraft = (row: number, next: Draft) => { setDrafts((before) => before.map((draft, i) => (i === row ? next : draft))); setError(null); };

  async function save() {
    if (!title.trim()) { setError({ field: "title", text: t("Bitte ein Thema eingeben.", "Please enter a topic.") }); return; }
    if (!date) { setError({ field: "date", text: t("Bitte das Datum des Meetings wählen.", "Please choose the date of the meeting.") }); return; }
    // An extra row nobody filled in is simply left out.
    const used = drafts.filter((draft, i) => i === 0 || draft.speaker.trim() || draft.body.trim());
    for (const [row, draft] of drafts.entries()) {
      const gap = used.includes(draft) ? missing(draft, isGerman) : null;
      if (gap) { setError({ row, ...gap }); return; }
    }
    setBusy(true);
    const problem = await onSave({ title: title.trim(), meetingDate: date, visibilityTv: tv }, used);
    if (problem) { setError({ text: problem }); setBusy(false); }
  }

  const wrong = (field: string) => (error?.field === field ? <span className="ops-field-error" role="alert">{error.text}</span> : null);
  return (
    <OpsDialog title={topic ? t("Thema ändern", "Change topic") : t("Neues Thema", "New topic")} onClose={onClose} closeLabel={t("Schließen", "Close")} wide={!topic}
      footer={<><OpsButton kind="plain" onClick={onClose}>{t("Abbrechen", "Cancel")}</OpsButton><OpsButton busy={busy} onClick={() => void save()}>{t("Speichern", "Save")}</OpsButton></>}>
      <div className="ops-stack">
        <div className="meet-head-fields">
          <OpsField label={t("Worum ging es?", "What was it about?")}>
            <input className="ops-input" data-autofocus maxLength={160} value={title} aria-invalid={error?.field === "title" || undefined} placeholder={t("Zum Beispiel: Aufzug im Lager", "For example: lift in the warehouse")} onChange={(event) => { setTitle(event.target.value); setError(null); }} />
            {wrong("title")}
          </OpsField>
          <OpsField label={t("Meeting am", "Meeting on")}>
            <input className="ops-input" type="date" value={date} aria-invalid={error?.field === "date" || undefined} onChange={(event) => { setDate(event.target.value); setError(null); }} />
            {wrong("date")}
          </OpsField>
        </div>
        {drafts.map((draft, row) => (
          <div key={row} className="meet-draft">
            <WordsFields kind="statement" draft={draft} isGerman={isGerman} problem={error?.row === row ? error.field as keyof Draft : undefined} onChange={(next) => setDraft(row, next)} />
            {row > 0 ? <button type="button" className="ops-icon-btn" onClick={() => { setDrafts((before) => before.filter((_, i) => i !== row)); setError(null); }} title={t("Diese Zeile entfernen", "Remove this row")} aria-label={t("Diese Zeile entfernen", "Remove this row")}><X /></button> : null}
            {error?.row === row ? <span className="ops-field-error" role="alert">{error.text}</span> : null}
          </div>
        ))}
        {topic ? null : <div><OpsButton kind="plain" icon={Plus} onClick={() => setDrafts((before) => [...before, { speaker: "", body: "" }])}>{t("Noch jemand hat etwas gesagt", "Somebody else said something")}</OpsButton></div>}
        <OpsToggle checked={tv} onChange={setTv} title={t("Auf dem TV zeigen", "Show on the TV")} text={t("Das Thema erscheint im TV-Modus, solange es offen ist.", "The topic is shown in TV mode as long as it is open.")} />
        {error && !error.field ? <OpsNotice tone="critical">{error.text}</OpsNotice> : null}
      </div>
    </OpsDialog>
  );
}

function RemoveDialog({ removing, isGerman, onClose, onConfirm }: { removing: { topic: MeetingTopic; entry?: MeetingEntry }; isGerman: boolean; onClose: () => void; onConfirm: () => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { topic, entry } = removing;
  const count = topic.entries.length;
  const text = entry
    ? (isGerman ? `Der Beitrag von ${spokenName(entry.speakerName)} wird gelöscht und kann nicht zurückgeholt werden.` : `The contribution of ${spokenName(entry.speakerName)} will be deleted and cannot be restored.`)
    : (isGerman ? `„${topic.title}“ wird mit ${count === 1 ? "dem Beitrag" : `allen ${count} Beiträgen`} gelöscht und kann nicht zurückgeholt werden. Wenn es nur erledigt ist, markiere es stattdessen als erledigt.` : `“${topic.title}” will be deleted with ${count === 1 ? "its contribution" : `all ${count} contributions`} and cannot be restored. If it is simply done, mark it as done instead.`);
  return (
    <OpsDialog title={isGerman ? "Wirklich löschen?" : "Really delete?"} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" data-autofocus onClick={onClose}>{isGerman ? "Behalten" : "Keep"}</OpsButton>
        <OpsButton kind="danger" className="is-solid-danger" icon={Trash2} busy={busy} onClick={async () => { setBusy(true); const problem = await onConfirm(); if (problem) { setError(problem); setBusy(false); } }}>{isGerman ? "Endgültig löschen" : "Delete for good"}</OpsButton></>}>
      <p>{text}</p>
      {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
    </OpsDialog>
  );
}
