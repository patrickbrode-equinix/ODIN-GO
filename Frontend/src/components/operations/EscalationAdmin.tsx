import { useEffect, useState } from "react";
import { Plus, Loader2, AlertTriangle, Trash2 } from "lucide-react";
import { AlertTriangle as OpsEmptyIcon } from "lucide-react";
import { OPS_INPUT, OPS_SELECT, OPS_BTN_PRIMARY, OPS_BTN_SUCCESS, OPS_BTN_SECONDARY, OPS_BTN_ICON_DANGER, OPS_CARD, OpsEmptyState, FieldHelp } from "./OpsUi";
import { useLanguage } from "../../context/LanguageContext";
import { adminListEscalations, adminCreateEscalation, adminUpdateEscalation, adminListEscalationLevels, type Escalation, type EscalationLevel, adminDeleteEscalation } from "../../api/operations";

const STATUSES = ["open", "awaiting_support", "in_progress", "resolved", "closed"] as const;
const inputCls = OPS_INPUT;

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
        <button type="button" onClick={() => setEditing({ ...BLANK })} className={OPS_BTN_PRIMARY}>
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neue Eskalation" : "New escalation"}
        </button>
        <FieldHelp text={isGerman ? "Öffnet ein leeres Formular, um eine neue Eskalation anzulegen. Eine Eskalation meldet ein Problem, für das höhere Unterstützung nötig ist." : "Opens an empty form to create a new escalation. An escalation reports a problem that needs higher-level support."} />
      </div>
      {editing && (
        <div className={`${OPS_CARD} p-5`}>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
            <input className={inputCls} placeholder={isGerman ? "Titel (max. 160)" : "Title (max 160)"} maxLength={160} value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              <FieldHelp text={isGerman ? "Kurze Überschrift des Problems, maximal 160 Zeichen. Pflichtfeld." : "Short headline of the problem, max. 160 characters. Required."} />
            </div>
            <div className="space-y-1">
            <select className={inputCls} value={editing.levelId ?? ""} onChange={(e) => setEditing({ ...editing, levelId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">{isGerman ? "Level wählen" : "Select level"}</option>
              {levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
              <FieldHelp text={isGerman ? "Eskalationsstufe, also wer eingebunden werden muss. Ohne Auswahl bleibt die Stufe offen." : "Escalation level, i.e. who needs to be involved. Without a choice the level stays open."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <textarea className={`${inputCls} md:col-span-2`} rows={2} placeholder={isGerman ? "Problembeschreibung" : "Problem description"} value={editing.problemDescription || ""} onChange={(e) => setEditing({ ...editing, problemDescription: e.target.value })} />
              <FieldHelp text={isGerman ? "Beschreibe kurz, was passiert ist und welche Auswirkung es hat. Pflichtfeld." : "Briefly describe what happened and what impact it has. Required."} />
            </div>
            <div className="md:col-span-2 space-y-1">
            <input className={`${inputCls} md:col-span-2`} placeholder={isGerman ? "Benötigte Unterstützung" : "Support needed"} value={editing.supportNeeded || ""} onChange={(e) => setEditing({ ...editing, supportNeeded: e.target.value })} />
              <FieldHelp text={isGerman ? "Welche Hilfe oder Entscheidung wird gebraucht, z. B. ein Techniker oder eine Freigabe. Optional." : "What help or decision is needed, e.g. a technician or an approval. Optional."} />
            </div>
            <div className="space-y-1">
            <select className={inputCls} value={editing.priority || "normal"} onChange={(e) => setEditing({ ...editing, priority: e.target.value as any })}>
              <option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option>
            </select>
              <FieldHelp text={isGerman ? "Dringlichkeit: Normal, Hoch oder Kritisch. Kritische Eskalationen werden in der Liste hervorgehoben." : "Urgency: normal, high or critical. Critical escalations are highlighted in the list."} />
            </div>
            <div className="space-y-1">
            <input type="datetime-local" className={inputCls} value={editing.nextUpdateDue ? editing.nextUpdateDue.slice(0, 16) : ""} onChange={(e) => setEditing({ ...editing, nextUpdateDue: e.target.value })} />
              <FieldHelp text={isGerman ? "Bis wann das nächste Update fällig ist. Optional." : "Until when the next update is due. Optional."} />
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={Boolean(editing.visibilityTv)} onChange={(e) => setEditing({ ...editing, visibilityTv: e.target.checked })} />
              {isGerman ? "Auf TV anzeigen (sensible Details beachten)" : "Show on TV (mind confidential details)"} <FieldHelp text={isGerman ? "Wenn aktiviert, wird die Eskalation auf dem TV-Display gezeigt. Bei vertraulichen Details vorsichtig sein." : "If enabled, the escalation is shown on the TV display. Be careful with confidential details."} />
            </label>
          </div>
          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void save()} className={OPS_BTN_SUCCESS}>{isGerman ? "Speichern" : "Save"}</button><FieldHelp text={isGerman ? "Speichert die Eskalation. Titel und Problembeschreibung müssen ausgefüllt sein." : "Saves the escalation. Title and problem description must be filled in."} />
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
                  {item.priority === "critical" && <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300">Critical</span>}
                  {item.title}
                </div>
                <div className="text-[11px] text-muted-foreground">{levels.find((l) => l.id === item.levelId)?.label || "–"} · {item.supportNeeded}</div>
              </div>
              <select className={OPS_SELECT} value={item.status}
                onChange={(e) => void adminUpdateEscalation(item.id, { status: e.target.value as any }).then(reload)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <FieldHelp text={isGerman ? "Aktueller Status der Eskalation. Eine Änderung wird sofort gespeichert." : "Current status of the escalation. A change is saved immediately."} />
              <button type="button" onClick={() => void removeItem(item)} title={isGerman ? "Löschen" : "Delete"}
                className={OPS_BTN_ICON_DANGER}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <FieldHelp text={isGerman ? "Löscht diese Eskalation endgültig. Das kann nicht rückgängig gemacht werden." : "Permanently deletes this escalation. This cannot be undone."} />
            </div>
          ))}
          {items.length === 0 && <OpsEmptyState icon={OpsEmptyIcon} message={isGerman ? "Keine Eskalationen." : "No escalations."} />}
        </div>
      </div>
    </div>
  );
}
