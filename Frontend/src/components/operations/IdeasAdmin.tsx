import { useEffect, useState } from "react";
import { Plus, Loader2, Trash2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import { EmployeePicker } from "../shared/EmployeePicker";
import { adminListIdeas, adminCreateIdea, adminUpdateIdea, adminListIdeaCategories, type ImprovementIdea, type IdeaCategory, adminDeleteIdea } from "../../api/operations";

const STATUSES = ["new", "under_review", "approved", "in_progress", "implemented", "rejected", "archived"] as const;
const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground w-full";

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
        <button type="button" onClick={() => setEditing({ ...BLANK })} className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Idee" : "New idea"}
        </button>
      </div>
      {editing && (
        <EnterpriseCard>
          <div className="grid gap-3 md:grid-cols-2">
            <input className={inputCls} placeholder={isGerman ? "Titel (max. 80)" : "Title (max 80)"} maxLength={80} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <select className={inputCls} value={editing.categoryId ?? ""} onChange={(e) => setEditing({ ...editing, categoryId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">{isGerman ? "Kategorie wählen" : "Select category"}</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <textarea className={`${inputCls} md:col-span-2`} rows={2} maxLength={300} placeholder={isGerman ? "Beschreibung (max. 300)" : "Description (max 300)"} value={editing.description || ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            <textarea className={`${inputCls} md:col-span-2`} rows={2} maxLength={500} placeholder={isGerman ? "Umsetzungsvorschlag (max. 500)" : "Implementation suggestion (max 500)"} value={editing.implementationSuggestion || ""} onChange={(e) => setEditing({ ...editing, implementationSuggestion: e.target.value })} />
            <div className="md:col-span-2">
              <div className="mb-1 text-xs font-medium text-muted-foreground">{isGerman ? "Beteiligte Mitarbeiter" : "Involved employees"}</div>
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
                <div className="text-sm font-semibold text-foreground">{item.title}</div>
                <div className="text-[11px] text-muted-foreground">{categories.find((c) => c.id === item.categoryId)?.label || "–"} · {item.employeeIds.length} {isGerman ? "Mitarbeiter" : "employees"}</div>
              </div>
              <select className="rounded-md border border-border/40 bg-background/80 px-2 py-1 text-xs text-foreground" value={item.status}
                onChange={(e) => void adminUpdateIdea(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-rose-400">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {items.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Keine Ideen." : "No ideas."}</p>}
        </div>
      </EnterpriseCard>
    </div>
  );
}
