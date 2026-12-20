import { useEffect, useState } from "react";
import { Plus, Loader2, Trash2 } from "lucide-react";
import { Lightbulb as OpsEmptyIcon } from "lucide-react";
import { OPS_INPUT, OPS_SELECT, OPS_BTN_PRIMARY, OPS_BTN_SUCCESS, OPS_BTN_SECONDARY, OPS_BTN_ICON_DANGER, OPS_CARD, OpsEmptyState, FieldHelp } from "./OpsUi";
import { useLanguage } from "../../context/LanguageContext";
import { EmployeePicker } from "../shared/EmployeePicker";
import { adminListIdeas, adminCreateIdea, adminUpdateIdea, adminListIdeaCategories, type ImprovementIdea, type IdeaCategory, adminDeleteIdea } from "../../api/operations";

const STATUSES = ["new", "under_review", "approved", "in_progress", "implemented", "rejected", "archived"] as const;
const inputCls = OPS_INPUT;

const BLANK: Partial<ImprovementIdea> = { title: "", description: "", implementationSuggestion: "", employeeIds: [] };

export default function IdeasAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [items, setItems] = useState<ImprovementIdea[]>([]);
  const [categories, setCategories] = useState<IdeaCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<ImprovementIdea> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setLoading(true);
    const [ideas, cats] = await Promise.all([adminListIdeas(), adminListIdeaCategories()]);
    setItems(ideas);
    setCategories(cats);
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []);

  async function save() {
    if (!editing?.title || !editing?.description || !editing?.implementationSuggestion || !editing.employeeIds?.length) {
      setError(isGerman ? "Titel, Beschreibung, Umsetzungsvorschlag und mind. ein Mitarbeiter sind erforderlich" : "Title, description, implementation suggestion and at least one employee are required");
      return;
    }
    setError(null);
    try {
      if (editing.id) await adminUpdateIdea(editing.id, editing);
      else await adminCreateIdea(editing);
      setEditing(null);
      await reload();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message);
    }
  }

  async function removeItem(item: ImprovementIdea) {
    const label = `Idee „${item.title}“`;
    if (!window.confirm(isGerman
      ? `${label} endgültig löschen? Das kann nicht rückgängig gemacht werden.`
      : `Permanently delete ${label}? This cannot be undone.`)) return;
    try {
      await adminDeleteIdea(item.id);
      await reload();
    } catch (e: any) {
      window.alert(e?.response?.data?.error || e?.message || "Löschen fehlgeschlagen");
    }
  }

  if (loading) return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => setEditing({ ...BLANK })} className={OPS_BTN_PRIMARY}>
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Idee" : "New idea"}
        </button>
        <FieldHelp text={isGerman ? "Öffnet ein leeres Formular, um eine neue Verbesserungsidee anzulegen." : "Opens an empty form to create a new improvement idea."} />
      </div>
      {editing && (
        <div className={`${OPS_CARD} p-5`}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
            <input className={inputCls} placeholder={isGerman ? "Titel (max. 80)" : "Title (max 80)"} maxLength={80} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              <FieldHelp text={isGerman ? "Kurzer Titel der Idee, maximal 80 Zeichen. Pflichtfeld." : "Short title of the idea, max. 80 characters. Required."} />
            </div>
            <div className="space-y-1">
            <select className={inputCls} value={editing.categoryId ?? ""} onChange={(e) => setEditing({ ...editing, categoryId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">{isGerman ? "Kategorie wählen" : "Select category"}</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
              <FieldHelp text={isGerman ? "Bereich, zu dem die Idee gehört. Optional." : "Area the idea belongs to. Optional."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <textarea className={`${inputCls} md:col-span-2`} rows={2} maxLength={300} placeholder={isGerman ? "Beschreibung (max. 300)" : "Description (max 300)"} value={editing.description || ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              <FieldHelp text={isGerman ? "Welches Problem löst die Idee bzw. worum geht es? Pflichtfeld, maximal 300 Zeichen." : "Which problem does the idea solve or what is it about? Required, max. 300 characters."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <textarea className={`${inputCls} md:col-span-2`} rows={2} maxLength={500} placeholder={isGerman ? "Umsetzungsvorschlag (max. 500)" : "Implementation suggestion (max 500)"} value={editing.implementationSuggestion || ""} onChange={(e) => setEditing({ ...editing, implementationSuggestion: e.target.value })} />
              <FieldHelp text={isGerman ? "Wie könnte die Idee umgesetzt werden? Pflichtfeld, maximal 500 Zeichen." : "How could the idea be implemented? Required, max. 500 characters."} />
            </div>
            <div className="md:col-span-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">{isGerman ? "Beteiligte Mitarbeiter" : "Involved employees"} <FieldHelp text={isGerman ? "Mitarbeiter, die an der Idee beteiligt sind. Mindestens eine Person ist Pflicht." : "Employees involved in the idea. At least one person is required."} /></div>
              <EmployeePicker selected={editing.employeeIds || []} onChange={(ids) => setEditing({ ...editing, employeeIds: ids })} />
            </div>
          </div>
          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void save()} className={OPS_BTN_SUCCESS}>{isGerman ? "Speichern" : "Save"}</button><FieldHelp text={isGerman ? "Speichert die Idee. Titel, Beschreibung, Umsetzungsvorschlag und mindestens ein Beteiligter müssen angegeben sein." : "Saves the idea. Title, description, implementation suggestion and at least one involved employee are required."} />
            <button type="button" onClick={() => setEditing(null)} className={OPS_BTN_SECONDARY}>{isGerman ? "Abbrechen" : "Cancel"}</button><FieldHelp text={isGerman ? "Verwirft die Eingaben und schließt das Formular, ohne zu speichern." : "Discards the input and closes the form without saving."} />
          </div>
        </div>
      )}
      <div className={OPS_CARD}>
        <div className="divide-y divide-white/[0.06]">
          {items.map((item) => (
            <div key={item.id} className="group flex items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-white/[0.035]">
              <div>
                <div className="text-sm font-semibold text-foreground">{item.title}</div>
                <div className="text-[11px] text-muted-foreground">{categories.find((c) => c.id === item.categoryId)?.label || "–"} · {item.employeeIds.length} {isGerman ? "Mitarbeiter" : "employees"}</div>
              </div>
              <select className={OPS_SELECT} value={item.status}
                onChange={(e) => void adminUpdateIdea(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <FieldHelp text={isGerman ? "Aktueller Status der Idee, z. B. neu, in Prüfung oder umgesetzt. Eine Änderung wird sofort gespeichert." : "Current status of the idea, e.g. new, under review or implemented. A change is saved immediately."} />
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className={OPS_BTN_ICON_DANGER}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <FieldHelp text={isGerman ? "Löscht diese Idee endgültig. Das kann nicht rückgängig gemacht werden." : "Permanently deletes this idea. This cannot be undone."} />
            </div>
          ))}
          {items.length === 0 && <OpsEmptyState icon={OpsEmptyIcon} message={isGerman ? "Keine Ideen." : "No ideas."} />}
        </div>
      </div>
    </div>
  );
}
