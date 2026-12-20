import { useEffect, useState } from "react";
import { Plus, Loader2, AlertTriangle, Trash2 } from "lucide-react";
import { ListChecks as OpsEmptyIcon } from "lucide-react";
import { OPS_INPUT, OPS_SELECT, OPS_BTN_PRIMARY, OPS_BTN_SUCCESS, OPS_BTN_SECONDARY, OPS_BTN_ICON_DANGER, OPS_CARD, OpsEmptyState, FieldHelp } from "./OpsUi";
import { useLanguage } from "../../context/LanguageContext";
import { EmployeePicker } from "../shared/EmployeePicker";
import { adminListWeeklyActions, adminCreateWeeklyAction, adminUpdateWeeklyAction, type WeeklyAction, adminDeleteWeeklyAction } from "../../api/operations";

const STATUSES = ["open", "in_progress", "blocked", "completed", "cancelled"] as const;
const inputCls = OPS_INPUT;

const BLANK: Partial<WeeklyAction> = { title: "", description: "", expectedResult: "", priority: "normal", employeeIds: [] };

export default function WeeklyActionsAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [items, setItems] = useState<WeeklyAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<WeeklyAction> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setLoading(true);
    setItems(await adminListWeeklyActions());
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []);

  async function save() {
    if (!editing?.title || !editing?.dueDate || !editing.employeeIds?.length) {
      setError(isGerman ? "Titel, Fälligkeitsdatum und mind. ein Mitarbeiter sind erforderlich" : "Title, due date and at least one employee are required");
      return;
    }
    setError(null);
    try {
      if (editing.id) await adminUpdateWeeklyAction(editing.id, editing);
      else await adminCreateWeeklyAction(editing);
      setEditing(null);
      await reload();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message);
    }
  }

  async function removeItem(item: WeeklyAction) {
    const label = `Weekly Action „${item.title}“`;
    if (!window.confirm(isGerman
      ? `${label} endgültig löschen? Das kann nicht rückgängig gemacht werden.`
      : `Permanently delete ${label}? This cannot be undone.`)) return;
    try {
      await adminDeleteWeeklyAction(item.id);
      await reload();
    } catch (e: any) {
      window.alert(e?.response?.data?.error || e?.message || "Löschen fehlgeschlagen");
    }
  }

  if (loading) return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  const openCount = items.filter((i) => i.status === "open" || i.status === "in_progress").length;
  const overdueCount = items.filter((i) => i.overdue).length;
  const completedCount = items.filter((i) => i.status === "completed").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-4 text-xs text-muted-foreground">
          <span>{isGerman ? "Offen" : "Open"}: <strong className="text-foreground">{openCount}</strong></span>
          <span>{isGerman ? "Überfällig" : "Overdue"}: <strong className="text-amber-400">{overdueCount}</strong></span>
          <span>{isGerman ? "Erledigt" : "Completed"}: <strong className="text-emerald-400">{completedCount}</strong></span>
        </div>
        <button type="button" onClick={() => setEditing({ ...BLANK })} className={OPS_BTN_PRIMARY}>
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Aktion" : "New action"}
        </button>
        <FieldHelp text={isGerman ? "Öffnet ein leeres Formular, um eine neue Wochenaktion anzulegen." : "Opens an empty form to create a new weekly action."} />
      </div>
      {editing && (
        <div className={`${OPS_CARD} p-5`}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
            <input className={inputCls} placeholder={isGerman ? "Titel" : "Title"} maxLength={120} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              <FieldHelp text={isGerman ? "Kurze Bezeichnung der Aktion, maximal 120 Zeichen. Pflichtfeld." : "Short name of the action, max. 120 characters. Required."} />
            </div>
            <div className="space-y-1">
            <input type="date" className={inputCls} value={editing.dueDate || ""} onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })} />
              <FieldHelp text={isGerman ? "Datum, bis zu dem die Aktion erledigt sein soll. Pflichtfeld." : "Date by which the action should be done. Required."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <textarea className={`${inputCls} md:col-span-2`} rows={2} placeholder={isGerman ? "Beschreibung" : "Description"} value={editing.description || ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              <FieldHelp text={isGerman ? "Was genau getan werden soll. Optional." : "What exactly should be done. Optional."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <textarea className={`${inputCls} md:col-span-2`} rows={2} placeholder={isGerman ? "Erwartetes Ergebnis" : "Expected result"} value={editing.expectedResult || ""} onChange={(e) => setEditing({ ...editing, expectedResult: e.target.value })} />
              <FieldHelp text={isGerman ? "Woran man erkennt, dass die Aktion erfolgreich erledigt ist. Optional." : "How to tell that the action was completed successfully. Optional."} />
            </div>
            <div className="space-y-1">
            <select className={inputCls} value={editing.priority || "normal"} onChange={(e) => setEditing({ ...editing, priority: e.target.value as any })}>
              <option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option>
            </select>
              <FieldHelp text={isGerman ? "Dringlichkeit: Normal, Hoch oder Kritisch." : "Urgency: normal, high or critical."} />
            </div>
            <div className="md:col-span-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">{isGerman ? "Verantwortliche" : "Responsible"} <FieldHelp text={isGerman ? "Mitarbeiter, die für die Aktion verantwortlich sind. Mindestens eine Person ist Pflicht." : "Employees responsible for the action. At least one person is required."} /></div>
              <EmployeePicker selected={editing.employeeIds || []} onChange={(ids) => setEditing({ ...editing, employeeIds: ids })} />
            </div>
          </div>
          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void save()} className={OPS_BTN_SUCCESS}>{isGerman ? "Speichern" : "Save"}</button><FieldHelp text={isGerman ? "Speichert die Wochenaktion. Titel, Fälligkeitsdatum und mindestens ein Verantwortlicher müssen angegeben sein." : "Saves the weekly action. Title, due date and at least one responsible person are required."} />
            <button type="button" onClick={() => setEditing(null)} className={OPS_BTN_SECONDARY}>{isGerman ? "Abbrechen" : "Cancel"}</button><FieldHelp text={isGerman ? "Verwirft die Eingaben und schließt das Formular, ohne zu speichern." : "Discards the input and closes the form without saving."} />
          </div>
        </div>
      )}
      <div className={OPS_CARD}>
        <div className="divide-y divide-white/[0.06]">
          {items.map((item) => (
            <div key={item.id} className="group flex items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-white/[0.035]">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {item.overdue && <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
                  {item.title}
                </div>
                <div className="text-[11px] text-muted-foreground">{isGerman ? "Fällig" : "Due"} {item.dueDate} · {item.employeeIds.length} {isGerman ? "Mitarbeiter" : "employees"}</div>
              </div>
              <select className={OPS_SELECT} value={item.status}
                onChange={(e) => void adminUpdateWeeklyAction(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <FieldHelp text={isGerman ? "Aktueller Status der Aktion. Eine Änderung wird sofort gespeichert." : "Current status of the action. A change is saved immediately."} />
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className={OPS_BTN_ICON_DANGER}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <FieldHelp text={isGerman ? "Löscht diese Wochenaktion endgültig. Das kann nicht rückgängig gemacht werden." : "Permanently deletes this weekly action. This cannot be undone."} />
            </div>
          ))}
          {items.length === 0 && <OpsEmptyState icon={OpsEmptyIcon} message={isGerman ? "Keine Weekly Actions." : "No weekly actions."} />}
        </div>
      </div>
    </div>
  );
}
