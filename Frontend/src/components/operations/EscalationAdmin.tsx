import { useEffect, useState } from "react";
import { Plus, Loader2, AlertTriangle, Trash2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import { adminListEscalations, adminCreateEscalation, adminUpdateEscalation, adminListEscalationLevels, type Escalation, type EscalationLevel, adminDeleteEscalation } from "../../api/operations";

const STATUSES = ["open", "awaiting_support", "in_progress", "resolved", "closed"] as const;
const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground w-full";

const BLANK: Partial<Escalation> = { title: "", problemDescription: "", supportNeeded: "", priority: "normal", visibilityTv: false };

export default function EscalationAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [items, setItems] = useState<Escalation[]>([]);
  const [levels, setLevels] = useState<EscalationLevel[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Escalation> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setLoading(true);
    const [esc, lvl] = await Promise.all([adminListEscalations(), adminListEscalationLevels()]);
    setItems(esc);
    setLevels(lvl);
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []);

  async function save() {
    if (!editing?.title || !editing?.problemDescription) {
      setError(isGerman ? "Titel und Problembeschreibung sind erforderlich" : "Title and problem description are required");
      return;
    }
    setError(null);
    try {
      if (editing.id) await adminUpdateEscalation(editing.id, editing);
      else await adminCreateEscalation(editing);
      setEditing(null);
      await reload();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message);
    }
  }

  async function removeItem(item: Escalation) {
    const label = `Eskalation „${item.title}“`;
    if (!window.confirm(isGerman
      ? `${label} endgültig löschen? Das kann nicht rückgängig gemacht werden.`
      : `Permanently delete ${label}? This cannot be undone.`)) return;
    try {
      await adminDeleteEscalation(item.id);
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
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Eskalation" : "New escalation"}
        </button>
      </div>
      {editing && (
        <EnterpriseCard>
          <div className="grid gap-3 md:grid-cols-2">
            <input className={inputCls} placeholder={isGerman ? "Titel (max. 160)" : "Title (max 160)"} maxLength={160} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <select className={inputCls} value={editing.levelId ?? ""} onChange={(e) => setEditing({ ...editing, levelId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">{isGerman ? "Level wählen" : "Select level"}</option>
              {levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
            <textarea className={`${inputCls} md:col-span-2`} rows={2} placeholder={isGerman ? "Problembeschreibung" : "Problem description"} value={editing.problemDescription || ""} onChange={(e) => setEditing({ ...editing, problemDescription: e.target.value })} />
            <input className={`${inputCls} md:col-span-2`} placeholder={isGerman ? "Benötigte Unterstützung" : "Support needed"} value={editing.supportNeeded || ""} onChange={(e) => setEditing({ ...editing, supportNeeded: e.target.value })} />
            <select className={inputCls} value={editing.priority || "normal"} onChange={(e) => setEditing({ ...editing, priority: e.target.value as any })}>
              <option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option>
            </select>
            <input type="datetime-local" className={inputCls} value={editing.nextUpdateDue ? editing.nextUpdateDue.slice(0, 16) : ""} onChange={(e) => setEditing({ ...editing, nextUpdateDue: e.target.value })} />
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={Boolean(editing.visibilityTv)} onChange={(e) => setEditing({ ...editing, visibilityTv: e.target.checked })} />
              {isGerman ? "Auf TV anzeigen (sensible Details beachten)" : "Show on TV (mind confidential details)"}
            </label>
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
                  {item.priority === "critical" && <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300">Critical</span>}
                  {item.title}
                </div>
                <div className="text-[11px] text-muted-foreground">{levels.find((l) => l.id === item.levelId)?.label || "–"} · {item.supportNeeded}</div>
              </div>
              <select className="rounded-md border border-border/40 bg-background/80 px-2 py-1 text-xs text-foreground" value={item.status}
                onChange={(e) => void adminUpdateEscalation(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-rose-400">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {items.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Keine Eskalationen." : "No escalations."}</p>}
        </div>
      </EnterpriseCard>
    </div>
  );
}
