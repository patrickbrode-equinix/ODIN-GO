import { useState } from "react";
import { ArrowDown, ArrowUp, Clock, Hash, Eye, MoveHorizontal, Percent, Ruler, Target } from "lucide-react";
import type { KpiDefinition } from "../../api/operations";
import { KPI_AREA, KPI_WORDS, goalPhrase, num, rateKpi, ruleLines, say, unitWord, type Words } from "./opsModel";
import { OpsButton, OpsChoice, OpsDialog, OpsField, OpsMore, OpsNotice, OpsPill, OpsSwitch, OpsToggle } from "./OpsKit";
import { parseNumber, toText } from "./kpiEntry";

/* ------------------------------------------------------------------ */
/* Setting up a KPI: four short questions, one per step.               */
/* ------------------------------------------------------------------ */

export type KpiDraft = Partial<KpiDefinition>;

export const BLANK_KPI: KpiDraft = {
  key: "", name: "", shortLabel: "", description: "", category: "operational", unit: "percent", dataType: "decimal", decimals: 1, step: 1,
  evaluationDirection: "higher_better", reportingInterval: "monthly", dataSource: "manual", visibilityExtension: true, visibilityWeb: true, visibilityTv: true, active: true,
};

const STEPS: Words[] = [
  { de: "Was messen wir?", en: "What do we measure?" }, { de: "Was für eine Zahl?", en: "What kind of number?" },
  { de: "Wann ist es gut?", en: "When is it good?" }, { de: "Wo wird es gezeigt?", en: "Where is it shown?" },
];

const KINDS: Array<{ id: KpiDefinition["unit"]; icon: typeof Percent; title: Words; text: Words; patch: KpiDraft }> = [
  { id: "percent", icon: Percent, title: { de: "Prozent", en: "Percent" }, text: { de: "z. B. 95 % pünktlich", en: "e.g. 95% on time" }, patch: { decimals: 1, dataType: "decimal" } },
  { id: "count", icon: Hash, title: { de: "Anzahl", en: "Count" }, text: { de: "z. B. 12 offene Tickets", en: "e.g. 12 open tickets" }, patch: { decimals: 0, dataType: "integer" } },
  { id: "minutes", icon: Clock, title: { de: "Zeit", en: "Time" }, text: { de: "z. B. 15 Minuten", en: "e.g. 15 minutes" }, patch: { decimals: 0, dataType: "decimal" } },
  { id: "custom", icon: Ruler, title: { de: "Etwas anderes", en: "Something else" }, text: { de: "mit eigener Einheit", en: "with your own unit" }, patch: { decimals: 1, dataType: "decimal" } },
];
const TIME_UNITS: Array<{ id: "seconds" | "minutes" | "hours"; label: Words }> = [
  { id: "seconds", label: { de: "Sekunden", en: "Seconds" } }, { id: "minutes", label: { de: "Minuten", en: "Minutes" } }, { id: "hours", label: { de: "Stunden", en: "Hours" } },
];

const GOALS: Array<{ id: KpiDefinition["evaluationDirection"]; icon: typeof Percent; title: Words; text: Words }> = [
  { id: "higher_better", icon: ArrowUp, title: { de: "Je höher, desto besser", en: "The higher the better" }, text: { de: "z. B. pünktlich erledigte Tickets", en: "e.g. tickets done on time" } },
  { id: "lower_better", icon: ArrowDown, title: { de: "Je niedriger, desto besser", en: "The lower the better" }, text: { de: "z. B. Wartezeit", en: "e.g. waiting time" } },
  { id: "target_range", icon: MoveHorizontal, title: { de: "Zwischen zwei Werten", en: "Between two values" }, text: { de: "z. B. Temperatur", en: "e.g. temperature" } },
  { id: "exact_target", icon: Target, title: { de: "Genau ein Wert", en: "Exactly one value" }, text: { de: "z. B. 8 Personen je Schicht", en: "e.g. 8 people per shift" } },
  { id: "none", icon: Eye, title: { de: "Nur anzeigen", en: "Just show it" }, text: { de: "ohne gut oder schlecht", en: "without good or bad" } },
];

