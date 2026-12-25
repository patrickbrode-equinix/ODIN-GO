/* ================================================ */
/* Admin settings per person: binding special rules  */
/* and individual limits                              */
/* ================================================ */

import { useCallback, useEffect, useState } from "react";
import { Lock, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { api } from "../../api/api";
import { Button } from "../ui/button";
import { SearchableSelect } from "../ui/SearchableSelect";
import { LimitGrid } from "./LimitGrid";
import { describeLimits, type LimitMeta, type Limits } from "./limits";
import { errorText, FIELD, NumberField, Panel, StatusLine, Switch, type StatusMessage } from "./SettingControls";

interface RuleConfig { block_shift: string; base_shift: string; blocks_per_month: number }
interface SpecialRule {
  id: number | null; ruleKey: string | null; userId: number | null; employeeName: string; matchedBy: "user_id" | "name"; config: RuleConfig;
  description: string; isSystem: boolean; isActive: boolean; note: string | null; updatedBy: string | null; updatedAt: string | null;
}
interface EmployeeLimit { userId: number; name: string; configured: boolean; limits: Limits; forbidden_shifts: string[]; exempt_from_weekend_fairness: boolean }

const SHIFTS = ["E1", "E2", "L1", "L2", "N"];
const WEEKDAY_SHIFTS = ["E1", "E2", "L1", "L2"];
const NEW_RULE = { userId: "", block_shift: "L2", base_shift: "E1", blocks_per_month: 1, note: "" };

export function PeopleRules({ isGerman, writable }: { isGerman: boolean; writable: boolean }) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const [rules, setRules] = useState<SpecialRule[]>([]);
  const [employees, setEmployees] = useState<EmployeeLimit[]>([]);
  const [meta, setMeta] = useState<LimitMeta | null>(null);
  const [draft, setDraft] = useState<(typeof NEW_RULE & { id: number | null; isSystem?: boolean }) | null>(null);
  const [edited, setEdited] = useState<EmployeeLimit | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<StatusMessage | null>(null);

  const load = useCallback(async () => {
    try {
      const [ruleAnswer, limitAnswer] = await Promise.all([api.get("/shift-config/special-rules"), api.get("/shift-config/employee-limits")]);
      setRules(ruleAnswer.data.rules || []); setEmployees(limitAnswer.data.employees || []); setMeta(limitAnswer.data.meta);
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, isGerman ? "Regeln konnten nicht geladen werden." : "Rules could not be loaded.") });
    }
  }, [isGerman]);
  useEffect(() => { void load(); }, [load]);

  const run = async (action: () => Promise<unknown>, text: string) => {
    setBusy(true); setMessage(null);
    try {
      await action(); await load();
      setDraft(null); setEdited(null);
      setMessage({ ok: true, text });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t("Speichern fehlgeschlagen.", "Saving failed.")) });
    } finally {
      setBusy(false);
    }
  };
  const saveRule = () => {
    if (!draft) return;
    const userId = Number(draft.userId);
    const config = { block_shift: draft.block_shift, base_shift: draft.base_shift, blocks_per_month: draft.blocks_per_month };
    const saved = t("Sonderregel gespeichert. Gilt ab der nächsten Planerstellung.", "Special rule saved. Applies from the next plan generation.");
    if (draft.id === null) void run(() => api.post("/shift-config/special-rules", { userId, config, note: draft.note }), saved);
    else void run(() => api.put(`/shift-config/special-rules/${draft.id}`, draft.isSystem ? { userId } : { userId, config }), saved);
  };
  const options = employees.map((employee) => ({ value: String(employee.userId), label: employee.name }));
  const select = (key: "block_shift" | "base_shift", label: string) => draft && (
    <label className="text-sm text-muted-foreground">{label}
      <select value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} className={`${FIELD} mt-1 block w-full`}>{WEEKDAY_SHIFTS.map((code) => <option key={code}>{code}</option>)}</select>
    </label>
  );

  return (
    <div className="min-w-0 space-y-4">
      {message ? <div className="flex rounded-xl border border-border bg-card p-3"><StatusLine message={message} /></div> : null}
      <Panel title={t("Verbindliche Sonderregeln", "Binding special rules")} description={t("Eine Sonderregel legt den Plan einer Person fest: ganze Wochen von Montag bis Freitag, kein regulärer Wochenenddienst. Wünsche, Optimierung und automatische Anpassungen ändern sie nicht. Urlaub, Krankheit, Abwesenheiten, Feiertage und gesetzliche Regeln gehen vor.", "A special rule fixes the plan of one person: complete weeks from Monday to Friday, no regular weekend duty. Wishes, optimisation and automatic adjustments do not change it. Vacation, sickness, absences, holidays and legal rules come first.")}>
        <ul className="space-y-2">
          {rules.map((rule) => (
            <li key={rule.id ?? rule.ruleKey} className={`flex flex-wrap items-start gap-3 rounded-lg border border-border bg-background/60 p-3 ${rule.isActive ? "" : "opacity-60"}`}>
              <div className="min-w-0 flex-1 basis-72">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">{rule.employeeName}
                  {rule.isSystem ? <span className="inline-flex items-center gap-1 rounded-full border border-primary/50 bg-primary/10 px-2 py-0.5 text-xs font-medium"><Lock className="h-3 w-3" />{t("fest verankert", "built in")}</span> : null}
                  {!rule.isActive ? <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">{t("ausgeschaltet", "switched off")}</span> : null}
                </div>
                <p className="mt-0.5 text-sm leading-6 text-foreground">{rule.description}</p>
                {rule.note ? <p className="text-[13px] text-muted-foreground">{rule.note}</p> : null}
                <p className="text-[13px] text-muted-foreground">
                  {rule.matchedBy === "user_id" ? t(`Zugeordnet über Benutzer-ID ${rule.userId}`, `Matched by user ID ${rule.userId}`) : t("Zugeordnet über den Namen. Bitte ein Benutzerkonto verknüpfen, damit die Regel auch bei einer Namensänderung gilt.", "Matched by name. Please link a user account so that the rule survives a change of name.")}
                </p>
              </div>
              {writable && rule.id !== null ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setDraft({ id: rule.id, isSystem: rule.isSystem, userId: String(rule.userId ?? ""), ...rule.config, note: rule.note || "" })}><Pencil />{rule.isSystem ? t("Konto verknüpfen", "Link account") : t("Bearbeiten", "Edit")}</Button>
                  {!rule.isSystem ? <>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => api.put(`/shift-config/special-rules/${rule.id}`, { isActive: !rule.isActive }), t("Sonderregel geändert.", "Special rule changed."))}>{rule.isActive ? t("Ausschalten", "Switch off") : t("Einschalten", "Switch on")}</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(t(`Sonderregel für ${rule.employeeName} löschen?`, `Delete the special rule of ${rule.employeeName}?`))) void run(() => api.delete(`/shift-config/special-rules/${rule.id}`), t("Sonderregel gelöscht.", "Special rule deleted.")); }}><Trash2 />{t("Löschen", "Delete")}</Button>
                  </> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {draft ? (
          <div className="space-y-3 rounded-lg border border-primary/50 bg-primary/5 p-3">
            <h3 className="text-sm font-semibold text-foreground">{draft.id === null ? t("Neue Sonderregel", "New special rule") : t("Sonderregel bearbeiten", "Edit special rule")}</h3>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="text-sm text-muted-foreground"><div className="mb-1">{t("Person", "Person")}</div><SearchableSelect value={draft.userId} options={options} emptyLabel={t("Person auswählen", "Choose a person")} onChange={(userId) => setDraft({ ...draft, userId })} /></div>
              {!draft.isSystem ? <>
                {select("block_shift", t("Schicht der Blockwoche", "Shift of the block week"))}
                {select("base_shift", t("Schicht der übrigen Wochen", "Shift of the other weeks"))}
                <label className="text-sm text-muted-foreground">{t("Blockwochen pro Monat", "Block weeks per month")}<div className="mt-1"><NumberField label={t("Blockwochen pro Monat", "Block weeks per month")} min={1} max={3} value={draft.blocks_per_month} onChange={(value) => setDraft({ ...draft, blocks_per_month: value ?? 1 })} /></div></label>
              </> : null}
            </div>
            {draft.id === null ? <label className="block text-sm text-muted-foreground">{t("Begründung oder Notiz", "Reason or note")}<input value={draft.note} maxLength={500} onChange={(event) => setDraft({ ...draft, note: event.target.value })} className={`${FIELD} mt-1 block w-full`} /></label> : null}
            <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy || !draft.userId} onClick={saveRule}><Save />{t("Sonderregel speichern", "Save special rule")}</Button><Button size="sm" variant="outline" onClick={() => setDraft(null)}><X />{t("Abbrechen", "Cancel")}</Button></div>
          </div>
        ) : writable ? <Button size="sm" variant="outline" onClick={() => setDraft({ ...NEW_RULE, id: null })}><Plus />{t("Sonderregel hinzufügen", "Add special rule")}</Button> : null}
      </Panel>

      <Panel title={t("Individuelle Grenzwerte und Ausschlüsse", "Individual limits and exclusions")} description={t("Gehen den allgemeinen Grenzwerten vor. Mitarbeitende sehen sie nicht.", "Take precedence over the general limits. Employees do not see them.")}>
        <SearchableSelect value={edited ? String(edited.userId) : ""} options={options} emptyLabel={t("Person zum Bearbeiten auswählen", "Choose a person to edit")} disabled={!writable} onChange={(value) => setEdited(employees.find((employee) => String(employee.userId) === value) || null)} />
        {edited && meta ? (
          <div className="space-y-3 rounded-lg border border-primary/50 bg-primary/5 p-3">
            <h3 className="text-sm font-semibold text-foreground">{edited.name}</h3>
            <LimitGrid limits={edited.limits} meta={meta} isGerman={isGerman} onChange={(limits) => setEdited({ ...edited, limits })} />
            <fieldset><legend className="text-sm font-medium text-foreground">{t("Gesperrte Schichten", "Forbidden shifts")}</legend>
              <div className="mt-1.5 flex flex-wrap gap-4">{SHIFTS.map((code) => <label key={code} className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" className="h-4 w-4" checked={edited.forbidden_shifts.includes(code)} onChange={() => setEdited({ ...edited, forbidden_shifts: edited.forbidden_shifts.includes(code) ? edited.forbidden_shifts.filter((entry) => entry !== code) : [...edited.forbidden_shifts, code] })} />{code}</label>)}</div>
            </fieldset>
            <Switch checked={edited.exempt_from_weekend_fairness} onChange={(value) => setEdited({ ...edited, exempt_from_weekend_fairness: value })} label={t("Vom Wochenendausgleich ausnehmen", "Exempt from the weekend balance")} hint={t("Die Person wird nicht mit anderen verglichen, zum Beispiel wegen einer vertraglichen Regelung.", "The person is not compared with others, for example because of a contract.")} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => void run(() => api.put(`/shift-config/employee-limits/${edited.userId}`, { limits: edited.limits, forbidden_shifts: edited.forbidden_shifts, exempt_from_weekend_fairness: edited.exempt_from_weekend_fairness }), t(`Grenzwerte für ${edited.name} gespeichert.`, `Limits of ${edited.name} saved.`))}><Save />{t("Grenzwerte speichern", "Save limits")}</Button>
              <Button size="sm" variant="outline" onClick={() => setEdited(null)}><X />{t("Abbrechen", "Cancel")}</Button>
            </div>
          </div>
        ) : null}
        {meta ? (
          <ul className="space-y-2">
            {employees.filter((employee) => employee.configured).map((employee) => (
              <li key={employee.userId} className="flex flex-wrap items-start gap-3 rounded-lg border border-border bg-background/60 p-3">
                <div className="min-w-0 flex-1 basis-72 text-sm text-foreground"><strong className="font-semibold">{employee.name}</strong>
                  <div className="leading-6 text-muted-foreground">{[...describeLimits(employee.limits, meta, isGerman), ...(employee.forbidden_shifts.length ? [`${t("gesperrt", "forbidden")}: ${employee.forbidden_shifts.join(", ")}`] : []), ...(employee.exempt_from_weekend_fairness ? [t("ohne Wochenendausgleich", "no weekend balance")] : [])].join(" · ")}</div>
                </div>
                {writable ? <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setEdited(employee)}><Pencil />{t("Bearbeiten", "Edit")}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(t(`Grenzwerte für ${employee.name} entfernen?`, `Remove the limits of ${employee.name}?`))) void run(() => api.put(`/shift-config/employee-limits/${employee.userId}`, {}), t("Grenzwerte entfernt.", "Limits removed.")); }}><Trash2 />{t("Entfernen", "Remove")}</Button></div> : null}
              </li>
            ))}
            {!employees.some((employee) => employee.configured) ? <li className="text-sm text-muted-foreground">{t("Keine individuellen Grenzwerte hinterlegt.", "No individual limits set.")}</li> : null}
          </ul>
        ) : null}
      </Panel>
    </div>
  );
}
