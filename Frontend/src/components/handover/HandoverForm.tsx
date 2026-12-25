import { useState } from "react";
import { BOOK_CATEGORY, say } from "../operations/opsModel";
import { OpsButton, OpsDialog, OpsField, OpsMore, OpsNotice, OpsSwitch } from "../operations/OpsKit";
import { DIRECTIONS, NOTES_MAX, TEAMS, TEAM_WORDS, TICKET_TOPICS, TOPICS, directionAt, joinNotes, splitNotes, toLocalInput, type BaseEntry, type Handover, type Status, type Team, type TeamHandover, type Topic } from "./handoverModel";
import { FromTo, StatusField, isGone } from "./HandoverKit";

type Kind = "shift" | "team";
type Key = "about" | "ticketNumber" | "customerName" | "handoverAt";

/** One form for both pages. Fields the server needs are asked for, the rest is marked as optional. */
export default function HandoverForm({ kind, entry, isGerman, onClose, onSave }: {
  kind: Kind; entry: BaseEntry | null; isGerman: boolean; onClose: () => void; onSave: (input: Record<string, unknown>) => Promise<void>;
}) {
  const shift = entry as Handover | null;
  const [form, setForm] = useState(() => ({
    direction: shift?.direction ?? directionAt(new Date()), category: shift?.category ?? ("general_information" as Topic), team: (entry as TeamHandover | null)?.team ?? ("frost" as Team),
    ...splitNotes(entry?.notes ?? ""), ticketNumber: entry?.ticketNumber ?? "", customerName: entry?.customerName ?? "",
    handoverAt: toLocalInput(shift?.handoverAt ?? new Date()), status: entry?.status ?? ("open" as Status),
  }));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ key?: Key; text: string } | null>(null);
  const withTicket = kind === "team" || TICKET_TOPICS.has(form.category);
  const t = (de: string, en: string) => (isGerman ? de : en);
  const set = (change: Partial<typeof form>) => { setForm((before) => ({ ...before, ...change })); setProblem(null); };
  const wrong = (key: Key) => (problem?.key === key ? <span className="ops-field-error">{problem.text}</span> : null);
  const field = (key: Key) => ({ id: `ho-${key}`, className: "ops-input", value: form[key], "aria-invalid": problem?.key === key || undefined, onChange: (event: { target: { value: string } }) => set({ [key]: event.target.value }) });

  function check(notes: string): { key: Key; text: string } | null {
    if (withTicket && !form.ticketNumber.trim()) return { key: "ticketNumber", text: t("Bitte die Ticketnummer eintragen.", "Please enter the ticket number.") };
    if (withTicket && !form.customerName.trim()) return { key: "customerName", text: t("Bitte den Kunden eintragen.", "Please enter the customer.") };
    if (!form.about.trim()) return { key: "about", text: t("Bitte kurz schreiben, worum es geht.", "Please write briefly what it is about.") };
    if (notes.length > NOTES_MAX) return { key: "about", text: t(`Bitte auf höchstens ${NOTES_MAX} Zeichen kürzen.`, `Please shorten it to ${NOTES_MAX} characters.`) };
    if (kind === "shift" && Number.isNaN(Date.parse(form.handoverAt))) return { key: "handoverAt", text: t("Bitte Tag und Uhrzeit wählen.", "Please choose day and time.") };
    return null;
  }

  async function save() {
    const notes = joinNotes(form.about, form.todo, isGerman);
    const found = check(notes);
    if (found) {
      setProblem(found);
      const target = document.getElementById(`ho-${found.key}`);
      target?.closest("details")?.setAttribute("open", "");
      target?.focus();
      return;
    }
    setBusy(true);
    const common = { notes, status: form.status, ticketNumber: withTicket ? form.ticketNumber.trim() : "", customerName: withTicket ? form.customerName.trim() : "" };
    try {
      await onSave(kind === "team" ? { ...common, team: form.team } : { ...common, direction: form.direction, category: form.category, handoverAt: new Date(form.handoverAt).toISOString() });
    } catch (error) {
      setProblem({ text: isGone(error) ? t("Diesen Eintrag hat inzwischen jemand gelöscht. Kopiere deinen Text und lege ihn neu an.", "Somebody has deleted this entry. Copy your text and add it again.")
        : t("Speichern hat nicht geklappt. Dein Text ist noch da, bitte noch einmal versuchen.", "Saving failed. Your text is still here, please try again.") });
      setBusy(false);
    }
  }

  const title = kind === "shift" ? (entry ? t("Übergabe ändern", "Change handover") : t("Übergabe schreiben", "Write a handover")) : entry ? t("Eintrag ändern", "Change entry") : t("Ticket abgeben", "Hand over a ticket");
  const which = t("Von welcher an welche Schicht?", "From which shift to which?");
  return (
    <OpsDialog title={title} onClose={onClose} closeLabel={t("Schließen", "Close")}
      footer={<><OpsButton kind="plain" onClick={onClose}>{t("Abbrechen", "Cancel")}</OpsButton><OpsButton busy={busy} onClick={() => void save()}>{t("Speichern", "Save")}</OpsButton></>}>
      <div className="ops-stack">
        <div className="ops-form">
          {kind === "shift" ? (
            <>
              <div className="ops-field is-wide"><span className="ops-field-label">{which}</span>
                <div className="ho-directions" role="group" aria-label={which}>{DIRECTIONS.map((direction) => <button key={direction} type="button" aria-pressed={form.direction === direction} onClick={() => set({ direction })}><FromTo direction={direction} isGerman={isGerman} /></button>)}</div>
              </div>
              <div className="ops-field is-wide"><span className="ops-field-label">{t("Thema", "Topic")}</span>
                <OpsSwitch<Topic> label={t("Thema", "Topic")} value={form.category} onChange={(category) => set({ category })} options={TOPICS.map((id) => ({ id, label: say(isGerman, BOOK_CATEGORY[id]) }))} />
              </div>
            </>
          ) : (
            <div className="ops-field is-wide"><span className="ops-field-label">{t("Welches Team ist jetzt zuständig?", "Which team is responsible now?")}</span>
              <OpsSwitch<Team> label={t("Zuständiges Team", "Responsible team")} value={form.team} onChange={(team) => set({ team })} options={TEAMS.map((id) => ({ id, label: say(isGerman, TEAM_WORDS[id]) }))} />
            </div>
          )}
          {withTicket ? (
            <>
              <OpsField label={t("Ticketnummer", "Ticket number")}><input {...field("ticketNumber")} maxLength={120} placeholder={t("z. B. 5-2630…", "e.g. 5-2630…")} />{wrong("ticketNumber")}</OpsField>
              <OpsField label={t("Kunde", "Customer")}><input {...field("customerName")} maxLength={240} />{wrong("customerName")}</OpsField>
            </>
          ) : null}
          <OpsField wide label={t("Worum geht es?", "What is it about?")}><textarea {...field("about")} rows={3} data-autofocus={kind === "shift" || undefined}
            placeholder={t("Zum Beispiel: Alarm an der Kühlung in Halle 2, Technik ist informiert.", "For example: cooling alarm in hall 2, engineering is informed.")} />{wrong("about")}</OpsField>
          <OpsField wide label={t("Was ist zu tun?", "What needs to be done?")} optional={t("freiwillig", "optional")}><textarea className="ops-input" rows={2} value={form.todo} onChange={(event) => set({ todo: event.target.value })} /></OpsField>
        </div>
        <OpsMore label={t("Weitere Angaben", "More details")}>
          <div className="ops-form">
            {kind === "shift" ? <OpsField label={t("Tag und Uhrzeit der Übergabe", "Day and time of the handover")}><input {...field("handoverAt")} type="datetime-local" />{wrong("handoverAt")}</OpsField> : null}
            <StatusField value={form.status} onChange={(status) => set({ status })} isGerman={isGerman} />
          </div>
        </OpsMore>
        {problem && !problem.key ? <OpsNotice tone="critical">{problem.text}</OpsNotice> : null}
      </div>
    </OpsDialog>
  );
}
