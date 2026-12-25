import { useState, type ReactNode } from "react";
import { CheckCircle2, Plus, SearchX, type LucideIcon } from "lucide-react";
import { OpsButton, OpsEmpty, OpsIntro, OpsNotice, OpsSkeleton } from "../operations/OpsKit";
import { LoadFailed } from "../operations/TodayBoard";
import HandoverForm from "./HandoverForm";
import { EntryCard, FilterBar, NO_FILTER, RemoveDialog, isGone, useHandovers, type Notice } from "./HandoverKit";
import { inPeriod, matches, type BaseEntry, type Status } from "./handoverModel";
import "../../styles/handover.css";

const PAGE_SIZE = 40;

/** Frame of both pages: start, filter, list, form. What differs comes from the page. */
export default function HandoverPage<T extends BaseEntry>({ kind, address, isGerman, icon, words, choices, choiceOf, dateOf, titleOf, leadOf, timeOf, groups }: {
  kind: "shift" | "team"; address: string; isGerman: boolean; icon: LucideIcon;
  words: { title: string; text: string; add: string; empty: string; emptyText: string; all: string; choice: string };
  choices: Array<{ id: string; label: string }>; choiceOf: (entry: T) => string; dateOf: (entry: T) => string;
  titleOf: (entry: T) => string; leadOf?: (entry: T) => ReactNode; timeOf: (entry: T) => string;
  groups: (entries: T[], view: Status) => Array<{ id: string; title: string; text?: string; shift?: string; none?: string; entries: T[] }>;
}) {
  const { entries, failed, reload, save, remove } = useHandovers<T>(address);
  const [view, setView] = useState<Status>("open");
  const [filter, setFilter] = useState(NO_FILTER);
  const [choice, setChoice] = useState("all");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [form, setForm] = useState<{ entry: T | null } | null>(null);
  const [removing, setRemoving] = useState<T | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const t = (de: string, en: string) => (isGerman ? de : en);

  const now = new Date();
  const label = (entry: T) => choices.find((item) => item.id === choiceOf(entry))?.label;
  const found = (entries || []).filter((entry) => (choice === "all" || choiceOf(entry) === choice) && inPeriod(dateOf(entry), filter.period, filter.day, now)
    && matches(filter.query, [entry.notes, entry.ticketNumber, entry.customerName, entry.createdByName, entry.updatedByName, label(entry)]));
  const open = found.filter((entry) => entry.status === "open");
  const shown = (view === "open" ? open : found.filter((entry) => entry.status === "closed")).sort((a, b) => Date.parse(dateOf(b)) - Date.parse(dateOf(a)));
  const filtered = choice !== "all" || filter.period !== "all" || Boolean(filter.query.trim());
  const reset = () => { setFilter(NO_FILTER); setChoice("all"); };

  async function changeStatus(entry: T, status: Status) {
    setBusyId(entry.id);
    try {
      await save(entry.id, { ...entry, status });
      setNotice({ tone: "good", text: status === "closed" ? t(`„${titleOf(entry)}“ steht jetzt unter „Erledigt“.`, `“${titleOf(entry)}” is now under “Done”.`) : t(`„${titleOf(entry)}“ ist wieder offen.`, `“${titleOf(entry)}” is open again.`) });
    } catch (error) {
      setNotice({ tone: "critical", text: isGone(error) ? t("Diesen Eintrag hat inzwischen jemand gelöscht.", "Somebody has deleted this entry.") : t("Der Stand konnte nicht geändert werden. Bitte noch einmal versuchen.", "The status could not be changed. Please try again.") });
      if (isGone(error)) await reload();
    } finally { setBusyId(null); }
  }

  const addButton = <OpsButton icon={Plus} onClick={() => setForm({ entry: null })}>{words.add}</OpsButton>;
  return (
    <div className="ops-page">
      <OpsIntro icon={icon} title={words.title} text={words.text} action={addButton} />
      {notice ? <OpsNotice tone={notice.tone} onRetry={() => setNotice(null)} retryLabel={t("Ausblenden", "Hide")}>{notice.text}</OpsNotice> : null}
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!entries && !failed ? <OpsSkeleton rows={3} /> : null}
      {entries && entries.length > 0 ? (
        <FilterBar view={view} onView={(next) => { setView(next); setLimit(PAGE_SIZE); }} openCount={open.length} doneCount={found.length - open.length} filter={filter} onFilter={setFilter} onReload={reload} isGerman={isGerman}>
          <select className="ops-input is-small" aria-label={words.choice} value={choice} onChange={(event) => setChoice(event.target.value)}>
            <option value="all">{words.all}</option>{choices.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </FilterBar>
      ) : null}
      {entries && shown.length === 0 ? (filtered
        ? <OpsEmpty icon={SearchX} title={t("Nichts gefunden", "Nothing found")} text={t("Zu deiner Suche gibt es hier keinen Eintrag.", "No entry here matches your search.")} action={<OpsButton kind="plain" onClick={reset}>{t("Suche zurücksetzen", "Reset search")}</OpsButton>} />
        : view === "open" ? <OpsEmpty icon={icon} title={words.empty} text={words.emptyText} action={addButton} />
          : <OpsEmpty icon={CheckCircle2} title={t("Noch nichts erledigt", "Nothing done yet")} text={t("Wähle bei einem offenen Eintrag „Erledigt“. Danach steht er hier.", "Choose “Mark as done” on an open entry. It then appears here.")} />) : null}
      {shown.length > 0 ? groups(shown.slice(0, limit), view).map((group) => (
        <section key={group.id} className={group.shift ? "ho-now" : "ops-stack"} data-shift={group.shift}>
          <div className="ho-head"><h2>{group.title}</h2>{group.text ? <p>{group.text}</p> : null}</div>
          {group.entries.length === 0 ? <p className="ho-clear"><CheckCircle2 aria-hidden="true" />{group.none}</p> : (
            <div className="ops-items">{group.entries.map((entry) => (
              <EntryCard key={entry.id} entry={entry} title={titleOf(entry)} lead={leadOf?.(entry)} time={timeOf(entry)} busy={busyId === entry.id} isGerman={isGerman}
                onStatus={(status) => void changeStatus(entry, status)} onEdit={() => setForm({ entry })} onRemove={() => setRemoving(entry)} />
            ))}</div>
          )}
        </section>
      )) : null}
      {shown.length > limit ? <OpsButton kind="plain" className="ho-more" onClick={() => setLimit(limit + PAGE_SIZE)}>{t(`Ältere anzeigen (noch ${shown.length - limit})`, `Show older ones (${shown.length - limit} left)`)}</OpsButton> : null}
      {form ? <HandoverForm kind={kind} entry={form.entry} isGerman={isGerman} onClose={() => setForm(null)} onSave={async (input) => {
        const saved = await save(form.entry?.id ?? null, input as Partial<T>);
        if (!form.entry) reset();
        setForm(null);
        setView(saved.status);
        setNotice({ tone: "good", text: t(`„${titleOf(saved)}“ ist gespeichert.`, `“${titleOf(saved)}” is saved.`) });
      }} /> : null}
      {removing ? <RemoveDialog title={titleOf(removing)} isGerman={isGerman} onClose={() => setRemoving(null)} remove={async () => {
        await remove(removing.id);
        setRemoving(null);
        setNotice({ tone: "good", text: t("Der Eintrag ist gelöscht.", "The entry is deleted.") });
      }} /> : null}
    </div>
  );
}
