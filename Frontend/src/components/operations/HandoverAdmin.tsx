import { useEffect, useState } from "react";
import { Plus, Loader2, Trash2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import { adminListHandovers, adminCreateHandover, adminUpdateHandover, type ShiftHandoverEntry, type HandoverCategory, adminDeleteHandover } from "../../api/operations";

const CATEGORIES: HandoverCategory[] = [
  "customer_operations", "cross_connects", "smart_hands", "trouble_tickets", "projects",
  "safety", "site_operations", "access", "deliveries", "general",
];
const STATUSES = ["open", "in_progress", "resolved", "archived"] as const;
const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground w-full";

const BLANK: Partial<ShiftHandoverEntry> = { title: "", description: "", nextAction: "", category: "general", priority: "normal", targetShift: "all", keepVisibleUntilResolved: false };

export default function HandoverAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [items, setItems] = useState<ShiftHandoverEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<ShiftHandoverEntry> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setLoading(true);
    setItems(await adminListHandovers());
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []);

  async function save() {
    if (!editing?.title || !editing?.description || !editing?.nextAction) {
      setError(isGerman ? "Titel, Beschreibung und nächste Aktion sind erforderlich" : "Title, description and next action are required");
      return;
    }
    setError(null);
    try {
      if (editing.id) await adminUpdateHandover(editing.id, editing);
      else await adminCreateHandover(editing);
      setEditing(null);
      await reload();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message);
    }
  }

  async function removeItem(item: ShiftHandoverEntry) {
    const label = `Übergabe „${item.title}“`;
    if (!window.confirm(isGerman
      ? `${label} endgültig löschen? Das kann nicht rückgängig gemacht werden.`
      : `Permanently delete ${label}? This cannot be undone.`)) return;
    try {
      await adminDeleteHandover(item.id);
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
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Übergabe" : "New handover"}
        </button>
      </div>
      {editing && (
        <EnterpriseCard>
          <div className="grid gap-3 md:grid-cols-2">
            <input className={inputCls} placeholder={isGerman ? "Titel (max. 80)" : "Title (max 80)"} maxLength={80} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
            <select className={inputCls} value={editing.category || "general"} onChange={(e) => setEditing({ ...editing, category: e.target.value as HandoverCategory })}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <textarea className={`${inputCls} md:col-span-2`} rows={2} maxLength={400} placeholder={isGerman ? "Beschreibung (max. 400)" : "Description (max 400)"} value={editing.description || ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            <input className={`${inputCls} md:col-span-2`} maxLength={200} placeholder={isGerman ? "Nächste Aktion (max. 200)" : "Next action (max 200)"} value={editing.nextAction || ""} onChange={(e) => setEditing({ ...editing, nextAction: e.target.value })} />
            <input className={inputCls} placeholder={isGerman ? "Quell-Schicht" : "Source shift"} value={editing.sourceShift || ""} onChange={(e) => setEditing({ ...editing, sourceShift: e.target.value })} />
            <input className={inputCls} placeholder={isGerman ? "Ziel-Schicht (oder 'all')" : "Target shift (or 'all')"} value={editing.targetShift || "all"} onChange={(e) => setEditing({ ...editing, targetShift: e.target.value })} />
            <select className={inputCls} value={editing.priority || "normal"} onChange={(e) => setEditing({ ...editing, priority: e.target.value as any })}>
              <option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option>
            </select>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={Boolean(editing.keepVisibleUntilResolved)} onChange={(e) => setEditing({ ...editing, keepVisibleUntilResolved: e.target.checked })} />
              {isGerman ? "Sichtbar bis gelöst" : "Keep visible until resolved"}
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
          {[...items].sort((a, b) => (a.priority === "critical" ? -1 : 0) - (b.priority === "critical" ? -1 : 0)).map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 p-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {item.priority === "critical" && <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300">Critical</span>}
                  {item.title}
                </div>
                <div className="text-[11px] text-muted-foreground">{item.category} · {item.nextAction}</div>
              </div>
              <select className="rounded-md border border-border/40 bg-background/80 px-2 py-1 text-xs text-foreground" value={item.status}
                onChange={(e) => void adminUpdateHandover(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-rose-400">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {items.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Keine Übergaben." : "No handovers."}</p>}
        </div>
      </EnterpriseCard>
    </div>
  );
}