const INTERVALS: Array<{ id: KpiDefinition["reportingInterval"]; label: Words }> = [
  { id: "daily", label: { de: "Täglich", en: "Daily" } }, { id: "weekly", label: { de: "Wöchentlich", en: "Weekly" } }, { id: "monthly", label: { de: "Monatlich", en: "Monthly" } },
  { id: "quarterly", label: { de: "Jedes Quartal", en: "Quarterly" } }, { id: "custom", label: { de: "Unregelmäßig", en: "Irregular" } },
];

/** Technical key from the name: "Offene Tickets" → "offene_tickets", made unique if needed. */
export function kpiKeyFor(name: string, taken: string[]): string {
  const base = name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "kennzahl";
  let key = base;
  for (let i = 2; taken.includes(key); i += 1) key = `${base}_${i}`;
  return key;
}

/** Only the values that belong to the chosen goal are kept, so no forgotten limit colours a KPI wrongly. */
export function cleanRules(draft: KpiDraft): KpiDraft {
  const direction = draft.evaluationDirection ?? "none";
  const empty = { targetValue: null, targetRangeMin: null, targetRangeMax: null, warningThreshold: null, criticalThreshold: null };
  if (direction === "none") return { ...draft, ...empty };
  if (direction === "target_range") return { ...draft, ...empty, targetRangeMin: num(draft.targetRangeMin), targetRangeMax: num(draft.targetRangeMax), warningThreshold: num(draft.warningThreshold) };
  if (direction === "exact_target") return { ...draft, ...empty, targetValue: num(draft.targetValue), warningThreshold: num(draft.warningThreshold) };
  const target = num(draft.targetValue);
  // Without any limit a missed target would not be rated at all, so the target itself starts "yellow".
  return { ...draft, ...empty, targetValue: target, criticalThreshold: num(draft.criticalThreshold), warningThreshold: num(draft.warningThreshold) ?? target };
}

export function goalProblem(draft: KpiDraft): Words | null {
  const direction = draft.evaluationDirection ?? "none";
  if (direction === "none") return null;
  if (direction === "target_range") {
    const min = num(draft.targetRangeMin);
    const max = num(draft.targetRangeMax);
    if (min === null || max === null) return { de: "Bitte beide Grenzen eintragen.", en: "Please enter both limits." };
    return min > max ? { de: "Die untere Grenze muss kleiner sein als die obere.", en: "The lower limit must be smaller than the upper one." } : null;
  }
  const target = num(draft.targetValue);
  if (target === null) return { de: "Bitte ein Ziel eintragen oder „Nur anzeigen“ wählen.", en: "Please enter a goal or choose “Just show it”." };
  const critical = num(draft.criticalThreshold);
  if (critical === null || direction === "exact_target") return null;
  if (direction === "higher_better" && critical >= target) return { de: "Der kritische Wert muss unter dem Ziel liegen.", en: "The critical value must be below the goal." };
  if (direction === "lower_better" && critical <= target) return { de: "Der kritische Wert muss über dem Ziel liegen.", en: "The critical value must be above the goal." };
  return null;
}

function NumberInput({ value, onChange, unit, isGerman, label, autoFocus }: { value: unknown; onChange: (next: number | null) => void; unit: string; isGerman: boolean; label: string; autoFocus?: boolean }) {
  const [text, setText] = useState(() => toText(value, isGerman));
  const wrong = Number.isNaN(parseNumber(text));
  return (
    <span className="ops-entry-input">
      <input className="ops-input" inputMode="decimal" aria-label={label} aria-invalid={wrong || undefined} data-autofocus={autoFocus || undefined} value={text}
        onChange={(event) => { setText(event.target.value); const parsed = parseNumber(event.target.value); onChange(Number.isNaN(parsed) ? null : parsed); }} />
      {unit ? <span>{unit}</span> : null}
    </span>
  );
}

