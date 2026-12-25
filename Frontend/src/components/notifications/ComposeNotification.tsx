import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, Bell, CalendarClock, Eye, Search, Send, UserRound, Users, Zap } from "lucide-react";
import { OpsButton, OpsChoice, OpsField, OpsMore, OpsNotice, OpsSwitch } from "../operations/OpsKit";
import { say } from "../operations/opsModel";
import { KIND_WORDS, RECURRENCE_HINTS, RECURRENCE_WORDS, clock, firstProblem, peopleWord, sendSentence, type Draft, type DraftProblem, type Recipient, type Recurrence } from "./notificationModel";

/** Three questions on the left, the finished notification and one clear sentence on the right. */
export default function ComposeNotification({ draft, setDraft, everybody, author, isGerman, busy, error, onBack, onSend, onTry }: {
  draft: Draft; setDraft: (change: Partial<Draft>) => void; everybody: Recipient[]; author: string; isGerman: boolean;
  busy: boolean; error: string; onBack: () => void; onSend: () => void; onTry: () => void;
}) {
  const t = (de: string, en: string) => say(isGerman, { de, en });
  const [problem, setProblem] = useState<DraftProblem | null>(null);
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => { title.current?.focus(); }, []);

  const change = (next: Partial<Draft>) => { setDraft(next); setProblem(null); };
  const count = draft.audience === "all" ? everybody.length : draft.recipientIds.length;
  const wrong = (field: DraftProblem["field"]) => problem?.field === field;

  function send() {
    const found = firstProblem(draft);
    setProblem(found);
    if (!found) { onSend(); return; }
    const field = document.getElementById(`note-${found.field}`);
    const more = field?.closest("details");
    if (more) more.open = true;
    field?.focus();
    field?.scrollIntoView({ block: "center" });
  }
  const fault = (field: DraftProblem["field"]) => wrong(field) ? <p className="note-fault" role="alert">{say(isGerman, problem!.text)}</p> : null;

  return (
    <>
      <button type="button" className="ops-back" onClick={onBack}><ArrowLeft aria-hidden="true" />{t("Zurück zu den Mitteilungen", "Back to the notifications")}</button>
      <div className="note-compose">
        <div className="ops-stack">
          <Step number={1} title={t("Was willst du sagen?", "What do you want to say?")}>
            <div className="ops-choices">
              <OpsChoice icon={Bell} selected={draft.kind === "notification"} onSelect={() => change({ kind: "notification" })} title={say(isGerman, KIND_WORDS.notification)} text={t("Zur Information", "For information")} />
              <OpsChoice icon={AlertTriangle} selected={draft.kind === "instruction"} onSelect={() => change({ kind: "instruction" })} title={say(isGerman, KIND_WORDS.instruction)} text={t("Muss befolgt werden, erscheint in Rot und zuerst", "Must be followed, appears in red and first")} />
            </div>
            <OpsField label={t("Überschrift", "Heading")}>
              <input ref={title} id="note-title" className="ops-input" value={draft.title} aria-invalid={wrong("title") || undefined} onChange={(event) => change({ title: event.target.value })} placeholder={t("Zum Beispiel: Aufzug B ist gesperrt", "For example: Lift B is closed")} />
              {fault("title")}
            </OpsField>
            <OpsField label={t("Nachricht", "Message")} optional={t("freiwillig", "optional")}>
              <textarea className="ops-input" rows={4} value={draft.body} onChange={(event) => change({ body: event.target.value })} placeholder={t("Was ist passiert und was soll man jetzt tun?", "What happened and what should people do now?")} />
            </OpsField>
          </Step>

          <Step number={2} title={t("An wen?", "To whom?")}>
            <div className="ops-choices">
              <OpsChoice icon={Users} selected={draft.audience === "all"} onSelect={() => change({ audience: "all" })} title={t("Alle", "Everybody")} text={peopleWord(everybody.length, isGerman)} />
              <OpsChoice icon={UserRound} selected={draft.audience === "some"} onSelect={() => change({ audience: "some" })} title={t("Bestimmte Personen", "Certain people")} text={draft.recipientIds.length ? t(`${draft.recipientIds.length} ausgewählt`, `${draft.recipientIds.length} chosen`) : t("Einzeln auswählen", "Choose one by one")} />
            </div>
            {draft.audience === "some" ? <PeopleList everybody={everybody} chosen={draft.recipientIds} onChange={(recipientIds) => change({ recipientIds })} isGerman={isGerman} /> : null}
            {fault("recipients")}
          </Step>

          <Step number={3} title={t("Wann und wie oft?", "When and how often?")}>
            <div className="ops-choices">
              <OpsChoice icon={Zap} selected={!draft.later} onSelect={() => change({ later: false })} title={t("Sofort", "Right away")} text={t("Beim nächsten Öffnen von Jarvis", "The next time Jarvis is opened")} />
              <OpsChoice icon={CalendarClock} selected={draft.later} onSelect={() => change({ later: true })} title={t("Später", "Later")} text={t("Tag und Uhrzeit wählen", "Choose a day and a time")} />
            </div>
            {draft.later ? (
              <OpsField label={t("Zum ersten Mal am", "For the first time on")}>
                <input id="note-start" type="datetime-local" className="ops-input" value={draft.start} aria-invalid={wrong("start") || undefined} onChange={(event) => change({ start: event.target.value })} />
                {fault("start")}
              </OpsField>
            ) : null}
            <div className="ops-field">
              <span className="ops-field-label">{t("Wie oft", "How often")}</span>
              <OpsSwitch<Recurrence> label={t("Wie oft", "How often")} value={draft.recurrence} onChange={(recurrence) => change({ recurrence })}
                options={(Object.keys(RECURRENCE_WORDS) as Recurrence[]).map((id) => ({ id, label: say(isGerman, RECURRENCE_WORDS[id]) }))} />
              <span className="ops-field-hint">{say(isGerman, RECURRENCE_HINTS[draft.recurrence])}</span>
            </div>
            <OpsMore label={t("Weitere Angaben", "More details")}>
              <OpsField label={t("Letzter Tag", "Last day")} optional={t("freiwillig", "optional")} hint={t("Danach erscheint sie nicht mehr. Ohne Angabe läuft sie, bis ein Admin sie ausschaltet.", "After that it no longer appears. Without a date it runs until an admin switches it off.")}>
                <input id="note-lastDay" type="date" className="ops-input" value={draft.lastDay} aria-invalid={wrong("lastDay") || undefined} onChange={(event) => change({ lastDay: event.target.value })} />
                {fault("lastDay")}
              </OpsField>
            </OpsMore>
          </Step>
        </div>

        <aside className="ops-card note-result" aria-label={t("Vorschau", "Preview")}>
          <h2 className="ops-h2">{t("So kommt sie an", "This is how it arrives")}</h2>
          <NoticePreview draft={draft} author={author} isGerman={isGerman} />
          <p className="note-sentence" aria-live="polite">{sendSentence(draft, everybody, isGerman)}</p>
          {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
          <OpsButton icon={Send} busy={busy} onClick={send}>
            {count === 0 ? t("Mitteilung senden", "Send notification") : draft.later ? t(`Für ${peopleWord(count, true)} planen`, `Schedule for ${peopleWord(count, false)}`) : t(`An ${peopleWord(count, true)} senden`, `Send to ${peopleWord(count, false)}`)}
          </OpsButton>
          <OpsButton kind="quiet" icon={Eye} onClick={onTry}>{t("Nur bei mir ausprobieren", "Try it only on my screen")}</OpsButton>
        </aside>
      </div>
    </>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section className="ops-card note-step">
      <h2 className="ops-h2"><i aria-hidden="true">{number}</i>{title}</h2>
      {children}
    </section>
  );
}

