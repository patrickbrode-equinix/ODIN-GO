import { useId, useMemo, useState } from "react";
import { Archive, ArchiveRestore, Check, CircleCheck, Clock, Lock, LockOpen, Plus, Trash2, Vote, X } from "lucide-react";
import { api } from "../api/api";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { OpsButton, OpsDialog, OpsEmpty, OpsField, OpsIntro, OpsMore, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch } from "./operations/OpsKit";
import { useQuestion } from "./operations/OpsConfirm";
import { spokenName } from "./operations/meetingModel";
import { useOpsData } from "./operations/useOpsData";
import { endFor, endWords, isEnded, optionsOf, remainingWords, resultRows, turnoutWords, verdict, type EndChoice, type PollDetail } from "./pollModel";
import "../styles/projects-polls.css";

type View = "open" | "ended" | "archived";
type Notice = { tone: "good" | "critical"; text: string };

/** The list does not say whether I have voted, so every poll is read with its result. */
async function loadPolls(): Promise<PollDetail[]> {
  const { data } = await api.get<PollDetail[]>("/polls");
  return Promise.all(data.map(async (poll) => ({ ...poll, ...(await api.get<PollDetail>(`/polls/${poll.id}`)).data })));
}

export function PollsPanel() {
  const isGerman = useLanguage().language === "de";
  const { user } = useAuth();
  const { data, setData, failed, reload } = useOpsData(loadPolls, "polls");
  const [view, setView] = useState<View>("open");
  const [creating, setCreating] = useState(false);
  const [reopening, setReopening] = useState<PollDetail | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // A poll answered during this visit stays where it is, so the result appears in place.
  const [answeredNow, setAnsweredNow] = useState<number[]>([]);
  const { ask, question } = useQuestion(isGerman);

  const groups = useMemo(() => {
    const polls = data || [];
    const open = polls.filter((poll) => !poll.archived && !isEnded(poll));
    const waits = (poll: PollDetail) => poll.myVote === null || answeredNow.includes(poll.id);
    const end = (poll: PollDetail) => (poll.ends_at ? Date.parse(poll.ends_at) : Number.MAX_SAFE_INTEGER);
    return {
      open,
      waiting: open.filter(waits).sort((a, b) => end(a) - end(b) || b.id - a.id),
      answered: open.filter((poll) => !waits(poll)),
      missing: open.filter((poll) => poll.myVote === null).length,
      ended: polls.filter((poll) => !poll.archived && isEnded(poll)),
      archived: polls.filter((poll) => poll.archived),
    };
  }, [data, answeredNow]);

  const refresh = async (id: number) => {
    const next = (await api.get<PollDetail>(`/polls/${id}`)).data;
    setData((before) => (before || []).map((poll) => (poll.id === id ? { ...poll, ...next } : poll)));
  };

  /** Runs one step, reads the poll again and says what happened. */
  async function act(poll: PollDetail, step: () => Promise<unknown>, done: string, problem: string): Promise<boolean> {
    try { await step(); } catch {
      setNotice({ tone: "critical", text: problem });
      await refresh(poll.id).catch(() => undefined);
      return false;
    }
    await refresh(poll.id).catch(() => reload());
    setNotice({ tone: "good", text: done });
    return true;
  }

  const sorry = isGerman ? "Das hat nicht geklappt. Bitte versuche es noch einmal." : "That did not work. Please try again.";

  async function remove(poll: PollDetail) {
    const yes = await ask({
      title: isGerman ? "Umfrage löschen?" : "Delete poll?",
      text: isGerman ? `„${poll.title}“ wird mit allen Stimmen und Kommentaren endgültig gelöscht. Möchtest du das Ergebnis behalten, lege die Umfrage stattdessen ins Archiv.` : `“${poll.title}” will be deleted for good with all votes and comments. To keep the result, move the poll to the archive instead.`,
      yes: isGerman ? "Endgültig löschen" : "Delete for good", no: isGerman ? "Behalten" : "Keep", danger: true,
    });
    if (!yes) return;
    try {
      await api.delete(`/polls/${poll.id}`);
      setData((before) => (before || []).filter((entry) => entry.id !== poll.id));
      setNotice({ tone: "good", text: isGerman ? "Die Umfrage ist gelöscht." : "The poll is deleted." });
    } catch { setNotice({ tone: "critical", text: sorry }); }
  }

  const same = (a: string, b: string) => spokenName(a).toLocaleLowerCase("de") === spokenName(b).toLocaleLowerCase("de");
  // The extension only knows the name of the person, not the number. The server checks the right again.
  const mayManage = (poll: PollDetail) => user.isAdmin || user.isRoot || (user.id > 0 && poll.created_by === user.id) || same(poll.creator_name || "", user.displayName);

  const card = (poll: PollDetail) => (
    <PollCard key={poll.id} poll={poll} isGerman={isGerman} manage={mayManage(poll)}
      onVote={async (index) => {
        const answer = optionsOf(poll)[index];
        const ok = await act(poll, () => api.post(`/polls/${poll.id}/vote`, { option_index: index }), isGerman ? `Danke, deine Antwort „${answer}“ ist gespeichert.` : `Thank you, your answer “${answer}” is saved.`,
          isGerman ? "Deine Stimme wurde nicht gespeichert. Vielleicht ist die Umfrage inzwischen beendet." : "Your vote was not saved. The poll may have ended meanwhile.");
        if (ok) setAnsweredNow((before) => [...before, poll.id]);
        return ok;
      }}
      onComment={(comment) => act(poll, () => api.post(`/polls/${poll.id}/comments`, { comment }), isGerman ? "Dein Kommentar ist gespeichert." : "Your comment is saved.", isGerman ? "Dein Kommentar wurde nicht gespeichert. Bitte versuche es noch einmal." : "Your comment was not saved. Please try again.")}
      onEnd={() => void act(poll, () => api.patch(`/polls/${poll.id}`, { closed: true }), isGerman ? `„${poll.title}“ ist beendet.` : `“${poll.title}” has ended.`, sorry)}
      onReopen={() => {
        if (poll.ends_at && new Date(poll.ends_at) < new Date()) setReopening(poll);
        else void act(poll, () => api.patch(`/polls/${poll.id}`, { closed: false }), isGerman ? `„${poll.title}“ läuft wieder.` : `“${poll.title}” is open again.`, sorry);
      }}
      onArchive={() => void act(poll, () => api.patch(`/polls/${poll.id}`, { archived: !poll.archived }), poll.archived ? (isGerman ? "Die Umfrage ist aus dem Archiv geholt." : "The poll is back from the archive.") : isGerman ? "Die Umfrage liegt jetzt im Archiv." : "The poll is now in the archive.", sorry)}
      onRemove={() => void remove(poll)} />
  );

  const addButton = <OpsButton icon={Plus} onClick={() => setCreating(true)}>{isGerman ? "Neue Umfrage" : "New poll"}</OpsButton>;
  const grid = (polls: PollDetail[]) => <div className="po-grid">{polls.map(card)}</div>;

  return (
    <div className="ops-page">
      <OpsIntro icon={Vote} title={isGerman ? "Umfragen" : "Polls"} text={isGerman ? "Stimme mit einem Klick ab oder frage das Team nach seiner Meinung." : "Vote with one click or ask the team for its opinion."} action={addButton} />
      {notice ? <div className="pp-notice"><OpsNotice tone={notice.tone} onRetry={() => setNotice(null)} retryLabel={isGerman ? "Ausblenden" : "Hide"}>{notice.text}</OpsNotice></div> : null}
      {failed ? <OpsNotice tone="critical" onRetry={() => void reload()} retryLabel={isGerman ? "Noch einmal versuchen" : "Try again"}>{isGerman ? "Die Umfragen konnten nicht geladen werden." : "The polls could not be loaded."}</OpsNotice> : null}
      {!data ? (failed ? null : <OpsSkeleton rows={2} tall />) : (
        <>
          {data.length > 0 ? <OpsSwitch<View> label={isGerman ? "Umfragen anzeigen" : "Show polls"} value={view} onChange={(next) => { setView(next); setAnsweredNow([]); }} options={[
            { id: "open", label: isGerman ? "Offen" : "Open", count: groups.open.length },
            { id: "ended", label: isGerman ? "Beendet" : "Ended", count: groups.ended.length },
            { id: "archived", label: isGerman ? "Archiv" : "Archive", count: groups.archived.length },
          ]} /> : null}
          {view === "open" ? (
            groups.open.length === 0 ? <OpsEmpty icon={Vote} title={isGerman ? "Gerade ist keine Umfrage offen" : "No poll is open right now"} text={isGerman ? "Frag das Team etwas. Du brauchst nur eine Frage, die Antworten und ein Ende." : "Ask the team something. You only need a question, the answers and an end."} action={addButton} /> : (
              <>
                {groups.waiting.length > 0 ? (
                  <section className="ops-stack">
                    <h2 className="ops-h2">{groups.missing === 0 ? (isGerman ? "Danke, du hast alles beantwortet" : "Thank you, you have answered everything") : isGerman ? `${groups.missing} ${groups.missing === 1 ? "Umfrage wartet" : "Umfragen warten"} auf deine Stimme` : `${groups.missing} ${groups.missing === 1 ? "poll is" : "polls are"} waiting for your vote`}</h2>
                    {grid(groups.waiting)}
                  </section>
                ) : null}
                {groups.answered.length > 0 ? <section className="ops-stack"><h2 className="ops-h2">{isGerman ? "Schon beantwortet" : "Already answered"}</h2>{grid(groups.answered)}</section> : null}
              </>
            )
          ) : groups[view].length > 0 ? grid(groups[view]) : (
            <OpsEmpty icon={view === "ended" ? CircleCheck : Archive} title={view === "ended" ? (isGerman ? "Noch keine Umfrage ist beendet" : "No poll has ended yet") : isGerman ? "Das Archiv ist leer" : "The archive is empty"}
              text={view === "ended" ? (isGerman ? "Sobald eine Umfrage endet, steht ihr Ergebnis hier." : "As soon as a poll ends, its result is shown here.") : isGerman ? "Beendete Umfragen kannst du hierher legen, damit die Liste kurz bleibt." : "Move ended polls here to keep the list short."} />
          )}
        </>
      )}
      {creating ? <PollForm isGerman={isGerman} onClose={() => setCreating(false)} onCreated={async () => {
        setCreating(false); setView("open");
        await reload();
        setNotice({ tone: "good", text: isGerman ? "Deine Umfrage ist gestartet. Das Team kann jetzt abstimmen." : "Your poll has started. The team can vote now." });
      }} /> : null}
      {reopening ? <ReopenDialog isGerman={isGerman} onClose={() => setReopening(null)} onSave={async (end) => {
        const ok = await act(reopening, () => api.patch(`/polls/${reopening.id}`, { closed: false, ends_at: end?.toISOString() ?? null }), isGerman ? `„${reopening.title}“ läuft wieder.` : `“${reopening.title}” is open again.`, sorry);
        if (ok) setReopening(null);
        return ok;
      }} /> : null}
      {question}
    </div>
  );
}

