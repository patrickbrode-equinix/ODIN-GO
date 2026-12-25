import { useState, type ReactNode } from "react";
import { Check, Clock, History, Pencil, RefreshCw, RotateCcw, Search, Trash2, UserRound } from "lucide-react";
import { api } from "../../api/api";
import { OpsButton, OpsDialog, OpsNotice, OpsPill, OpsSwitch } from "../operations/OpsKit";
import { dayWord, say } from "../operations/opsModel";
import { useOpsData } from "../operations/useOpsData";
import { FROM_TO, SHIFT_WORDS, dayKey, splitNotes, type BaseEntry, type Direction, type Period, type Shift, type Status } from "./handoverModel";

/* Parts both pages share, so they look and behave the same. */
export type Notice = { tone: "good" | "critical"; text: string } | null;
export type Filter = { query: string; period: Period; day: string };
export const NO_FILTER: Filter = { query: "", period: "all", day: "" };
export const isGone = (error: unknown) => (error as { response?: { status?: number } })?.response?.status === 404;

/** List, save and delete for one address. The list follows without loading again. */
export function useHandovers<T extends BaseEntry>(address: string) {
  const { data, setData, failed, reload } = useOpsData<T[]>(async () => {
    const response = await api.get(address);
    return Array.isArray(response.data?.handovers) ? response.data.handovers : [];
  }, address);
  async function save(id: number | null, input: Partial<T>): Promise<T> {
    const response = id === null ? await api.post(address, input) : await api.put(`${address}/${id}`, input);
    const saved = response.data.handover as T;
    setData((before) => (id === null ? [saved, ...(before || [])] : (before || []).map((entry) => (entry.id === id ? saved : entry))));
    return saved;
  }
  async function remove(id: number) {
    // Not found means somebody else was faster: the goal is reached all the same.
    try { await api.delete(`${address}/${id}`); } catch (error) { if (!isGone(error)) throw error; }
    setData((before) => (before || []).filter((entry) => entry.id !== id));
  }
  return { entries: data, failed, reload, save, remove };
}

export function momentWord(value: string, isGerman: boolean): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return isGerman ? "ohne Datum" : "no date";
  const year = date.getFullYear() === new Date().getFullYear() ? "" : ` ${date.getFullYear()}`;
  return `${dayWord(value, isGerman)}${year}, ${date.toLocaleTimeString(isGerman ? "de-DE" : "en-US", { hour: "2-digit", minute: "2-digit" })}${isGerman ? " Uhr" : ""}`;
}

const Chip = ({ shift, isGerman }: { shift: Shift; isGerman: boolean }) => <b className={`ho-chip sh-${shift}`}>{say(isGerman, SHIFT_WORDS[shift])}</b>;
export function FromTo({ direction, isGerman }: { direction: Direction; isGerman: boolean }) {
  return <span className="ho-from-to"><Chip shift={FROM_TO[direction].from} isGerman={isGerman} />{isGerman ? "an" : "to"}<Chip shift={FROM_TO[direction].to} isGerman={isGerman} /></span>;
}

export function StatusField({ value, onChange, isGerman }: { value: Status; onChange: (next: Status) => void; isGerman: boolean }) {
  const label = isGerman ? "Stand" : "Status";
  return <div className="ops-field"><span className="ops-field-label">{label}</span><OpsSwitch<Status> label={label} value={value} onChange={onChange}
    options={[{ id: "open", label: isGerman ? "Offen" : "Open" }, { id: "closed", label: isGerman ? "Erledigt" : "Done" }]} /></div>;
}

