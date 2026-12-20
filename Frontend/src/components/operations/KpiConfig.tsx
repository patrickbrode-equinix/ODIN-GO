import { useEffect, useState, type ReactNode } from "react";
import { Plus, Archive, ChevronDown, ChevronUp, Loader2, Trash2 } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import {
  adminListKpiDefinitions, adminCreateKpiDefinition, adminUpdateKpiDefinition, adminArchiveKpiDefinition,
  adminGetKpiHistory, adminDeleteKpiValue, type KpiDefinition, type KpiValue,
} from "../../api/operations";

const UNITS = ["percent", "minutes", "seconds", "hours", "count", "per_hour", "custom"] as const;
const DIRECTIONS = ["higher_better", "lower_better", "target_range", "exact_target", "none"] as const;
const INTERVALS = ["daily", "weekly", "monthly", "quarterly", "custom"] as const;
const inputCls = "rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground disabled:opacity-50";

const BLANK: Partial<KpiDefinition> = {
  key: "", name: "", shortLabel: "", description: "", category: "operational", unit: "percent", dataType: "decimal",
  decimals: 1, step: 1, evaluationDirection: "none", reportingInterval: "monthly", dataSource: "manual",
  visibilityExtension: true, visibilityWeb: true, visibilityTv: true, active: true,
};

function describeDirection(kpi: KpiDefinition, de: boolean): string {
  const labels: Record<string, [string, string]> = {
    higher_better: ["Höher ist besser", "Higher is better"],
    lower_better: ["Niedriger ist besser", "Lower is better"],
    target_range: ["Zielbereich", "Target range"],
    exact_target: ["Zielwert", "Exact target"],
    none: ["Ohne Bewertung", "Not evaluated"],
  };
  const pair = labels[kpi.evaluationDirection] ?? labels.none;
  return de ? pair[0] : pair[1];
}

export default function KpiConfig() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [definitions, setDefinitions] = useState<KpiDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<KpiDefinition> | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function reload() {
    setLoading(true);
    setDefinitions(await adminListKpiDefinitions());
    setLoading(false);
  }

  useEffect(() => { void reload(); }, []);

  async function save() {
    if (!editing?.key || !editing?.name) {
      setSaveError(isGerman ? "Key und Name sind erforderlich" : "Key and name are required");
      return;
    }
    setSaveError(null);
    try {
      if (editing.id) await adminUpdateKpiDefinition(editing.id, editing);
      else await adminCreateKpiDefinition(editing);
      setEditing(null);
      await reload();
    } catch (error: any) {
      setSaveError(error?.response?.data?.error || error?.message || "Fehler");
    }
  }

  async function archive(kpi: KpiDefinition) {
    const question = isGerman
      ? `KPI „${kpi.name}“ archivieren? Es wird nicht mehr in Übersicht und TV angezeigt. Bereits erfasste Werte bleiben erhalten.`
      : `Archive KPI "${kpi.name}"? It will no longer appear in overview and TV. Recorded values are kept.`;
    if (!window.confirm(question)) return;
    await adminArchiveKpiDefinition(kpi.id);
    await reload();
  }

  if (loading) return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => setEditing({ ...BLANK })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
          <Plus className="h-3.5 w-3.5" /> {isGerman ? "Neues KPI" : "New KPI"}
        </button>
      </div>

      {editing && (
        <EnterpriseCard>
          <KpiForm value={editing} onChange={setEditing} isGerman={isGerman} />
          {saveError && <p className="mt-2 text-xs text-rose-400">{saveError}</p>}
          <div className="mt-4 flex gap-2 border-t border-border/30 pt-3">
            <button type="button" onClick={() => void save()} className="rounded-lg border border-emerald-500/40 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
              {isGerman ? "Speichern" : "Save"}
            </button>
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
              {isGerman ? "Abbrechen" : "Cancel"}
            </button>
          </div>
        </EnterpriseCard>
      )}

      <EnterpriseCard noPadding>
        <div className="divide-y divide-border/30">
          {definitions.map((kpi) => (
            <div key={kpi.id}>
              <div className="flex items-center justify-between gap-3 p-3">
                <button type="button" className="flex flex-1 items-center gap-2 text-left" onClick={() => setExpandedId(expandedId === kpi.id ? null : kpi.id)}>
                  {expandedId === kpi.id ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                  <div>
                    <div className="text-sm font-semibold text-foreground">{kpi.name}</div>
                    <div className="text-[11px] text-muted-foreground">{kpi.category === "operational" ? (isGerman ? "Operativ" : "Operational") : "Workforce"} · {describeDirection(kpi, isGerman)}</div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setEditing(kpi)} className="rounded-md border border-border/40 bg-background/80 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground">
                    {isGerman ? "Bearbeiten" : "Edit"}
                  </button>
                  <button type="button" onClick={() => void archive(kpi)} title={isGerman ? "Archivieren" : "Archive"}
                    className="rounded-md border border-border/40 bg-background/80 p-1.5 text-muted-foreground hover:text-rose-400">
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {expandedId === kpi.id && <KpiHistory kpi={kpi} />}
            </div>
          ))}
          {definitions.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Noch keine KPIs angelegt." : "No KPIs defined yet."}</p>}
        </div>
      </EnterpriseCard>
    </div>
  );

}