function PollCard({ poll, isGerman, manage, onVote, onComment, onEnd, onReopen, onArchive, onRemove }: {
  poll: PollDetail; isGerman: boolean; manage: boolean; onVote: (index: number) => Promise<boolean>; onComment: (text: string) => Promise<boolean>; onEnd: () => void; onReopen: () => void; onArchive: () => void; onRemove: () => void;
}) {
  const [mode, setMode] = useState<"auto" | "vote" | "result">("auto");
  const [sending, setSending] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const titleId = useId();
  const ended = isEnded(poll);
  const voted = poll.myVote !== null;
  const voting = !ended && (mode === "vote" || (mode === "auto" && !voted));
  const { rows, total } = resultRows(poll);
  const eligible = Math.max(poll.eligible_voter_count || 0, total);
  const votesWord = (count: number) => `${count} ${isGerman ? (count === 1 ? "Stimme" : "Stimmen") : count === 1 ? "vote" : "votes"}`;
  const endText = !ended ? (poll.ends_at ? remainingWords(poll.ends_at, isGerman) : isGerman ? "Ohne festes Ende" : "No fixed end")
    : poll.ends_at && new Date(poll.ends_at) < new Date() ? `${isGerman ? "Beendet am" : "Ended on"} ${endWords(poll.ends_at, isGerman)}` : isGerman ? "Von Hand beendet" : "Ended by hand";

  async function vote(index: number) {
    setSending(index);
    if (await onVote(index)) setMode("auto");
    setSending(null);
  }
  async function send() {
    setSaving(true);
    if (await onComment(comment.trim())) setComment("");
    setSaving(false);
  }

  return (
    <article className="ops-card po-card" aria-labelledby={titleId}>
      <header>
        {ended ? <OpsPill tone="neutral">{isGerman ? "Beendet" : "Ended"}</OpsPill> : voted ? <OpsPill tone="good">{isGerman ? "Beantwortet" : "Answered"}</OpsPill> : <OpsPill tone="info">{isGerman ? "Deine Stimme fehlt" : "Your vote is missing"}</OpsPill>}
        <span className="po-end"><Clock aria-hidden="true" />{endText}</span>
      </header>
      <h3 id={titleId}>{poll.title}</h3>
      {poll.description ? <p className="po-text">{poll.description}</p> : null}

      {voting ? (
        <div className="po-options" role="group" aria-labelledby={titleId}>
          {optionsOf(poll).map((option, index) => (
            <button key={index} type="button" className="po-option" disabled={sending !== null} aria-pressed={poll.myVote === index} onClick={() => void vote(index)}>
              <i aria-hidden="true">{sending === index ? <span className="ops-spin" /> : poll.myVote === index ? <Check /> : null}</i><span>{option}</span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <p className="po-verdict">{total === 0 && !ended ? (isGerman ? "Noch hat niemand abgestimmt." : "Nobody has voted yet.") : verdict(rows, ended, isGerman)}</p>
          <ul className="po-result">
            {rows.map((row) => (
              <li key={row.index} className={row.leads ? "is-leading" : ""} title={`${row.text}: ${votesWord(row.count)} (${row.percent} %)`}>
                <span>{row.text}{row.mine ? <em><Check aria-hidden="true" />{isGerman ? "Deine Stimme" : "Your vote"}</em> : null}</span>
                <b>{row.percent}&nbsp;%<small>{votesWord(row.count)}</small></b>
                <div className="pp-track tone-info" aria-hidden="true"><i style={{ width: `${row.percent}%` }} /></div>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="po-turnout">
        <b>{turnoutWords(total, eligible, isGerman)}</b>
        {ended ? null : voting
          ? <OpsButton kind="quiet" onClick={() => setMode(voted ? "auto" : "result")}>{voted ? (isGerman ? "Antwort behalten" : "Keep my answer") : isGerman ? "Ergebnis ansehen" : "Show result"}</OpsButton>
          : <OpsButton kind="quiet" onClick={() => setMode("vote")}>{voted ? (isGerman ? "Antwort ändern" : "Change answer") : isGerman ? "Jetzt abstimmen" : "Vote now"}</OpsButton>}
      </div>

      <OpsMore label={`${isGerman ? "Kommentare" : "Comments"} (${poll.comments.length})`}>
        <div className="ops-stack">
          {poll.comments.length ? <ul className="po-comments">{poll.comments.map((entry) => <li key={entry.id}><b>{entry.user_name}</b><small>{endWords(entry.created_at, isGerman)}</small><p>{entry.comment}</p></li>)}</ul> : <p className="ops-muted po-plain">{isGerman ? "Noch keine Kommentare." : "No comments yet."}</p>}
          {voted ? (
            <>
              <textarea className="ops-input" rows={2} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} aria-label={isGerman ? "Dein Kommentar" : "Your comment"} placeholder={isGerman ? "Was möchtest du dazu sagen?" : "What would you like to add?"} />
              <div><OpsButton kind="plain" busy={saving} disabled={!comment.trim()} onClick={() => void send()}>{isGerman ? "Kommentar senden" : "Send comment"}</OpsButton></div>
            </>
          ) : !ended ? <p className="ops-muted po-plain">{isGerman ? "Stimme zuerst ab, dann kannst du etwas dazu schreiben." : "Vote first, then you can write something."}</p> : null}
        </div>
      </OpsMore>

      <footer>
        <small>{isGerman ? "Gefragt von" : "Asked by"} {poll.creator_name}{!ended && poll.ends_at ? `, ${isGerman ? "offen bis" : "open until"} ${endWords(poll.ends_at, isGerman)}` : ""}</small>
        {manage ? (
          <div>
            {ended ? <OpsButton kind="quiet" icon={LockOpen} onClick={onReopen}>{isGerman ? "Wieder öffnen" : "Reopen"}</OpsButton> : <OpsButton kind="quiet" icon={Lock} onClick={onEnd}>{isGerman ? "Jetzt beenden" : "End now"}</OpsButton>}
            <OpsButton kind="quiet" icon={poll.archived ? ArchiveRestore : Archive} onClick={onArchive}>{poll.archived ? (isGerman ? "Aus dem Archiv holen" : "Take out of archive") : isGerman ? "Ins Archiv" : "Archive"}</OpsButton>
            <button type="button" className="ops-icon-btn" onClick={onRemove} title={isGerman ? "Umfrage löschen" : "Delete poll"} aria-label={`${isGerman ? "Umfrage löschen" : "Delete poll"}: ${poll.title}`}><Trash2 /></button>
          </div>
        ) : null}
      </footer>
    </article>
  );
}

/** When does it end? Four usual answers, or an own date. */
function EndPicker({ choice, own, isGerman, onChoice, onOwn }: { choice: EndChoice; own: string; isGerman: boolean; onChoice: (next: EndChoice) => void; onOwn: (next: string) => void }) {
  const end = endFor(choice, own);
  const label = isGerman ? "Wann endet die Umfrage?" : "When does the poll end?";
  return (
    <div className="ops-field" role="group" aria-label={label}>
      <span className="ops-field-label">{label}</span>
      <OpsSwitch<EndChoice> label={label} value={choice} onChange={onChoice} options={[
        { id: "tomorrow", label: isGerman ? "Morgen" : "Tomorrow" }, { id: "threeDays", label: isGerman ? "In 3 Tagen" : "In 3 days" }, { id: "week", label: isGerman ? "In einer Woche" : "In a week" },
        { id: "own", label: isGerman ? "Anderes Datum" : "Other date" }, { id: "never", label: isGerman ? "Ohne Ende" : "No end" },
      ]} />
      {choice === "own" ? <input className="ops-input" type="datetime-local" value={own} onChange={(event) => onOwn(event.target.value)} aria-label={isGerman ? "Datum und Uhrzeit" : "Date and time"} /> : null}
      <span className="ops-field-hint">{end ? `${isGerman ? "Abstimmen geht bis" : "Voting is open until"} ${endWords(end, isGerman)}.` : choice === "never" ? (isGerman ? "Die Umfrage läuft, bis du sie beendest." : "The poll stays open until you end it.") : isGerman ? "Wähle Datum und Uhrzeit." : "Choose date and time."}</span>
    </div>
  );
}

function endProblem(choice: EndChoice, own: string, isGerman: boolean): string {
  const end = endFor(choice, own);
  if (choice === "never" || (end && end > new Date())) return "";
  return isGerman ? "Wähle ein Ende, das in der Zukunft liegt." : "Choose an end in the future.";
}

function ReopenDialog({ isGerman, onClose, onSave }: { isGerman: boolean; onClose: () => void; onSave: (end: Date | null) => Promise<boolean> }) {
  const [choice, setChoice] = useState<EndChoice>("threeDays");
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    const problem = endProblem(choice, own, isGerman);
    setError(problem);
    if (problem) return;
    setBusy(true);
    if (!(await onSave(endFor(choice, own)))) { setError(isGerman ? "Das hat nicht geklappt. Bitte versuche es noch einmal." : "That did not work. Please try again."); setBusy(false); }
  }
  return (
    <OpsDialog title={isGerman ? "Umfrage wieder öffnen" : "Reopen poll"} text={isGerman ? "Das alte Ende ist vorbei. Wähle ein neues." : "The old end has passed. Choose a new one."} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" onClick={onClose}>{isGerman ? "Abbrechen" : "Cancel"}</OpsButton><OpsButton busy={busy} onClick={() => void save()}>{isGerman ? "Wieder öffnen" : "Reopen"}</OpsButton></>}>
      <div className="ops-stack"><EndPicker choice={choice} own={own} isGerman={isGerman} onChoice={setChoice} onOwn={setOwn} />{error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}</div>
    </OpsDialog>
  );
}

function PollForm({ isGerman, onClose, onCreated }: { isGerman: boolean; onClose: () => void; onCreated: () => Promise<void> }) {
  const formId = useId();
  const [title, setTitle] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [choice, setChoice] = useState<EndChoice>("week");
  const [own, setOwn] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: "title" | "options" | "end"; text: string } | null>(null);

  const focusOption = (index: number) => window.setTimeout(() => document.getElementById(`${formId}-${index}`)?.focus(), 0);
  const addOption = () => { setOptions([...options, ""]); focusOption(options.length); };

  async function save() {
    const answers = options.map((option) => option.trim()).filter(Boolean);
    if (!title.trim()) { setError({ field: "title", text: isGerman ? "Schreibe zuerst deine Frage auf." : "Write down your question first." }); return; }
    if (answers.length < 2) { setError({ field: "options", text: isGerman ? "Gib mindestens zwei Antworten an." : "Enter at least two answers." }); return; }
    const problem = endProblem(choice, own, isGerman);
    if (problem) { setError({ field: "end", text: problem }); return; }
    setBusy(true);
    setError(null);
    try {
      await api.post("/polls", { title: title.trim(), description: description.trim(), options: answers, ends_at: endFor(choice, own)?.toISOString() ?? null });
    } catch {
      setError({ text: isGerman ? "Die Umfrage wurde nicht gespeichert. Bitte versuche es noch einmal." : "The poll was not saved. Please try again." });
      setBusy(false);
      return;
    }
    await onCreated();
  }

  const wrong = (field: string) => (error?.field === field ? <span className="ops-field-error" role="alert">{error.text}</span> : null);

  return (
    <OpsDialog title={isGerman ? "Neue Umfrage" : "New poll"} text={isGerman ? "Frage, Antworten, Ende. Mehr brauchst du nicht." : "Question, answers, end. That is all you need."} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" onClick={onClose}>{isGerman ? "Abbrechen" : "Cancel"}</OpsButton><OpsButton type="submit" form={formId} busy={busy}>{isGerman ? "Umfrage starten" : "Start poll"}</OpsButton></>}>
      <form id={formId} className="ops-stack is-wide-gap" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <OpsField label={isGerman ? "Was möchtest du wissen?" : "What would you like to know?"}><input className="ops-input" data-autofocus="" maxLength={500} aria-invalid={error?.field === "title" || undefined} value={title} onChange={(event) => { setTitle(event.target.value); setError(null); }} placeholder={isGerman ? "Zum Beispiel: Wann machen wir das Sommerfest?" : "For example: When do we have the summer party?"} />{wrong("title")}</OpsField>
        <div className="ops-field" role="group" aria-label={isGerman ? "Antworten" : "Answers"}>
          <span className="ops-field-label">{isGerman ? "Welche Antworten gibt es?" : "Which answers are there?"}</span>
          {options.map((option, index) => (
            <div key={index} className="ops-inline">
              <input id={`${formId}-${index}`} className="ops-input" maxLength={200} value={option} aria-invalid={(error?.field === "options" && !option.trim()) || undefined} aria-label={`${isGerman ? "Antwort" : "Answer"} ${index + 1}`} placeholder={`${isGerman ? "Antwort" : "Answer"} ${index + 1}`}
                onChange={(event) => { setOptions(options.map((entry, i) => (i === index ? event.target.value : entry))); setError(null); }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || !option.trim()) return;
                  event.preventDefault();
                  if (index < options.length - 1) focusOption(index + 1); else if (options.length < 10) addOption();
                }} />
              {options.length > 2 ? <button type="button" className="ops-icon-btn" onClick={() => setOptions(options.filter((_, i) => i !== index))} title={isGerman ? "Antwort entfernen" : "Remove answer"} aria-label={`${isGerman ? "Antwort entfernen" : "Remove answer"}: ${index + 1}`}><X /></button> : null}
            </div>
          ))}
          {wrong("options")}
          {options.length < 10 ? <div><OpsButton kind="quiet" icon={Plus} onClick={addOption}>{isGerman ? "Weitere Antwort" : "Another answer"}</OpsButton></div> : <span className="ops-field-hint">{isGerman ? "Mehr als zehn Antworten sind nicht möglich." : "Ten answers are the maximum."}</span>}
        </div>
        <div><EndPicker choice={choice} own={own} isGerman={isGerman} onChoice={(next) => { setChoice(next); setError(null); }} onOwn={(next) => { setOwn(next); setError(null); }} />{wrong("end")}</div>
        <OpsMore label={isGerman ? "Weitere Angaben" : "More details"}>
          <OpsField label={isGerman ? "Hintergrund" : "Background"} optional={isGerman ? "freiwillig" : "optional"} hint={isGerman ? "Warum fragst du, und worauf kommt es an?" : "Why do you ask, and what matters?"}><textarea className="ops-input" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} /></OpsField>
        </OpsMore>
        {error && !error.field ? <OpsNotice tone="critical">{error.text}</OpsNotice> : null}
      </form>
    </OpsDialog>
  );
}