export function FilterBar({ view, onView, openCount, doneCount, filter, onFilter, onReload, isGerman, children }: {
  view: Status; onView: (next: Status) => void; openCount: number; doneCount: number; filter: Filter; onFilter: (next: Filter) => void;
  onReload: () => Promise<void>; isGerman: boolean; children: ReactNode;
}) {
  const [loading, setLoading] = useState(false);
  const hint = isGerman ? "Text, Ticket, Kunde, Name" : "Text, ticket, customer, name";
  const periods: Array<[Period, string]> = isGerman
    ? [["all", "Ganze Zeit"], ["today", "Heute"], ["week", "Letzte 7 Tage"], ["month", "Letzte 30 Tage"], ["day", "Bestimmter Tag"]]
    : [["all", "All time"], ["today", "Today"], ["week", "Last 7 days"], ["month", "Last 30 days"], ["day", "A certain day"]];
  return (
    <div className="ho-filter">
      <OpsSwitch<Status> label={isGerman ? "Anzeigen" : "Show"} value={view} onChange={onView} options={[
        { id: "open", label: isGerman ? "Offen" : "Open", count: openCount }, { id: "closed", label: isGerman ? "Erledigt" : "Done", count: doneCount },
      ]} />
      <div className="ho-filter-fields">
        <label className="plan-search"><Search aria-hidden="true" /><input type="search" value={filter.query} placeholder={hint} aria-label={isGerman ? "Suchen" : "Search"} onChange={(event) => onFilter({ ...filter, query: event.target.value })} /></label>
        {children}
        <select className="ops-input is-small" aria-label={isGerman ? "Zeitraum" : "Period"} value={filter.period} onChange={(event) => onFilter({ ...filter, period: event.target.value as Period, day: filter.day || dayKey(new Date()) })}>
          {periods.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {filter.period === "day" ? <input type="date" className="ops-input is-small" aria-label={isGerman ? "Tag" : "Day"} value={filter.day} onChange={(event) => onFilter({ ...filter, day: event.target.value })} /> : null}
        <OpsButton kind="quiet" icon={RefreshCw} busy={loading} onClick={() => { setLoading(true); void onReload().finally(() => setLoading(false)); }}>{isGerman ? "Aktualisieren" : "Refresh"}</OpsButton>
      </div>
    </div>
  );
}

export function EntryCard({ entry, title, lead, time, busy, isGerman, onStatus, onEdit, onRemove }: {
  entry: BaseEntry; title: string; lead?: ReactNode; time: string; busy: boolean; isGerman: boolean; onStatus: (next: Status) => void; onEdit: () => void; onRemove: () => void;
}) {
  const { about, todo } = splitNotes(entry.notes);
  const done = entry.status === "closed";
  const [change, erase, mark] = isGerman ? ["Ändern", "Löschen", done ? "Wieder öffnen" : "Erledigt"] : ["Change", "Delete", done ? "Reopen" : "Mark as done"];
  return (
    <article className={`ops-item ho-item ${done ? "is-done" : ""}`}>
      <div>
        <div className="ho-top">{lead}<OpsPill tone={done ? "good" : "warning"}>{done ? (isGerman ? "Erledigt" : "Done") : isGerman ? "Offen" : "Open"}</OpsPill><span className="ops-fact"><Clock aria-hidden="true" />{time}</span></div>
        <h3>{title}</h3>
        <p className="ho-about">{about}</p>
        {todo ? <p className="ho-todo"><b>{isGerman ? "Zu tun" : "To do"}</b>{todo}</p> : null}
        <div className="ops-item-facts">
          <span className="ops-fact"><UserRound aria-hidden="true" />{isGerman ? "Von" : "By"} {entry.createdByName}, {momentWord(entry.createdAt, isGerman)}</span>
          {entry.updatedAt ? <span className="ops-fact"><History aria-hidden="true" />{isGerman ? "Geändert" : "Changed"}{entry.updatedByName ? ` ${isGerman ? "von" : "by"} ${entry.updatedByName}` : ""}, {momentWord(entry.updatedAt, isGerman)}</span> : null}
        </div>
      </div>
      <div className="ops-item-side">
        <OpsButton kind="plain" icon={done ? RotateCcw : Check} busy={busy} onClick={() => onStatus(done ? "open" : "closed")} aria-label={`${mark}: ${title}`}>{mark}</OpsButton>
        <button type="button" className="ops-icon-btn" onClick={onEdit} title={change} aria-label={`${change}: ${title}`}><Pencil /></button>
        <button type="button" className="ops-icon-btn" onClick={onRemove} title={erase} aria-label={`${erase}: ${title}`}><Trash2 /></button>
      </div>
    </article>
  );
}

export function RemoveDialog({ title, remove, onClose, isGerman }: { title: string; remove: () => Promise<void>; onClose: () => void; isGerman: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function run() { setBusy(true); try { await remove(); } catch { setFailed(true); setBusy(false); } }
  return (
    <OpsDialog title={isGerman ? "Wirklich löschen?" : "Really delete?"} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<><OpsButton kind="plain" data-autofocus onClick={onClose}>{isGerman ? "Behalten" : "Keep"}</OpsButton><OpsButton kind="danger" className="is-solid-danger" icon={Trash2} busy={busy} onClick={() => void run()}>{isGerman ? "Endgültig löschen" : "Delete for good"}</OpsButton></>}>
      <p>{isGerman ? `„${title}“ wird gelöscht und kann nicht zurückgeholt werden. Wenn es nur erledigt ist, wähle stattdessen „Erledigt“.` : `“${title}” will be deleted and cannot be restored. If it is simply done, choose “Mark as done” instead.`}</p>
      {failed ? <OpsNotice tone="critical">{isGerman ? "Löschen hat nicht geklappt. Bitte noch einmal versuchen." : "Deleting failed. Please try again."}</OpsNotice> : null}
    </OpsDialog>
  );
}