export function KpiWizard({ start, taken, isGerman, onSave, onClose }: {
  start: KpiDraft; taken: string[]; isGerman: boolean; onSave: (draft: KpiDraft) => Promise<string | null>; onClose: () => void;
}) {
  const [draft, setDraft] = useState<KpiDraft>(start);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isNew = !start.id;
  const set = (patch: KpiDraft) => { setDraft((before) => ({ ...before, ...patch })); setError(""); };
  const unit = unitWord(draft, isGerman);
  const direction = draft.evaluationDirection ?? "none";
  const kindId = ["seconds", "minutes", "hours"].includes(draft.unit || "") ? "minutes" : draft.unit === "per_hour" ? "custom" : draft.unit;
  const preview = cleanRules(draft);
  const last = step === STEPS.length - 1;

  const problemAt = (at: number): Words | null => {
    if (at === 0 && !draft.name?.trim()) return { de: "Bitte einen Namen eintragen.", en: "Please enter a name." };
    if (at === 1 && draft.unit === "custom" && !draft.unitLabel?.trim()) return { de: "Bitte die Einheit eintragen.", en: "Please enter the unit." };
    return at === 2 ? goalProblem(draft) : null;
  };

  async function next(target: number, finish = false) {
    for (let at = 0; at < (finish ? STEPS.length : target); at += 1) {
      const problem = problemAt(at);
      if (problem) { setStep(at); setError(say(isGerman, problem)); return; }
    }
    setError("");
    if (!finish) { setStep(target); return; }
    setBusy(true);
    const name = draft.name!.trim();
    const failed = await onSave({ ...cleanRules(draft), name, key: isNew ? kpiKeyFor(name, taken) : draft.key, shortLabel: isNew ? name : draft.shortLabel, unitLabel: draft.unit === "custom" ? draft.unitLabel?.trim() : null });
    if (failed) { setError(failed); setBusy(false); }
  }

  return (
    <OpsDialog wide title={isNew ? (isGerman ? "Neue Kennzahl" : "New key figure") : `${isGerman ? "Ändern" : "Change"}: ${start.name}`} onClose={onClose} closeLabel={isGerman ? "Schließen" : "Close"}
      footer={<>
        {step > 0 ? <OpsButton kind="plain" className="is-first" onClick={() => { setError(""); setStep(step - 1); }}>{isGerman ? "Zurück" : "Back"}</OpsButton> : null}
        {!isNew && !last ? <OpsButton kind="plain" busy={busy} onClick={() => void next(0, true)}>{isGerman ? "Speichern" : "Save"}</OpsButton> : null}
        <OpsButton busy={busy && last} onClick={() => void next(step + 1, last)}>{last ? (isGerman ? "Kennzahl speichern" : "Save key figure") : isGerman ? "Weiter" : "Next"}</OpsButton>
      </>}>
      <ol className="ops-steps">
        {STEPS.map((label, index) => (
          <li key={index} className={index === step ? "is-current" : index < step ? "is-done" : ""}>
            <button type="button" aria-current={index === step ? "step" : undefined} onClick={() => void next(index)}>{index + 1}. {say(isGerman, label)}</button>
          </li>
        ))}
      </ol>

      <div key={step} className="ops-stack is-wide-gap">
        {step === 0 ? <>
          <OpsField label="Name" hint={isGerman ? "So steht er auf der Kachel und auf dem TV, zum Beispiel „Offene Tickets“." : "This is shown on the tile and on the TV, for example “Open tickets”."}>
            <input className="ops-input" data-autofocus maxLength={120} value={draft.name || ""} onChange={(event) => set({ name: event.target.value })} />
          </OpsField>
          <OpsField label={isGerman ? "Was bedeutet die Zahl?" : "What does the number mean?"} optional={isGerman ? "freiwillig" : "optional"} hint={isGerman ? "Ein Satz, den auch neue Kolleginnen und Kollegen verstehen." : "One sentence that new colleagues understand, too."}>
            <input className="ops-input" maxLength={300} value={draft.description || ""} onChange={(event) => set({ description: event.target.value })} />
          </OpsField>
          <div className="ops-field"><span className="ops-field-label">{isGerman ? "Worum geht es?" : "What is it about?"}</span>
            <div className="ops-choices">
              <OpsChoice selected={draft.category !== "workforce"} onSelect={() => set({ category: "operational" })} title={say(isGerman, KPI_AREA.operational)} text={isGerman ? "Tickets, Zeiten, Qualität" : "Tickets, times, quality"} />
              <OpsChoice selected={draft.category === "workforce"} onSelect={() => set({ category: "workforce" })} title={say(isGerman, KPI_AREA.workforce)} text={isGerman ? "Besetzung, Schulung, Überstunden" : "Staffing, training, overtime"} />
            </div>
          </div>
        </> : null}

        {step === 1 ? <>
          <div className="ops-choices">{KINDS.map((kind) => <OpsChoice key={kind.id} icon={kind.icon} selected={kindId === kind.id} onSelect={() => kindId === kind.id ? undefined : set({ unit: kind.id, ...kind.patch })} title={say(isGerman, kind.title)} text={say(isGerman, kind.text)} />)}</div>
          {kindId === "minutes" ? <OpsSwitch label={isGerman ? "Zeiteinheit" : "Time unit"} value={draft.unit as "seconds" | "minutes" | "hours"} onChange={(id) => set({ unit: id })} options={TIME_UNITS.map((item) => ({ id: item.id, label: say(isGerman, item.label) }))} /> : null}
          {draft.unit === "custom" ? <OpsField label={isGerman ? "Welche Einheit steht hinter der Zahl?" : "Which unit follows the number?"} hint={isGerman ? "Zum Beispiel „Tickets pro Tag“." : "For example “tickets per day”."}>
            <input className="ops-input" maxLength={40} value={draft.unitLabel || ""} onChange={(event) => set({ unitLabel: event.target.value })} />
          </OpsField> : null}
          <OpsMore label={isGerman ? "Nachkommastellen" : "Decimal places"}>
            <OpsSwitch label={isGerman ? "Nachkommastellen" : "Decimal places"} value={String(draft.decimals ?? 1)} onChange={(id) => set({ decimals: Number(id) })} options={["0", "1", "2"].map((id) => ({ id, label: id === "0" ? (isGerman ? "Keine" : "None") : id }))} />
          </OpsMore>
        </> : null}

        {step === 2 ? <>
          <div className="ops-choices">{GOALS.map((goal) => <OpsChoice key={goal.id} icon={goal.icon} selected={direction === goal.id} title={say(isGerman, goal.title)} text={say(isGerman, goal.text)}
            onSelect={() => direction === goal.id ? undefined : set({ evaluationDirection: goal.id, warningThreshold: null, criticalThreshold: null })} />)}</div>
          {direction !== "none" ? (
            <div key={direction} className="ops-form">
              {direction === "target_range" ? <>
                <OpsField label={isGerman ? "Von" : "From"}><NumberInput label={isGerman ? "Von" : "From"} value={draft.targetRangeMin} unit={unit} isGerman={isGerman} onChange={(value) => set({ targetRangeMin: value })} /></OpsField>
                <OpsField label={isGerman ? "Bis" : "To"}><NumberInput label={isGerman ? "Bis" : "To"} value={draft.targetRangeMax} unit={unit} isGerman={isGerman} onChange={(value) => set({ targetRangeMax: value })} /></OpsField>
              </> : <OpsField label={direction === "higher_better" ? (isGerman ? "Unser Ziel: mindestens" : "Our goal: at least") : direction === "lower_better" ? (isGerman ? "Unser Ziel: höchstens" : "Our goal: at most") : isGerman ? "Unser Ziel: genau" : "Our goal: exactly"}>
                <NumberInput label={isGerman ? "Ziel" : "Goal"} value={draft.targetValue} unit={unit} isGerman={isGerman} onChange={(value) => set({ targetValue: value })} />
              </OpsField>}
              {direction === "target_range" || direction === "exact_target" ? (
                <OpsField label={isGerman ? "Wie viel daneben ist noch vertretbar?" : "How far off is still acceptable?"} optional={isGerman ? "freiwillig" : "optional"} hint={isGerman ? "Darüber hinaus wird es rot." : "Beyond that it turns red."}>
                  <NumberInput label={isGerman ? "Abweichung" : "Deviation"} value={draft.warningThreshold} unit={unit} isGerman={isGerman} onChange={(value) => set({ warningThreshold: value })} />
                </OpsField>
              ) : (
                <OpsField label={isGerman ? "Ab wann ist es kritisch?" : "From when is it critical?"} optional={isGerman ? "freiwillig" : "optional"} hint={direction === "higher_better" ? (isGerman ? "Bei diesem Wert oder weniger wird es rot." : "At this value or less it turns red.") : isGerman ? "Bei diesem Wert oder mehr wird es rot." : "At this value or more it turns red."}>
                  <NumberInput label={isGerman ? "Kritisch" : "Critical"} value={draft.criticalThreshold} unit={unit} isGerman={isGerman} onChange={(value) => set({ criticalThreshold: value })} />
                </OpsField>
              )}
            </div>
          ) : null}
          {direction !== "none" ? <div className="ops-preview"><b>{isGerman ? "So wird bewertet" : "This is how it is rated"}</b>{goalPhrase(preview, isGerman) ? null : <span className="ops-muted">{isGerman ? "Trage ein Ziel ein, dann siehst du hier die Farben." : "Enter a goal to see the colours here."}</span>}<ul className="ops-legend">{ruleLines(preview, isGerman).map((rule) => <li key={rule.tone} className={`tone-${rule.tone}`}><i />{rule.text}</li>)}</ul></div> : null}
        </> : null}

        {step === 3 ? <>
          <OpsToggle checked={draft.visibilityWeb !== false && draft.visibilityExtension !== false} onChange={(on) => set({ visibilityWeb: on, visibilityExtension: on })} title={isGerman ? "Auf der Seite „Kennzahlen“" : "On the page “Key figures”"} text={isGerman ? "Alle können sie dort sehen." : "Everybody can see it there."} />
          <OpsToggle checked={draft.visibilityTv !== false} onChange={(on) => set({ visibilityTv: on })} title={isGerman ? "Auf dem TV-Bildschirm" : "On the TV screen"} text={isGerman ? "Für die tägliche Besprechung." : "For the daily meeting."} />
          <OpsMore label={isGerman ? "Weitere Angaben" : "More details"}>
            <div className="ops-stack">
              <OpsField label={isGerman ? "Wie oft kommt ein neuer Wert?" : "How often is there a new value?"} hint={isGerman ? "Danach richtet sich, ab wann ein Wert als veraltet gilt." : "This decides when a value counts as outdated."}>
                <select className="ops-input" value={draft.reportingInterval || "monthly"} onChange={(event) => set({ reportingInterval: event.target.value as KpiDefinition["reportingInterval"] })}>{INTERVALS.map((item) => <option key={item.id} value={item.id}>{say(isGerman, item.label)}</option>)}</select>
              </OpsField>
              <OpsToggle checked={draft.visibilityWeb !== false} onChange={(on) => set({ visibilityWeb: on })} title={isGerman ? "Im Browser zeigen" : "Show in the browser"} />
              <OpsToggle checked={draft.visibilityExtension !== false} onChange={(on) => set({ visibilityExtension: on })} title={isGerman ? "In der Browser-Erweiterung zeigen" : "Show in the browser extension"} />
            </div>
          </OpsMore>
          <div className="ops-preview">
            <b>{draft.name || "–"}</b>
            <span className="ops-muted">{[say(isGerman, KPI_AREA[draft.category || "operational"]), goalPhrase(preview, isGerman) ? `${isGerman ? "Ziel" : "Goal"}: ${goalPhrase(preview, isGerman)}` : isGerman ? "wird nur angezeigt" : "is only shown"].join(" · ")}</span>
            {num(preview.targetValue) !== null ? <span><OpsPill tone={KPI_WORDS[rateKpi(preview, preview.targetValue)].tone}>{isGerman ? "Ziel erreicht = grün" : "Goal reached = green"}</OpsPill></span> : null}
          </div>
        </> : null}
        {error ? <OpsNotice tone="critical">{error}</OpsNotice> : null}
      </div>
    </OpsDialog>
  );
}
