/* ================================================ */
/* Admin settings: optimisation, weekends, wishes    */
/* GET/PUT /shift-config/optimization-settings       */
/* ================================================ */

import { useCallback, useEffect, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { api } from "../../api/api";
import { Button } from "../ui/button";
import { GeneratorSettings } from "./GeneratorSettings";
import { LimitGrid } from "./LimitGrid";
import type { LimitMeta, Limits } from "./limits";
import { BindingSelect, errorText, FIELD, NumberField, Panel, SettingRow, StatusLine, Switch, type StatusMessage } from "./SettingControls";

interface Settings {
  enabled: boolean;
  holidays: Record<string, any>;
  generator: Record<string, any>;
  hints: Record<string, any>;
  weekend: Record<string, any>;
  wishes: Record<string, boolean>;
  blocks: Record<string, any>;
  limits: Limits;
  weights: Record<string, number>;
}

const WEIGHTS: Record<string, [string, string, string, string]> = {
  week_exceptions: ["Wochenausnahmen", "Wünsche für einzelne Kalenderwochen.", "Week exceptions", "Wishes for single calendar weeks."],
  weekend_fairness: ["Gerechte Wochenenden", "Gleichmäßige Verteilung der Wochenenddienste unter vergleichbaren Personen.", "Fair weekends", "Even distribution of weekend duties between comparable people."],
  consecutive_weekends: ["Keine Wochenenden in Folge", "Vermeidet Wochenenddienste, die direkt aufeinander folgen oder zu dicht liegen.", "No weekends in a row", "Avoids weekend duties that follow each other or are too close."],
  history: ["Bisherige Belastung", "Wie stark Dienste aus früheren Monaten zählen.", "Past load", "How much duties of earlier months count."],
  general_wishes: ["Allgemeine Wünsche", "Bevorzugte Schichten sowie Monats- und Quartalswünsche.", "General wishes", "Preferred shifts and monthly or quarterly wishes."],
  night_fairness: ["Gerechte Nachtdienste", "Gleichmäßige Verteilung der Nächte.", "Fair nights", "Even distribution of nights."],
  late_fairness: ["Gerechte Spätdienste", "Gleichmäßige Verteilung der Spätschichten.", "Fair late shifts", "Even distribution of late shifts."],
  holiday_fairness: ["Gerechte Feiertage", "Gleichmäßige Verteilung der Feiertagsdienste.", "Fair holidays", "Even distribution of holiday duties."],
  workload: ["Gleichmäßige Auslastung", "Ähnlich viele Diensttage im Verhältnis zum Soll.", "Even workload", "Similar number of duty days in relation to the target."],
  bad_changes: ["Ungünstige Schichtwechsel", "Vermeidet Wechsel wie Spät auf Früh über das Wochenende.", "Bad shift changes", "Avoids changes such as late to early across a weekend."],
  blocks: ["Gewünschte Blöcke", "Zusammenhängende Blöcke und Abstände zwischen Nachtblöcken.", "Wanted blocks", "Contiguous blocks and gaps between night blocks."],
  plan_stability: ["Wenig Änderungen am bestehenden Plan", "Hält Abweichungen zum letzten Stand gering. 0 bedeutet: frei optimieren.", "Few changes to the existing plan", "Keeps differences to the last state low. 0 means: optimise freely."],
};
const WINDOWS: Record<string, [string, string]> = {
  current_month: ["Aktueller Monat", "Current month"], current_quarter: ["Aktuelles Quartal", "Current quarter"], rolling_3: ["Rollierend 3 Monate", "Rolling 3 months"],
  rolling_6: ["Rollierend 6 Monate", "Rolling 6 months"], rolling_12: ["Rollierend 12 Monate", "Rolling 12 months"], calendar_year: ["Kalenderjahr", "Calendar year"],
};

export function OptimizationSettings({ isGerman, writable }: { isGerman: boolean; writable: boolean }) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saved, setSaved] = useState<Settings | null>(null);
  const [defaults, setDefaults] = useState<Settings | null>(null);
  const [meta, setMeta] = useState<(LimitMeta & { historyWindows: string[]; weightKeys: string[] }) | null>(null);
  // Combinations in which one setting makes another one ineffective, checked by the server for the saved values.
  const [notes, setNotes] = useState<Array<{ de: string; en: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<StatusMessage | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/shift-config/optimization-settings");
      setSettings(data.settings); setSaved(data.settings); setDefaults(data.defaults); setMeta(data.meta); setNotes(data.notes || []);
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, isGerman ? "Einstellungen konnten nicht geladen werden." : "Settings could not be loaded.") });
    }
  }, [isGerman]);
  useEffect(() => { void load(); }, [load]);

  if (!settings || !meta || !defaults) return <Panel title={t("Optimierung", "Optimisation")}><StatusLine message={message} fallback={t("Einstellungen werden geladen…", "Loading settings…")} /></Panel>;

  const dirty = settings !== saved;
  const set = (section: "weekend" | "wishes" | "blocks" | "weights" | "holidays" | "generator" | "hints", key: string, value: unknown) => {
    setSettings({ ...settings, [section]: { ...settings[section], [key]: value } });
    setMessage(null);
  };
  const { weekend, wishes, blocks, weights } = settings;
  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.put("/shift-config/optimization-settings", { settings });
      setSettings(data.settings); setSaved(data.settings); setNotes(data.notes || []);
      setMessage({ ok: true, text: t("Gespeichert. Gilt ab der nächsten Planerstellung.", "Saved. Applies from the next plan generation.") });
    } catch (error) {
      setMessage({ ok: false, text: errorText(error, t("Speichern fehlgeschlagen.", "Saving failed.")) });
    } finally {
      setSaving(false);
    }
  };
  const binding = (section: "weekend" | "blocks", key: string, label: string) => <BindingSelect label={label} isGerman={isGerman} disabled={!writable} value={settings[section][key] === true} onChange={(value) => set(section, key, value)} />;
  const number = (section: "weekend" | "blocks", key: string, label: string, options: { min?: number; max: number; step?: number; empty?: boolean }) => (
    <NumberField label={label} min={options.min ?? 0} max={options.max} step={options.step} placeholder={options.empty ? t("ohne", "none") : undefined} value={settings[section][key]} disabled={!writable} onChange={(value) => set(section, key, value)} />
  );

  return (
    <div className="min-w-0 space-y-4">
      {notes.length > 0 ? (
        <Panel title={t("Diese Einstellungen beeinflussen sich", "These settings affect each other")} description={t("Nichts davon ist ein Fehler. Es zeigt, welche Einstellung gerade Vorrang hat.", "None of this is a mistake. It shows which setting currently comes first.")}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-foreground">{notes.map((note) => <li key={note.de}>{isGerman ? note.de : note.en}</li>)}</ul>
        </Panel>
      ) : null}

      <GeneratorSettings settings={settings} set={set} isGerman={isGerman} disabled={!writable} />

      <Panel title={t("Gesamtoptimierung", "Overall optimisation")} description={t("Nach der Erstellung verbessert ODIN den ganzen Zeitraum gemeinsam. Gesetzliche Regeln, Ruhezeiten, Abwesenheiten und höchstens zwei Nachtschichtwochen pro Monat gelten immer und sind hier nicht abschaltbar.", "After creating the plan ODIN improves the whole period together. Legal rules, rest times, absences and at most two night weeks per month always apply and cannot be switched off here.")}>
        <Switch checked={settings.enabled} disabled={!writable} onChange={(enabled) => { setSettings({ ...settings, enabled }); setMessage(null); }} label={t("Optimierung verwenden", "Use the optimisation")} hint={t("Ausgeschaltet bleibt der Plan so, wie ihn der Generator Tag für Tag erstellt.", "When switched off the plan stays as the generator creates it day by day.")} />
      </Panel>

      <Panel title={t("Gewichtungen (0 bis 100)", "Weights (0 to 100)")} description={t("Legen fest, welches Ziel bei Zielkonflikten vorgeht. Sie ordnen nur, was nach den verbindlichen Regeln erlaubt ist. 0 schaltet das Ziel aus.", "Decide which goal comes first when goals compete. They only order what the binding rules allow. 0 switches the goal off.")}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-3">
          {Object.keys(WEIGHTS).filter((key) => meta.weightKeys.includes(key)).map((key) => {
            const [de, deHint, en, enHint] = WEIGHTS[key];
            return (
              <label key={key} className="block min-w-0 rounded-lg border border-border bg-background/60 p-3">
                <span className="flex items-baseline justify-between gap-3"><span className="text-sm font-medium text-foreground">{t(de, en)}</span><span className="text-sm font-semibold tabular-nums text-foreground">{weights[key]}</span></span>
                <span className="block text-[13px] leading-5 text-muted-foreground">{t(deHint, enHint)}</span>
                <input type="range" min={0} max={100} step={5} value={weights[key]} disabled={!writable} onChange={(event) => set("weights", key, Number(event.target.value))} className="mt-2 w-full accent-[var(--primary)]" />
              </label>
            );
          })}
        </div>
      </Panel>

      <Panel title={t("Wochenendverteilung", "Weekend distribution")} description={t("Höchstzahl pro Monat, freie Wochenenden pro Monat und Mindestabstand stehen unter „Regeln & Erholung“ und gelten hier mit.", "The monthly maximum, free weekends per month and the minimum gap are set under “Rules & recovery” and apply here too.")}>
        <div className="grid gap-3 xl:grid-cols-2">
          <SettingRow label={t("Betrachteter Zeitraum", "Period considered")} hint={t("Dienste aus diesem Zeitraum zählen beim Ausgleich mit.", "Duties of this period count for the balance.")}>
            <select aria-label={t("Betrachteter Zeitraum", "Period considered")} value={weekend.history_window} disabled={!writable} onChange={(event) => set("weekend", "history_window", event.target.value)} className={FIELD}>
              {meta.historyWindows.map((entry) => <option key={entry} value={entry}>{WINDOWS[entry]?.[isGerman ? 0 : 1] || entry}</option>)}
            </select>
          </SettingRow>
          <SettingRow label={t("Zählweise", "Counting")} hint={t("Ein Wochenende einmal zählen oder jeden Tag einzeln.", "Count a weekend once or every day on its own.")}>
            <select aria-label={t("Zählweise", "Counting")} value={weekend.count_mode} disabled={!writable} onChange={(event) => set("weekend", "count_mode", event.target.value)} className={FIELD}>
              <option value="weekend">{t("Ganzes Wochenende einmal", "Whole weekend once")}</option><option value="days">{t("Jeder Tag einzeln", "Each day separately")}</option>
            </select>
          </SettingRow>
          <SettingRow label={t("Wochenende über Monats- oder Quartalsgrenze", "Weekend across a month or quarter end")} hint={t("Zuordnung, wenn Samstag und Sonntag in verschiedenen Monaten liegen.", "Assignment when Saturday and Sunday are in different months.")}>
            <select aria-label={t("Wochenende über Monatsgrenze", "Weekend across a month end")} value={weekend.boundary_mode} disabled={!writable} onChange={(event) => set("weekend", "boundary_mode", event.target.value)} className={FIELD}>
              <option value="saturday">{t("Zum Monat des Samstags", "To the month of the Saturday")}</option><option value="days">{t("Jeder Tag zu seinem Monat", "Each day to its month")}</option>
            </select>
          </SettingRow>
          <SettingRow label={t("Gewicht Samstag / Sonntag", "Weight Saturday / Sunday")} hint={t("Zum Beispiel 1 und 1,5, wenn der Sonntag stärker zählen soll.", "For example 1 and 1.5 if Sunday should count more.")}>
            {number("weekend", "saturday_weight", t("Gewicht Samstag", "Weight Saturday"), { max: 5, step: 0.1 })}
            {number("weekend", "sunday_weight", t("Gewicht Sonntag", "Weight Sunday"), { max: 5, step: 0.1 })}
          </SettingRow>
          <SettingRow label={t("Höchstzahl pro Quartal", "Maximum per quarter")} hint={t("Leer: keine Grenze.", "Empty: no limit.")}>
            {number("weekend", "max_per_quarter", t("Höchstzahl pro Quartal", "Maximum per quarter"), { max: 14, empty: true })}
            {binding("weekend", "max_per_quarter_binding", t("Höchstzahl pro Quartal", "Maximum per quarter"))}
          </SettingRow>
          <SettingRow label={t("Höchstens in Folge", "At most in a row")} hint={t("Arbeitswochenenden direkt hintereinander. 1 bedeutet: nie zwei in Folge.", "Working weekends directly after each other. 1 means: never two in a row.")}>
            {number("weekend", "max_consecutive", t("Höchstens in Folge", "At most in a row"), { min: 1, max: 6 })}
            {binding("weekend", "max_consecutive_binding", t("Höchstens in Folge", "At most in a row"))}
          </SettingRow>
          <SettingRow label={t("Zulässige Abweichung", "Allowed deviation")} hint={t("Ab dieser Abweichung vom gerechten Anteil wird eine Person in der Auswertung markiert.", "From this deviation from the fair share a person is marked in the evaluation.")}>
            {number("weekend", "max_deviation", t("Zulässige Abweichung", "Allowed deviation"), { max: 10, step: 0.5 })}
          </SettingRow>
          <label className="block rounded-lg border border-border bg-background/60 p-3">
            <span className="flex items-baseline justify-between gap-3"><span className="text-sm font-medium text-foreground">{t("Wünsche oder gerechte Wochenenden", "Wishes or fair weekends")}</span><span className="text-sm font-semibold tabular-nums text-foreground">{weekend.fairness_vs_wishes}</span></span>
            <input type="range" min={0} max={100} step={5} value={weekend.fairness_vs_wishes} disabled={!writable} onChange={(event) => set("weekend", "fairness_vs_wishes", Number(event.target.value))} className="mt-2 w-full accent-[var(--primary)]" />
            <span className="flex justify-between text-xs text-muted-foreground"><span>{t("Wünsche zuerst", "Wishes first")}</span><span>{t("Gerechtigkeit zuerst", "Fairness first")}</span></span>
          </label>
          <Switch checked={weekend.prefer_full_blocks} disabled={!writable} onChange={(value) => set("weekend", "prefer_full_blocks", value)} label={t("Ganze Wochenendblöcke bevorzugen", "Prefer full weekend blocks")} hint={t("Samstag und Sonntag gemeinsam statt einzelner Tage.", "Saturday and Sunday together instead of single days.")} />
          <Switch checked={weekend.prefer_free_weekends} disabled={!writable} onChange={(value) => set("weekend", "prefer_free_weekends", value)} label={t("Vollständig freie Wochenenden bevorzugen", "Prefer completely free weekends")} />
        </div>
      </Panel>

      <Panel title={t("Umgang mit Wünschen", "Handling of wishes")} description={t("Verbindlich heißt: soweit gesetzliche und betriebliche Regeln es zulassen. Bevorzugt heißt: Zielwert.", "Binding means: as far as legal and operational rules allow. Preferred means: target.")}>
        <div className="grid gap-3 xl:grid-cols-2">
          <SettingRow label={t("Menge an Nachtschichtwochen", "Number of night weeks")}><BindingSelect label={t("Nachtschichtwochen", "Night weeks")} isGerman={isGerman} disabled={!writable} value={wishes.night_quota_binding} onChange={(value) => set("wishes", "night_quota_binding", value)} /></SettingRow>
          <SettingRow label={t("Menge an Spätschichtwochen", "Number of late weeks")}><BindingSelect label={t("Spätschichtwochen", "Late weeks")} isGerman={isGerman} disabled={!writable} value={wishes.late_quota_binding} onChange={(value) => set("wishes", "late_quota_binding", value)} /></SettingRow>
          <SettingRow label={t("Wochenausnahmen", "Week exceptions")}><BindingSelect label={t("Wochenausnahmen", "Week exceptions")} isGerman={isGerman} disabled={!writable} value={wishes.week_exception_binding} onChange={(value) => set("wishes", "week_exception_binding", value)} /></SettingRow>
          <Switch checked={wishes.weekend_late_counts_to_quota} disabled={!writable} onChange={(value) => set("wishes", "weekend_late_counts_to_quota", value)} label={t("Wochenend-Spätschichten zählen zum Spätschichtwunsch", "Weekend late shifts count towards the late-shift wish")} />
          <Switch checked={wishes.night_quota_may_exceed_limit} disabled={!writable} onChange={(value) => set("wishes", "night_quota_may_exceed_limit", value)} label={t("Nachtwunsch darf das allgemeine Nachtlimit überschreiten", "Night wish may exceed the general night limit")} hint={t("Nur bis zur festen Obergrenze von zwei Nachtschichtwochen pro Monat.", "Only up to the fixed limit of two night weeks per month.")} />
        </div>
      </Panel>

      <Panel title={t("Schichtblöcke", "Shift blocks")}>
        <div className="grid gap-3 xl:grid-cols-2">
          <SettingRow label={t("Gleiche Schichtart höchstens in Folge (Wochen)", "Same shift type at most in a row (weeks)")} hint={t("Leer: keine Grenze.", "Empty: no limit.")}>
            {number("blocks", "max_same_blocks", t("Gleiche Schichtart in Folge", "Same shift type in a row"), { min: 1, max: 12, empty: true })}
            {binding("blocks", "max_same_blocks_binding", t("Gleiche Schichtart in Folge", "Same shift type in a row"))}
          </SettingRow>
          <SettingRow label={t("Mindestabstand zwischen Nachtblöcken (Wochen)", "Minimum gap between night blocks (weeks)")}>
            {number("blocks", "min_weeks_between_nights", t("Mindestabstand Nachtblöcke", "Minimum gap night blocks"), { max: 12 })}
            {binding("blocks", "min_weeks_between_nights_binding", t("Mindestabstand Nachtblöcke", "Minimum gap night blocks"))}
          </SettingRow>
        </div>
      </Panel>

      <Panel title={t("Grenzwerte für alle", "Limits for everybody")} description={t("Leere Felder bedeuten: keine Vorgabe. Abweichende Werte für einzelne Personen stehen unter „Personen & Sonderregeln“.", "Empty fields mean: no target. Different values for single people are set under “People & special rules”.")}>
        <LimitGrid maxElsewhere={{ "weekends.month": t("max. siehe Regeln & Erholung", "max. see Rules & recovery"), "weekends.quarter": t("max. siehe oben", "max. see above") }} limits={settings.limits} meta={meta} isGerman={isGerman} disabled={!writable} onChange={(limits) => { setSettings({ ...settings, limits }); setMessage(null); }} />
      </Panel>

      <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-[var(--card)] p-3 shadow-lg">
        <StatusLine message={message} fallback={dirty ? t("Ungespeicherte Änderungen", "Unsaved changes") : t("Optimierung: alle Änderungen gespeichert", "Optimisation: all changes saved")} />
        <Button variant="outline" disabled={!writable || saving} onClick={() => { setSettings(defaults); setMessage(null); }}><RotateCcw />{t("Standardwerte eintragen", "Fill in defaults")}</Button>
        <Button disabled={!writable || saving || !dirty} onClick={() => void save()}><Save />{saving ? t("Speichert…", "Saving…") : t("Optimierung speichern", "Save optimisation")}</Button>
      </div>
    </div>
  );
}