/* Verlauf + Löschen veröffentlichter Werte. Aktuelle Werte können gelöscht werden,
   ältere (ersetzte) Werte bleiben als Historie sichtbar und sind nicht löschbar. */
function KpiHistory({ kpi }: { kpi: KpiDefinition }) {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [history, setHistory] = useState<KpiValue[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    adminGetKpiHistory(kpi.id, "month", start, end).then(setHistory);
  }, [kpi.id, reloadKey]);

  async function removeValue(entry: KpiValue) {
    const period = entry.periodStart.slice(0, 7);
    const question = isGerman
      ? `Veröffentlichten Wert für „${kpi.name}“ (${period}) löschen? Er verschwindet aus Übersicht, TV und Verlauf. Die Löschung wird im Audit-Log festgehalten.`
      : `Delete the published value for "${kpi.name}" (${period})? It disappears from overview, TV and history. The deletion is recorded in the audit log.`;
    if (!window.confirm(question)) return;
    try {
      await adminDeleteKpiValue(entry.id);
      setReloadKey((k) => k + 1);
    } catch (error: any) {
      window.alert(error?.response?.data?.error || error?.message || (isGerman ? "Löschen fehlgeschlagen" : "Delete failed"));
    }
  }

  if (!history) return <div className="px-4 pb-3 text-xs text-muted-foreground">{isGerman ? "Lade Historie…" : "Loading history…"}</div>;
  if (history.length === 0) return <div className="px-4 pb-3 text-xs text-muted-foreground">{isGerman ? "Keine veröffentlichte Historie." : "No published history."}</div>;

  const points = history.map((h) => ({ period: h.periodStart.slice(0, 7), value: h.value }));

  return (
    <div className="space-y-3 pb-3">
      <div className="h-40 px-4">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points}>
            <XAxis dataKey="period" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
            <YAxis tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" domain={["auto", "auto"]} />
            <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--surface-border)", fontSize: 12 }} />
            {kpi.targetValue != null && <Line type="monotone" dataKey={() => kpi.targetValue} stroke="var(--muted-foreground)" strokeDasharray="4 4" dot={false} isAnimationActive={false} />}
            <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="px-4">
        <div className="divide-y divide-border/30 rounded-md border border-border/40">
          {history.slice().reverse().map((entry) => {
            const superseded = entry.supersededAt != null;
            return (
              <div key={entry.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-xs">
                <div className={superseded ? "text-muted-foreground line-through" : "text-foreground"}>
                  <span className="font-semibold">{entry.periodStart.slice(0, 7)}</span>
                  <span className="ml-3">{entry.value ?? "–"}</span>
                  {superseded && <span className="ml-3 text-[10px] no-underline">{isGerman ? "ersetzt" : "superseded"}</span>}
                </div>
                {!superseded && (
                  <button type="button" onClick={() => void removeValue(entry)} title={isGerman ? "Wert löschen" : "Delete value"}
                    className="rounded-md p-1 text-muted-foreground hover:text-rose-400">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function KpiForm({ value, onChange, isGerman }: { value: Partial<KpiDefinition>; onChange: (v: Partial<KpiDefinition>) => void; isGerman: boolean }) {
  const set = (patch: Partial<KpiDefinition>) => onChange({ ...value, ...patch });
  const isNew = !value.id;
  return (
    <div className="space-y-5">
      <FormSection title={isGerman ? "1. Grundlagen" : "1. Basics"}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Name *">
            <input value={value.name || ""} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
          </Field>
          <Field label={isNew ? (isGerman ? "Key * (eindeutig, nicht änderbar)" : "Key * (unique, fixed later)") : "Key"}>
            <input value={value.key || ""} onChange={(e) => set({ key: e.target.value })} disabled={!isNew} className={inputCls} />
          </Field>
          <Field label={isGerman ? "Kategorie" : "Category"}>
            <select value={value.category || "operational"} onChange={(e) => set({ category: e.target.value as any })} className={inputCls}>
              <option value="operational">{isGerman ? "Operativ" : "Operational"}</option>
              <option value="workforce">Workforce</option>
            </select>
          </Field>
          <Field label={isGerman ? "Beschreibung (optional)" : "Description (optional)"}>
            <textarea value={value.description || ""} onChange={(e) => set({ description: e.target.value })} className={inputCls} rows={2} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={isGerman ? "2. Ziel und Bewertung" : "2. Target and evaluation"}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label={isGerman ? "Einheit" : "Unit"}>
            <select value={value.unit || "percent"} onChange={(e) => set({ unit: e.target.value as any })} className={inputCls}>
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          {value.unit === "custom" && (
            <Field label={isGerman ? "Einheit-Bezeichnung" : "Unit label"}>
              <input value={value.unitLabel || ""} onChange={(e) => set({ unitLabel: e.target.value })} className={inputCls} />
            </Field>
          )}
          <Field label={isGerman ? "Bewertungsrichtung" : "Evaluation direction"}>
            <select value={value.evaluationDirection || "none"} onChange={(e) => set({ evaluationDirection: e.target.value as any })} className={inputCls}>
              {DIRECTIONS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
          {value.evaluationDirection === "target_range" ? (
            <>
              <Field label={isGerman ? "Zielbereich min" : "Target range min"}>
                <input type="number" value={value.targetRangeMin ?? ""} onChange={(e) => set({ targetRangeMin: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
              </Field>
              <Field label={isGerman ? "Zielbereich max" : "Target range max"}>
                <input type="number" value={value.targetRangeMax ?? ""} onChange={(e) => set({ targetRangeMax: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
              </Field>
            </>
          ) : (
            <Field label={isGerman ? "Zielwert" : "Target value"}>
              <input type="number" value={value.targetValue ?? ""} onChange={(e) => set({ targetValue: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
            </Field>
          )}
          <Field label={isGerman ? "Warnschwelle" : "Warning threshold"}>
            <input type="number" value={value.warningThreshold ?? ""} onChange={(e) => set({ warningThreshold: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
          </Field>
          <Field label={isGerman ? "Kritische Schwelle" : "Critical threshold"}>
            <input type="number" value={value.criticalThreshold ?? ""} onChange={(e) => set({ criticalThreshold: e.target.value === "" ? null : Number(e.target.value) })} className={inputCls} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={isGerman ? "3. Anzeige und Rhythmus" : "3. Display and cadence"}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label={isGerman ? "Berichtsintervall" : "Reporting interval"}>
            <select value={value.reportingInterval || "monthly"} onChange={(e) => set({ reportingInterval: e.target.value as any })} className={inputCls}>
              {INTERVALS.map((i) => <option key={i} value={i}>{i}</option>)}
            </select>
          </Field>
          <div className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            {isGerman ? "Sichtbar in" : "Visible in"}
            <div className="flex flex-wrap gap-4 pt-1.5">
              {(["visibilityExtension", "visibilityWeb", "visibilityTv"] as const).map((key) => (
                <label key={key} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={Boolean((value as any)[key])} onChange={(e) => set({ [key]: e.target.checked } as any)} />
                  {key === "visibilityExtension" ? "Extension" : key === "visibilityWeb" ? "Web" : "TV"}
                </label>
              ))}
            </div>
          </div>
        </div>
      </FormSection>

      <details className="rounded-lg border border-border/40 bg-background/40 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground">
          {isGerman ? "Erweiterte Einstellungen" : "Advanced settings"}
        </summary>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Field label={isGerman ? "Kurzlabel" : "Short label"}>
            <input value={value.shortLabel || ""} onChange={(e) => set({ shortLabel: e.target.value })} className={inputCls} />
          </Field>
          <Field label={isGerman ? "Standort / Org-Einheit" : "Location / org unit"}>
            <input value={value.location || ""} onChange={(e) => set({ location: e.target.value })} className={inputCls} placeholder={isGerman ? "Freitext" : "Free text"} />
          </Field>
          <Field label={isGerman ? "Dezimalstellen" : "Decimals"}>
            <input type="number" min={0} max={4} value={value.decimals ?? 1} onChange={(e) => set({ decimals: Number(e.target.value) })} className={inputCls} />
          </Field>
        </div>
      </details>
    </div>
  );
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-indigo-300">{title}</h4>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}
