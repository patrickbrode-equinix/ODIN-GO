import { useEffect, useId, useMemo, useState } from "react";
import { CalendarDays, CircleCheck, FolderKanban, Gauge, Pencil, Plus, RotateCcw, Search, Trash2, TriangleAlert, UserRound, UsersRound } from "lucide-react";
import { api } from "../../api/api";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { SearchableSelect, matchesSearch } from "../ui/SearchableSelect";
import { OpsButton, OpsDialog, OpsEmpty, OpsField, OpsIntro, OpsMore, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch } from "../operations/OpsKit";
import { useQuestion } from "../operations/OpsConfirm";
import { spokenName } from "../operations/meetingModel";
import { useOpsData } from "../operations/useOpsData";
import { dayKey, daysLeft, dueWords, healthOf, isDone, needsHelp, nextDue, percentOf, sortProjects, type Project } from "./projectModel";
import "../../styles/projects-polls.css";

type View = "running" | "help" | "done";
type Notice = { tone: "good" | "critical"; text: string; undo?: () => void };

const dateText = (value: string, isGerman: boolean) => new Date(`${dayKey(value)}T12:00:00`).toLocaleDateString(isGerman ? "de-DE" : "en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });

export function ProjectsPanel() {
  const isGerman = useLanguage().language === "de";
  const { data, setData, failed, reload } = useOpsData<Project[]>(async () => (await api.get("/projects")).data, "projects");
  const [employees, setEmployees] = useState<string[]>([]);
  const [view, setView] = useState<View>("running");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<{ project: Project | null } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const { ask, question } = useQuestion(isGerman);

  useEffect(() => {
    api.get("/projects/employees").then(({ data: result }) => setEmployees(Array.isArray(result?.employees) ? result.employees : [])).catch(() => setEmployees([]));
  }, []);

  const all = useMemo(() => sortProjects(data || []), [data]);
  const running = all.filter((project) => !isDone(project));
  const help = running.filter((project) => needsHelp(healthOf(project, isGerman)));
  const done = all.filter(isDone);
  const next = nextDue(running);
  const list = { running, help, done }[view];
  const shown = list.filter((project) => matchesSearch([project.name, project.description, spokenName(project.responsible || ""), ...(project.participants || [])].join(" "), search));

  const put = (project: Project) => setData((before) => (before || []).map((entry) => (entry.id === project.id ? project : entry)));

  /** Returns true when it is saved, so an open editor knows whether it may close. */
  async function change(project: Project, input: Partial<Project>, message: string, undo?: Partial<Project>): Promise<boolean> {
    setBusyId(project.id);
    try {
      put((await api.patch(`/projects/${project.id}`, input)).data);
      setNotice({ tone: "good", text: message, undo: undo ? () => void change(project, undo, isGerman ? `„${project.name}“ läuft wieder.` : `“${project.name}” is running again.`) : undefined });
      return true;
    } catch {
      setNotice({ tone: "critical", text: isGerman ? "Die Änderung wurde nicht gespeichert. Bitte versuche es noch einmal." : "The change was not saved. Please try again." });
      return false;
    } finally { setBusyId(null); }
  }

  async function remove(project: Project) {
    const yes = await ask({
      title: isGerman ? "Projekt löschen?" : "Delete project?",
      text: isGerman ? `„${project.name}“ wird endgültig gelöscht und lässt sich nicht zurückholen. Ist es nur fertig, schließe es stattdessen ab.` : `“${project.name}” will be deleted for good and cannot be restored. If it is simply finished, complete it instead.`,
      yes: isGerman ? "Endgültig löschen" : "Delete for good", no: isGerman ? "Behalten" : "Keep", danger: true,
    });
    if (!yes) return;
    try {
      await api.delete(`/projects/${project.id}`);
      setData((before) => (before || []).filter((entry) => entry.id !== project.id));
      setNotice({ tone: "good", text: isGerman ? `„${project.name}“ ist gelöscht.` : `“${project.name}” is deleted.` });
    } catch {
      setNotice({ tone: "critical", text: isGerman ? "Das Projekt konnte nicht gelöscht werden. Bitte versuche es noch einmal." : "The project could not be deleted. Please try again." });
    }
  }

  const addButton = <OpsButton icon={Plus} onClick={() => setForm({ project: null })}>{isGerman ? "Neues Projekt" : "New project"}</OpsButton>;
  const empty: Record<View, [string, string | undefined]> = isGerman
    ? { running: ["Gerade läuft kein Projekt", "Lege das erste an. Du brauchst nur einen Titel und eine zuständige Person."], help: ["Es hakt nirgends", "Kein Projekt ist überfällig, im Rückstand oder ohne zuständige Person."], done: ["Noch nichts abgeschlossen", "Fertige Projekte findest du später hier."] }
    : { running: ["No project is running", "Create the first one. You only need a title and a person in charge."], help: ["Nothing is stuck", "No project is overdue, behind or without a person in charge."], done: ["Nothing completed yet", "You will find finished projects here."] };

  return (
    <div className="ops-page">
      <OpsIntro icon={FolderKanban} title={isGerman ? "Projekte" : "Projects"} text={isGerman ? "Was läuft, wie weit es ist und wer sich darum kümmert." : "What is running, how far it is and who takes care of it."} action={addButton} />
      {notice ? <div className="pp-notice"><OpsNotice tone={notice.tone} onRetry={() => { const undo = notice.undo; setNotice(null); undo?.(); }} retryLabel={notice.undo ? (isGerman ? "Rückgängig machen" : "Undo") : isGerman ? "Ausblenden" : "Hide"}>{notice.text}</OpsNotice></div> : null}
      {failed ? <OpsNotice tone="critical" onRetry={() => void reload()} retryLabel={isGerman ? "Noch einmal versuchen" : "Try again"}>{isGerman ? "Die Projekte konnten nicht geladen werden." : "The projects could not be loaded."}</OpsNotice> : null}
      {!data ? (failed ? null : <OpsSkeleton rows={4} tall />) : (
        <>
          {running.length > 0 ? (
            <dl className="ops-card pj-summary">
              <div><dt><Gauge aria-hidden="true" />{isGerman ? "Laufen gerade" : "Running now"}</dt><dd className="is-number">{running.length}</dd></div>
              <div className={help.length ? "tone-warning" : "tone-good"}><dt>{help.length ? <TriangleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}{isGerman ? "Hier hakt es" : "Stuck"}</dt><dd className="is-number">{help.length}</dd></div>
              <div><dt><CalendarDays aria-hidden="true" />{isGerman ? "Als Nächstes fällig" : "Due next"}</dt>
                <dd>{next ? <><b>{next.name}</b><small>{dateText(next.expected_done!, isGerman)}, {dueWords(daysLeft(next)!, isGerman)}</small></> : <small>{isGerman ? "Kein Projekt hat einen kommenden Termin." : "No project has an upcoming date."}</small>}</dd></div>
            </dl>
          ) : null}
          {all.length > 0 ? (
            <div className="ops-bar">
              <OpsSwitch<View> label={isGerman ? "Projekte anzeigen" : "Show projects"} value={view} onChange={setView} options={[
                { id: "running", label: isGerman ? "Laufend" : "Running", count: running.length },
                { id: "help", label: isGerman ? "Hier hakt es" : "Stuck", count: help.length },
                { id: "done", label: isGerman ? "Abgeschlossen" : "Completed", count: done.length },
              ]} />
              {all.length > 5 || search ? <label className="plan-search"><Search aria-hidden="true" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isGerman ? "Projekt oder Person suchen" : "Search project or person"} aria-label={isGerman ? "Projekt oder Person suchen" : "Search project or person"} /></label> : null}
            </div>
          ) : null}
          {shown.length > 0 ? (
            <div className="pj-grid">
              {shown.map((project) => <ProjectCard key={project.id} project={project} isGerman={isGerman} busy={busyId === project.id} onChange={change} onEdit={() => setForm({ project })} onRemove={() => void remove(project)} />)}
            </div>
          ) : search && list.length > 0 ? (
            <OpsEmpty icon={Search} title={isGerman ? "Nichts gefunden" : "Nothing found"} text={isGerman ? `Kein Projekt passt zu „${search}“.` : `No project matches “${search}”.`} action={<OpsButton kind="plain" onClick={() => setSearch("")}>{isGerman ? "Suche leeren" : "Clear search"}</OpsButton>} />
          ) : (
            <OpsEmpty icon={view === "help" ? CircleCheck : FolderKanban} title={empty[view][0]} text={empty[view][1]} action={view === "running" ? addButton : undefined} />
          )}
        </>
      )}
      {form ? <ProjectForm project={form.project} employees={employees} isGerman={isGerman} onClose={() => setForm(null)} onSaved={(saved, created) => {
        if (created) { setData((before) => [saved, ...(before || [])]); setView("running"); setSearch(""); } else put(saved);
        setForm(null);
        setNotice({ tone: "good", text: isGerman ? `„${saved.name}“ ist gespeichert.` : `“${saved.name}” is saved.` });
      }} /> : null}
      {question}
    </div>
  );
}

