import { useEffect, useState } from "react";
import { Plus, Loader2, AlertTriangle, Trash2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import { EmployeePicker } from "../shared/EmployeePicker";
import { adminListWeeklyActions, adminCreateWeeklyAction, adminUpdateWeeklyAction, type WeeklyAction, adminDeleteWeeklyAction } from "../../api/operations";

const STATUSES = ["open", "in_progress", "blocked", "completed", "cancelled"] as const;
const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground w-full";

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
        <button type="button" onClick={() => setEditing({ ...BLANK })} className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Aktion" : "New action"}
        </button>
      </div>
      {editing && (
        <EnterpriseCard>
          <div className="grid gap-3 md:grid-cols-2">
            <input className={inputCls} placeholder={isGerman ? "Titel" : "Title"} maxLength={120} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <input type="date" className={inputCls} value={editing.dueDate || ""} onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })} />
            <textarea className={`${inputCls} md:col-span-2`} rows={2} placeholder={isGerman ? "Beschreibung" : "Description"} value={editing.description || ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            <textarea className={`${inputCls} md:col-span-2`} rows={2} placeholder={isGerman ? "Erwartetes Ergebnis" : "Expected result"} value={editing.expectedResult || ""} onChange={(e) => setEditing({ ...editing, expectedResult: e.target.value })} />
            <select className={inputCls} value={editing.priority || "normal"} onChange={(e) => setEditing({ ...editing, priority: e.target.value as any })}>
              <option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option>
            </select>
            <div className="md:col-span-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">{isGerman ? "Verantwortliche" : "Responsible"}</div>
              <EmployeePicker selected={editing.employeeIds || []} onChange={(ids) => setEditing({ ...editing, employeeIds: ids })} />
            </div>
          </div>
          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void save()} className="rounded-lg border border-emerald-500/40 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">{isGerman ? "Speichern" : "Save"}</button>
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">{isGerman ? "Abbrechen" : "Cancel"}</button>
          </div>
        </EnterpriseCard>
      )}
      <EnterpriseCard noPadding>
        <div className="divide-y divide-border/30">
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 p-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {item.overdue && <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
                  {item.title}
                </div>
                <div className="text-[11px] text-muted-foreground">{isGerman ? "Fällig" : "Due"} {item.dueDate} · {item.employeeIds.length} {isGerman ? "Mitarbeiter" : "employees"}</div>
              </div>
              <select className="rounded-md border border-border/40 bg-background/80 px-2 py-1 text-xs text-foreground" value={item.status}
                onChange={(e) => void adminUpdateWeeklyAction(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-rose-400">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {items.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Keine Weekly Actions." : "No weekly actions."}</p>}
        </div>
      </EnterpriseCard>
    </div>
  );
}