function PeopleList({ everybody, chosen, onChange, isGerman }: { everybody: Recipient[]; chosen: number[]; onChange: (ids: number[]) => void; isGerman: boolean }) {
  const [search, setSearch] = useState("");
  const label = isGerman ? "Name suchen" : "Search a name";
  const words = search.trim().toLowerCase();
  const shown = everybody.filter((person) => `${person.displayName} ${person.email || ""}`.toLowerCase().includes(words));
  const toggle = (id: number) => onChange(chosen.includes(id) ? chosen.filter((entry) => entry !== id) : [...chosen, id]);
  return (
    <div className="note-people">
      <div className="plan-search">
        <Search aria-hidden="true" />
        <input id="note-recipients" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={label} aria-label={label} />
      </div>
      <div className="note-people-list" role="group" aria-label={isGerman ? "Personen" : "People"}>
        {shown.map((person) => (
          <label key={person.id}>
            <input type="checkbox" checked={chosen.includes(person.id)} onChange={() => toggle(person.id)} />
            <span><b>{person.displayName}</b>{person.email ? <small>{person.email}</small> : null}</span>
          </label>
        ))}
        {shown.length === 0 ? <p>{everybody.length ? (isGerman ? "Niemand gefunden. Prüfe die Schreibweise." : "Nobody found. Check the spelling.") : (isGerman ? "Es ist noch niemand angelegt." : "Nobody has been added yet.")}</p> : null}
      </div>
    </div>
  );
}

/** Looks like the window that opens in Jarvis. */
function NoticePreview({ draft, author, isGerman }: { draft: Draft; author: string; isGerman: boolean }) {
  return (
    <div className={`note-window ${draft.kind === "instruction" ? "is-instruction" : ""}`}>
      <span className="note-badge">{say(isGerman, KIND_WORDS[draft.kind])}</span>
      <b className={draft.title.trim() ? "" : "is-missing"}>{draft.title.trim() || (isGerman ? "Deine Überschrift" : "Your heading")}</b>
      <p className={draft.body.trim() ? "" : "is-missing"}>{draft.body.trim() || (isGerman ? "Hier steht deine Nachricht." : "Your message appears here.")}</p>
      <footer><small>{author} · {clock(new Date(), isGerman)}</small><span aria-hidden="true">{isGerman ? "Verstanden" : "Understood"}</span></footer>
    </div>
  );
}
