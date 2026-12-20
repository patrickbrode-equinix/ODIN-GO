import { useEffect, useState } from "react";
import { Plus, Loader2, Trash2 } from "lucide-react";
import { ArrowRightLeft as OpsEmptyIcon } from "lucide-react";
import { OPS_INPUT, OPS_SELECT, OPS_BTN_PRIMARY, OPS_BTN_SUCCESS, OPS_BTN_SECONDARY, OPS_BTN_ICON_DANGER, OPS_CARD, OpsEmptyState, FieldHelp } from "./OpsUi";
import { useLanguage } from "../../context/LanguageContext";
import { adminListHandovers, adminCreateHandover, adminUpdateHandover, type ShiftHandoverEntry, type HandoverCategory, adminDeleteHandover } from "../../api/operations";

const CATEGORIES: HandoverCategory[] = [
  "customer_operations", "cross_connects", "smart_hands", "trouble_tickets", "projects",
  "safety", "site_operations", "access", "deliveries", "general",
];
const STATUSES = ["open", "in_progress", "resolved", "archived"] as const;
const inputCls = OPS_INPUT;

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
        <button type="button" onClick={() => setEditing({ ...BLANK })} className={OPS_BTN_PRIMARY}>
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Übergabe" : "New handover"}
        </button>
        <FieldHelp text={isGerman ? "Öffnet ein leeres Formular, um eine neue Schichtübergabe anzulegen." : "Opens an empty form to create a new shift handover."} />
      </div>
      {editing && (
        <div className={`${OPS_CARD} p-5`}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
            <input className={inputCls} placeholder={isGerman ? "Titel (max. 80)" : "Title (max 80)"} maxLength={80} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              <FieldHelp text={isGerman ? "Kurzer Titel der Übergabe, maximal 80 Zeichen. Pflichtfeld." : "Short title of the handover, max. 80 characters. Required."} />
            </div>
            <div className="space-y-1">
            <select className={inputCls} value={editing.category || "general"} onChange={(e) => setEditing({ ...editing, category: e.target.value as HandoverCategory })}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
              <FieldHelp text={isGerman ? "Themenbereich der Übergabe, z. B. Cross Connects oder Smart Hands. Hilft, sie schnell einzuordnen." : "Topic area of the handover, e.g. cross connects or smart hands. Helps to classify it quickly."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <textarea className={`${inputCls} md:col-span-2`} rows={2} maxLength={400} placeholder={isGerman ? "Beschreibung (max. 400)" : "Description (max 400)"} value={editing.description || ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              <FieldHelp text={isGerman ? "Was ist passiert bzw. wie ist der aktuelle Stand? Pflichtfeld, maximal 400 Zeichen." : "What happened or what is the current status? Required, max. 400 characters."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <input className={`${inputCls} md:col-span-2`} maxLength={200} placeholder={isGerman ? "Nächste Aktion (max. 200)" : "Next action (max 200)"} value={editing.nextAction || ""} onChange={(e) => setEditing({ ...editing, nextAction: e.target.value })} />
              <FieldHelp text={isGerman ? "Was soll die nächste Schicht als Erstes tun? Pflichtfeld, maximal 200 Zeichen." : "What should the next shift do first? Required, max. 200 characters."} />
            </div>
            <div className="space-y-1">
            <input className={inputCls} placeholder={isGerman ? "Quell-Schicht" : "Source shift"} value={editing.sourceShift || ""} onChange={(e) => setEditing({ ...editing, sourceShift: e.target.value })} />
              <FieldHelp text={isGerman ? "Schicht, die die Übergabe abgibt, z. B. Früh oder Spät. Optional." : "Shift that hands the item over, e.g. early or late. Optional."} />
            </div>
            <div className="space-y-1">
            <input className={inputCls} placeholder={isGerman ? "Ziel-Schicht (oder 'all')" : "Target shift (or 'all')"} value={editing.targetShift || "all"} onChange={(e) => setEditing({ ...editing, targetShift: e.target.value })} />
              <FieldHelp text={isGerman ? "Schicht, für die die Übergabe bestimmt ist. 'all' bedeutet: alle Schichten sehen sie." : "Shift this handover is meant for. 'all' means every shift sees it."} />
            </div>
            <div className="space-y-1">
            <select className={inputCls} value={editing.priority || "normal"} onChange={(e) => setEditing({ ...editing, priority: e.target.value as any })}>
              <option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option>
            </select>
              <FieldHelp text={isGerman ? "Dringlichkeit: Normal, Hoch oder Kritisch. Kritische Übergaben werden in der Liste zuerst angezeigt." : "Urgency: normal, high or critical. Critical handovers are listed first."} />
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={Boolean(editing.keepVisibleUntilResolved)} onChange={(e) => setEditing({ ...editing, keepVisibleUntilResolved: e.target.checked })} />
              {isGerman ? "Sichtbar bis gelöst" : "Keep visible until resolved"} <FieldHelp text={isGerman ? "Wenn aktiviert, bleibt die Übergabe sichtbar, bis sie als gelöst markiert wird." : "If enabled, the handover stays visible until it is marked as resolved."} />
            </label>
          </div>
          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void save()} className={OPS_BTN_SUCCESS}>{isGerman ? "Speichern" : "Save"}</button><FieldHelp text={isGerman ? "Speichert die Übergabe. Titel, Beschreibung und nächste Aktion müssen ausgefüllt sein." : "Saves the handover. Title, description and next action must be filled in."} />
            <button type="button" onClick={() => setEditing(null)} className={OPS_BTN_SECONDARY}>{isGerman ? "Abbrechen" : "Cancel"}</button><FieldHelp text={isGerman ? "Verwirft die Eingaben und schließt das Formular, ohne zu speichern." : "Discards the input and closes the form without saving."} />
          </div>
        </div>
      )}
      <div className={OPS_CARD}>
        <div className="divide-y divide-white/[0.06]">
          {[...items].sort((a, b) => (a.priority === "critical" ? -1 : 0) - (b.priority === "critical" ? -1 : 0)).map((item) => (
            <div key={item.id} className="group flex items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-white/[0.035]">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {item.priority === "critical" && <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300">Critical</span>}
                  {item.title}
                </div>
                <div className="text-[11px] text-muted-foreground">{item.category} · {item.nextAction}</div>
              </div>
              <select className={OPS_SELECT} value={item.status}
                onChange={(e) => void adminUpdateHandover(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <FieldHelp text={isGerman ? "Aktueller Status der Übergabe. Eine Änderung wird sofort gespeichert." : "Current status of the handover. A change is saved immediately."} />
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className={OPS_BTN_ICON_DANGER}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <FieldHelp text={isGerman ? "Löscht diese Übergabe endgültig. Das kann nicht rückgängig gemacht werden." : "Permanently deletes this handover. This cannot be undone."} />
            </div>
          ))}
          {items.length === 0 && <OpsEmptyState icon={OpsEmptyIcon} message={isGerman ? "Keine Übergaben." : "No handovers."} />}
        </div>
      </div>
    </div>
  );
}