function ProjectCard({ project, isGerman, busy, onChange, onEdit, onRemove }: {
  project: Project; isGerman: boolean; busy: boolean; onEdit: () => void; onRemove: () => void;
  onChange: (project: Project, input: Partial<Project>, message: string, undo?: Partial<Project>) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const titleId = useId();
  const health = healthOf(project, isGerman);
  const done = isDone(project);
  const percent = draft ?? percentOf(project);
  const left = done ? null : daysLeft(project);
  const people = project.participants || [];

  return (
    <article className={`ops-card pj-card tone-${health.tone}`} aria-labelledby={titleId}>
      <header>
        <OpsPill tone={health.tone}>{health.label}</OpsPill>
        <div className="pj-tools">
          <button type="button" className="ops-icon-btn" onClick={onEdit} title={isGerman ? "Projekt ändern" : "Change project"} aria-label={`${isGerman ? "Projekt ändern" : "Change project"}: ${project.name}`}><Pencil /></button>
          <button type="button" className="ops-icon-btn" onClick={onRemove} title={isGerman ? "Projekt löschen" : "Delete project"} aria-label={`${isGerman ? "Projekt löschen" : "Delete project"}: ${project.name}`}><Trash2 /></button>
        </div>
      </header>
      <h2 id={titleId}>{project.name}</h2>
      {project.description ? <p className="pj-text">{project.description}</p> : null}

      <div className="pj-progress">
        <span>{isGerman ? "Fortschritt" : "Progress"}</span><b>{percent}&nbsp;%</b>
        {draft === null
          ? <div className="pp-track" role="progressbar" aria-label={isGerman ? `Fortschritt von ${project.name}` : `Progress of ${project.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ width: `${percent}%` }} /></div>
          : <input type="range" autoFocus min={0} max={100} step={5} value={draft} onChange={(event) => setDraft(Number(event.target.value))} aria-label={isGerman ? `Fortschritt von ${project.name} in Prozent` : `Progress of ${project.name} in percent`} />}
      </div>
      {health.reason ? <p className="pj-reason">{health.reason}</p> : null}

      <ul className="pj-facts">
        <li><UserRound aria-hidden="true" /><span>{project.responsible ? <><b>{spokenName(project.responsible)}</b> {isGerman ? "kümmert sich" : "is in charge"}</> : isGerman ? "Noch niemand zuständig" : "Nobody in charge yet"}</span></li>
        <li><CalendarDays aria-hidden="true" /><span>{project.expected_done ? <><b>{dateText(project.expected_done, isGerman)}</b>{left !== null ? ` (${left < 0 ? (isGerman ? "überfällig " : "overdue ") : ""}${dueWords(left, isGerman)})` : ""}</> : isGerman ? "Kein Termin festgelegt" : "No date set"}</span></li>
        {people.length ? <li><UsersRound aria-hidden="true" /><span>{isGerman ? "Mit dabei: " : "Also involved: "}{people.map(spokenName).join(", ")}</span></li> : null}
      </ul>

      <footer>
        {draft !== null ? (
          <>
            <OpsButton busy={busy} onClick={async () => { if (await onChange(project, { progress: draft }, isGerman ? `„${project.name}“ steht jetzt bei ${draft} %.` : `“${project.name}” is now at ${draft}%.`)) setDraft(null); }}>{isGerman ? "Speichern" : "Save"}</OpsButton>
            <OpsButton kind="plain" onClick={() => setDraft(null)}>{isGerman ? "Abbrechen" : "Cancel"}</OpsButton>
          </>
        ) : done ? (
          <OpsButton kind="plain" icon={RotateCcw} busy={busy} onClick={() => void onChange(project, { status: "active" }, isGerman ? `„${project.name}“ läuft wieder.` : `“${project.name}” is running again.`)}>{isGerman ? "Wieder öffnen" : "Reopen"}</OpsButton>
        ) : (
          <>
            <OpsButton kind="plain" disabled={busy} onClick={() => setDraft(percentOf(project))}>{isGerman ? "Fortschritt ändern" : "Change progress"}</OpsButton>
            <OpsButton kind="plain" icon={CircleCheck} busy={busy} onClick={() => void onChange(project, { progress: 100, status: "completed" }, isGerman ? `„${project.name}“ ist abgeschlossen.` : `“${project.name}” is completed.`, { progress: project.progress, status: "active" })}>{isGerman ? "Abschließen" : "Complete"}</OpsButton>
          </>
        )}
        <small>{isGerman ? "Angelegt von" : "Created by"} {spokenName(project.creator)}</small>
      </footer>
    </article>
  );
}

function ProjectForm({ project, employees, isGerman, onClose, onSaved }: { project: Project | null; employees: string[]; isGerman: boolean; onClose: () => void; onSaved: (project: Project, created: boolean) => void }) {
  const { user } = useAuth();
  const listId = useId();
  const [name, setName] = useState(project?.name || "");
  const [responsible, setResponsible] = useState(spokenName(project?.responsible || ""));
  const [due, setDue] = useState(project?.expected_done ? dayKey(project.expected_done) : "");
  const [progress, setProgress] = useState(project ? percentOf(project) : 0);
  const [description, setDescription] = useState(project?.description || "");
  const [participants, setParticipants] = useState<string[]>(project?.participants || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: "name" | "responsible" | "due"; text: string } | null>(null);
  const optional = isGerman ? "freiwillig" : "optional";
  const own = employees.map(spokenName).find((entry) => entry.toLocaleLowerCase("de") === spokenName(user.displayName).toLocaleLowerCase("de"));

  async function save() {
    if (!name.trim()) { setError({ field: "name", text: isGerman ? "Gib dem Projekt einen Titel." : "Give the project a title." }); return; }
    if (!project && !responsible.trim()) { setError({ field: "responsible", text: isGerman ? "Trage ein, wer sich um das Projekt kümmert." : "Enter who takes care of the project." }); return; }
    // The server ignores an empty date, so do not pretend it was removed.
    if (project?.expected_done && !due) { setError({ field: "due", text: isGerman ? "Ein Termin lässt sich verschieben, aber nicht entfernen. Wähle ein neues Datum." : "A date can be moved but not removed. Choose a new one." }); return; }
    setBusy(true);
    setError(null);
    const input = { name: name.trim(), responsible: responsible.trim(), expected_done: due || null, progress, description: description.trim(), participants };
    try {
      const { data } = project ? await api.patch(`/projects/${project.id}`, input) : await api.post("/projects", input);
      onSaved(data, !project);
    } catch {
      setError({ text: isGerman ? "Das Projekt wurde nicht gespeichert. Bitte versuche es noch einmal." : "The project was not saved. Please try again." });
      setBusy(false);
    }
  }

  const wrong = (field: string) => (error?.field === field ? <span className="ops-field-error" role="alert">{error.text}</span> : null);
  const more = (
    <div className="ops-form">
      <OpsField label={isGerman ? "Fertig bis" : "Finish by"} optional={optional}><input className="ops-input" type="date" aria-invalid={error?.field === "due" || undefined} value={due} onChange={(event) => setDue(event.target.value)} />{wrong("due")}</OpsField>
      <OpsField label={isGerman ? `Fortschritt: ${progress} %` : `Progress: ${progress}%`} optional={optional}><input className="pj-range" type="range" min={0} max={100} step={5} value={progress} onChange={(event) => setProgress(Number(event.target.value))} /></OpsField>
      <OpsField wide label={isGerman ? "Worum geht es, und was ist der nächste Schritt?" : "What is it about, and what is the next step?"} optional={optional}><textarea className="ops-input" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} /></OpsField>
      <div className="ops-field is-wide" role="group" aria-label={isGerman ? "Wer macht mit?" : "Who is involved?"}>
        <span className="ops-field-label">{isGerman ? "Wer macht mit?" : "Who is involved?"}<small>{optional}</small></span>
        {participants.length ? <div className="pj-people">{participants.map((person) => <button key={person} type="button" className="ops-person" onClick={() => setParticipants(participants.filter((entry) => entry !== person))} aria-label={isGerman ? `${spokenName(person)} entfernen` : `Remove ${spokenName(person)}`} title={isGerman ? "Entfernen" : "Remove"}>{spokenName(person)} <span aria-hidden="true">×</span></button>)}</div> : null}
        <SearchableSelect value="" onChange={(value) => { if (value) setParticipants([...participants, value]); }} emptyLabel={isGerman ? "Person hinzufügen" : "Add a person"} searchPlaceholder={isGerman ? "Name suchen" : "Search name"} noResultsLabel={isGerman ? "Niemand gefunden" : "Nobody found"}
          options={employees.filter((person) => !participants.includes(person)).map((person) => ({ value: person, label: spokenName(person) }))} />
      </div>
    </div>
  );

  return (
    <OpsDialog title={project ? (isGerman ? "Projekt ändern" : "Change project") : isGerman ? "Neues Projekt" : "New project"} text={project ? undefined : isGerman ? "Titel und zuständige Person genügen. Alles andere kannst du später ergänzen." : "A title and a person in charge are enough. You can add the rest later."}
      onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" onClick={onClose}>{isGerman ? "Abbrechen" : "Cancel"}</OpsButton><OpsButton busy={busy} type="submit" form={`${listId}-form`}>{project ? (isGerman ? "Speichern" : "Save") : isGerman ? "Projekt anlegen" : "Create project"}</OpsButton></>}>
      <form id={`${listId}-form`} className="ops-stack" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <OpsField label={isGerman ? "Titel" : "Title"}><input className="ops-input" data-autofocus="" maxLength={300} aria-invalid={error?.field === "name" || undefined} value={name} onChange={(event) => { setName(event.target.value); setError(null); }} placeholder={isGerman ? "Zum Beispiel: Neue Beschriftung in Halle 2" : "For example: New labels in hall 2"} />{wrong("name")}</OpsField>
        <div>
          <OpsField label={isGerman ? "Wer kümmert sich?" : "Who is in charge?"} optional={project ? optional : undefined} hint={isGerman ? "Name aus der Liste wählen oder ein Team eintippen." : "Choose a name from the list or type a team."}>
            <input className="ops-input" list={listId} maxLength={200} autoComplete="off" aria-invalid={error?.field === "responsible" || undefined} value={responsible} onChange={(event) => { setResponsible(event.target.value); setError(null); }} placeholder={isGerman ? "Name oder Team" : "Name or team"} />{wrong("responsible")}
          </OpsField>
          <datalist id={listId}>{employees.map((person) => <option key={person} value={spokenName(person)} />)}</datalist>
          {own && responsible !== own ? <OpsButton kind="quiet" icon={UserRound} onClick={() => { setResponsible(own); setError(null); }}>{isGerman ? "Ich kümmere mich" : "I am in charge"}</OpsButton> : null}
        </div>
        {project ? more : <OpsMore label={isGerman ? "Weitere Angaben" : "More details"}>{more}</OpsMore>}
        {error && !error.field ? <OpsNotice tone="critical">{error.text}</OpsNotice> : null}
      </form>
    </OpsDialog>
  );
}
