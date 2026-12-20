import { useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Save } from "lucide-react";
import type { KpiDefinition } from "../../api/operations";

/* ------------------------------------------------------------------ */
/* KPI-Assistent: eine Frage pro Schritt, Auswahl über große Karten.   */
/* Fachbegriffe (higher_better, per_hour, …) sieht der Nutzer nicht.   */
/* ------------------------------------------------------------------ */

type Draft = Partial<KpiDefinition>;
type Lang = { de: string; en: string };

const t = (isGerman: boolean, text: Lang) => (isGerman ? text.de : text.en);

/** Vorlagen setzen Einheit, Dezimalstellen und Bewertung vor. Der Nutzer kann danach alles ändern. */
const TEMPLATES: Array<{ id: string; title: Lang; hint: Lang; patch: Draft }> = [
  {
    id: "percent",
    title: { de: "Prozentwert", en: "Percentage" },
    hint: { de: "Zum Beispiel eine Quote oder ein Anteil, angegeben in %.", en: "For example a rate or a share, given in %." },
    patch: { unit: "percent", decimals: 1, dataType: "decimal", evaluationDirection: "higher_better" },
  },
  {
    id: "minutes",
    title: { de: "Zeit in Minuten", en: "Time in minutes" },
    hint: { de: "Zum Beispiel eine Bearbeitungs- oder Wartezeit.", en: "For example a processing or waiting time." },
    patch: { unit: "minutes", decimals: 0, dataType: "decimal", evaluationDirection: "lower_better" },
  },
  {
    id: "count",
    title: { de: "Anzahl", en: "Count" },
    hint: { de: "Zum Beispiel offene Tickets oder Vorfälle.", en: "For example open tickets or incidents." },
    patch: { unit: "count", decimals: 0, dataType: "integer", evaluationDirection: "none" },
  },
  {
    id: "custom",
    title: { de: "Eigene Einheit", en: "Custom unit" },
    hint: { de: "Alles andere, zum Beispiel „Tickets pro Tag“.", en: "Anything else, for example “tickets per day”." },
    patch: { unit: "custom", decimals: 1, dataType: "decimal", evaluationDirection: "none" },
  },
];

const DIRECTIONS: Array<{ id: KpiDefinition["evaluationDirection"]; title: Lang; example: Lang }> = [
  { id: "higher_better", title: { de: "Je höher, desto besser", en: "The higher, the better" }, example: { de: "Beispiel: Anteil zufriedener Kunden", en: "Example: share of satisfied customers" } },
  { id: "lower_better", title: { de: "Je niedriger, desto besser", en: "The lower, the better" }, example: { de: "Beispiel: Wartezeit", en: "Example: waiting time" } },
  { id: "target_range", title: { de: "Soll zwischen zwei Werten liegen", en: "Should lie between two values" }, example: { de: "Beispiel: Temperatur zwischen 18 und 22", en: "Example: temperature between 18 and 22" } },
  { id: "exact_target", title: { de: "Soll genau einen Wert treffen", en: "Should hit one exact value" }, example: { de: "Beispiel: genau 100 Tickets am Tag", en: "Example: exactly 100 tickets a day" } },
  { id: "none", title: { de: "Nur anzeigen, nicht bewerten", en: "Show only, do not rate" }, example: { de: "Ohne Ampelfarbe, nur zur Information", en: "No traffic light, for information only" } },
];

const INTERVALS: Array<{ id: KpiDefinition["reportingInterval"]; title: Lang }> = [
  { id: "daily", title: { de: "Täglich", en: "Daily" } },
  { id: "weekly", title: { de: "Wöchentlich", en: "Weekly" } },
  { id: "monthly", title: { de: "Monatlich", en: "Monthly" } },
  { id: "quarterly", title: { de: "Quartalsweise", en: "Quarterly" } },
  { id: "custom", title: { de: "Individuell", en: "Custom" } },
];

/** Macht aus einem Namen einen technischen Schlüssel: „Offene Tickets“ → „offene_tickets“. */
export function slugifyKpiKey(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || `kpi_${Date.now().toString(36)}`;
}

function unitSuffix(draft: Draft): string {
  if (draft.unit === "percent") return " %";
  if (draft.unit === "custom") return draft.unitLabel ? ` ${draft.unitLabel}` : "";
  if (draft.unit === "minutes") return " Min.";
  if (draft.unit === "hours") return " Std.";
  if (draft.unit === "seconds") return " Sek.";
  return "";
}

/** Ein Satz, der in Klartext erklärt, wann die KPI gut, gelb oder rot ist. */
function ruleSentence(draft: Draft, isGerman: boolean): string {
  const suffix = unitSuffix(draft);
  const num = (v: number | null | undefined) => (v == null ? null : `${v}${suffix}`);
  const dir = draft.evaluationDirection;
  if (!dir || dir === "none") {
    return t(isGerman, { de: "Der Wert wird nur angezeigt, ohne Ampelfarbe.", en: "The value is only shown, without a traffic light." });
  }
  const parts: string[] = [];
  if (dir === "higher_better" && num(draft.targetValue)) parts.push(t(isGerman, { de: `Grün ab ${num(draft.targetValue)}`, en: `Green from ${num(draft.targetValue)}` }));
  if (dir === "lower_better" && num(draft.targetValue)) parts.push(t(isGerman, { de: `Grün bis ${num(draft.targetValue)}`, en: `Green up to ${num(draft.targetValue)}` }));
  if (dir === "exact_target" && num(draft.targetValue)) parts.push(t(isGerman, { de: `Grün bei genau ${num(draft.targetValue)}`, en: `Green at exactly ${num(draft.targetValue)}` }));
  if (dir === "target_range" && num(draft.targetRangeMin) && num(draft.targetRangeMax)) {
    parts.push(t(isGerman, { de: `Grün zwischen ${num(draft.targetRangeMin)} und ${num(draft.targetRangeMax)}`, en: `Green between ${num(draft.targetRangeMin)} and ${num(draft.targetRangeMax)}` }));
  }
  if (num(draft.warningThreshold)) parts.push(t(isGerman, { de: `Gelb ab ${num(draft.warningThreshold)}`, en: `Yellow from ${num(draft.warningThreshold)}` }));
  if (num(draft.criticalThreshold)) parts.push(t(isGerman, { de: `Rot ab ${num(draft.criticalThreshold)}`, en: `Red from ${num(draft.criticalThreshold)}` }));
  if (parts.length === 0) {
    return t(isGerman, { de: "Noch keine Grenzen gesetzt. Die KPI wird angezeigt, aber noch nicht bewertet.", en: "No limits set yet. The KPI is shown but not rated yet." });
  }
  return parts.join(" · ");
}

export function KpiWizard({ value, onChange, onSave, onCancel, saveError, isGerman }: {
  value: Draft;
  onChange: (next: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  saveError: string | null;
  isGerman: boolean;
}) {
  const [step, setStep] = useState(0);
  const isNew = !value.id;
  const steps: Lang[] = [
    { de: "Was messen wir?", en: "What do we measure?" },
    { de: "Wie wird der Wert angegeben?", en: "How is the value given?" },
    { de: "Was ist gut?", en: "What counts as good?" },
    { de: "Wo und wie oft?", en: "Where and how often?" },
  ];
  const set = (patch: Draft) => onChange({ ...value, ...patch });

  const nameMissing = !value.name?.trim();
  const canGoNext = step !== 0 || !nameMissing;
  const last = step === steps.length - 1;

  return (
    <div className="space-y-6">
      {/* Fortschritt: vier Schritte, der aktuelle ist hervorgehoben */}
      <ol className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {steps.map((label, index) => {
          const done = index < step;
          const current = index === step;
          return (
            <li key={index}>
              <button
                type="button"
                onClick={() => setStep(index)}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition ${
                  current ? "border-indigo-400 bg-indigo-500/15" : "border-border/40 bg-background/60 hover:border-indigo-400/40"
                }`}
              >
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
                  done ? "bg-emerald-500 text-white" : current ? "bg-indigo-500 text-white" : "bg-border/40 text-muted-foreground"
                }`}>
                  {done ? <Check className="h-4 w-4" /> : index + 1}
                </span>
                <span className="text-sm font-semibold text-foreground">{t(isGerman, label)}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="min-h-[260px] space-y-5">
        {step === 0 && (
          <StepBody>
            <BigField label={t(isGerman, { de: "Name der Kennzahl", en: "Name of the KPI" })}
              hint={t(isGerman, { de: "So steht sie später im Dashboard und am TV, z. B. „Offene Tickets“.", en: "This is how it appears on the dashboard and TV, e.g. “Open tickets”." })}>
              <input
                autoFocus
                value={value.name || ""}
                onChange={(e) => set({ name: e.target.value, ...(isNew ? { key: slugifyKpiKey(e.target.value) } : {}) })}
                placeholder={t(isGerman, { de: "z. B. Offene Tickets", en: "e.g. Open tickets" })}
                className="w-full rounded-xl border border-border/50 bg-background px-4 py-3 text-lg text-foreground focus:border-indigo-400 focus:outline-none"
              />
              {nameMissing && <p className="mt-2 text-sm text-amber-400">{t(isGerman, { de: "Bitte einen Namen eingeben, dann geht es weiter.", en: "Please enter a name to continue." })}</p>}
            </BigField>

            <BigField label={t(isGerman, { de: "Gehört sie zum Betrieb oder zum Personal?", en: "Does it belong to operations or workforce?" })}>
              <div className="grid gap-3 md:grid-cols-2">
                <ChoiceCard selected={value.category !== "workforce"} onClick={() => set({ category: "operational" })}
                  title={t(isGerman, { de: "Betrieb", en: "Operations" })}
                  text={t(isGerman, { de: "Zum Beispiel Bearbeitungszeiten, Qualität, Störungen.", en: "For example processing times, quality, incidents." })} />
                <ChoiceCard selected={value.category === "workforce"} onClick={() => set({ category: "workforce" })}
                  title={t(isGerman, { de: "Personal", en: "Workforce" })}
                  text={t(isGerman, { de: "Zum Beispiel Krankenstand, Besetzung, Überstunden.", en: "For example sickness rate, staffing, overtime." })} />
              </div>
            </BigField>

            <BigField label={t(isGerman, { de: "Kurze Erklärung (optional)", en: "Short explanation (optional)" })}
              hint={t(isGerman, { de: "Ein Satz, was gemessen wird. Hilft neuen Kolleginnen und Kollegen.", en: "One sentence on what is measured. Helps new colleagues." })}>
              <input
                value={value.description || ""}
                onChange={(e) => set({ description: e.target.value })}
                className="w-full rounded-xl border border-border/50 bg-background px-4 py-3 text-base text-foreground focus:border-indigo-400 focus:outline-none"
              />
            </BigField>
          </StepBody>
        )}

        {step === 1 && (
          <StepBody>
            <BigField label={t(isGerman, { de: "Welche Art von Wert ist es?", en: "What kind of value is it?" })}>
              <div className="grid gap-3 md:grid-cols-2">
                {TEMPLATES.map((template) => {
                  const selected = (value.unit || "percent") === template.patch.unit;
                  return (
                    <ChoiceCard key={template.id} selected={selected}
                      onClick={() => set({ ...template.patch, ...(template.id === "custom" ? {} : { unitLabel: null }) })}
                      title={t(isGerman, template.title)} text={t(isGerman, template.hint)} />
                  );
                })}
              </div>
            </BigField>

            {value.unit === "custom" && (
              <BigField label={t(isGerman, { de: "Welche Einheit steht hinter dem Wert?", en: "Which unit follows the value?" })}
                hint={t(isGerman, { de: "Zum Beispiel „Tickets pro Tag“.", en: "For example “tickets per day”." })}>
                <input
                  value={value.unitLabel || ""}
                  onChange={(e) => set({ unitLabel: e.target.value })}
                  className="w-full rounded-xl border border-border/50 bg-background px-4 py-3 text-lg text-foreground focus:border-indigo-400 focus:outline-none"
                />
              </BigField>
            )}

            <BigField label={t(isGerman, { de: "Wie viele Nachkommastellen?", en: "How many decimal places?" })}
              hint={t(isGerman, { de: "0 = ganze Zahlen, 1 = eine Nachkommastelle.", en: "0 = whole numbers, 1 = one decimal place." })}>
              <div className="flex gap-2">
                {[0, 1, 2].map((n) => (
                  <button key={n} type="button" onClick={() => set({ decimals: n })}
                    className={`min-w-14 rounded-xl border px-5 py-3 text-lg font-semibold ${(value.decimals ?? 1) === n ? "border-indigo-400 bg-indigo-500/20 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}>
                    {n}
                  </button>
                ))}
              </div>
            </BigField>
          </StepBody>
        )}

        {step === 2 && (
          <StepBody>
            <BigField label={t(isGerman, { de: "Wann ist der Wert gut?", en: "When is the value good?" })}>
              <div className="grid gap-3">
                {DIRECTIONS.map((direction) => (
                  <ChoiceCard key={direction.id} selected={(value.evaluationDirection || "none") === direction.id}
                    onClick={() => set({ evaluationDirection: direction.id })}
                    title={t(isGerman, direction.title)} text={t(isGerman, direction.example)} wide />
                ))}
              </div>
            </BigField>

            {value.evaluationDirection === "target_range" && (
              <div className="grid gap-4 md:grid-cols-2">
                <NumberBig label={t(isGerman, { de: "Untere Grenze", en: "Lower limit" })} value={value.targetRangeMin} unit={unitSuffix(value)}
                  onChange={(v) => set({ targetRangeMin: v })} />
                <NumberBig label={t(isGerman, { de: "Obere Grenze", en: "Upper limit" })} value={value.targetRangeMax} unit={unitSuffix(value)}
                  onChange={(v) => set({ targetRangeMax: v })} />
              </div>
            )}

            {value.evaluationDirection && value.evaluationDirection !== "none" && value.evaluationDirection !== "target_range" && (
              <NumberBig
                label={t(isGerman, value.evaluationDirection === "higher_better"
                  ? { de: "Zielwert (mindestens)", en: "Target (at least)" }
                  : value.evaluationDirection === "lower_better"
                    ? { de: "Zielwert (höchstens)", en: "Target (at most)" }
                    : { de: "Zielwert", en: "Target" })}
                value={value.targetValue} unit={unitSuffix(value)} onChange={(v) => set({ targetValue: v })}
                hint={t(isGerman, { de: "Der Wert, den wir erreichen wollen. Leer lassen, wenn es kein festes Ziel gibt.", en: "The value we want to reach. Leave empty if there is no fixed target." })} />
            )}

            {value.evaluationDirection && value.evaluationDirection !== "none" && (
              <div className="grid gap-4 md:grid-cols-2">
                <NumberBig label={t(isGerman, { de: "Gelb ab (Warnung)", en: "Yellow from (warning)" })} value={value.warningThreshold} unit={unitSuffix(value)}
                  onChange={(v) => set({ warningThreshold: v })} />
                <NumberBig label={t(isGerman, { de: "Rot ab (kritisch)", en: "Red from (critical)" })} value={value.criticalThreshold} unit={unitSuffix(value)}
                  onChange={(v) => set({ criticalThreshold: v })} />
              </div>
            )}

            <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-4 py-3 text-base text-foreground">
              <span className="font-semibold">{t(isGerman, { de: "So wird bewertet: ", en: "How it is rated: " })}</span>
              {ruleSentence(value, isGerman)}
            </div>
          </StepBody>
        )}

        {step === 3 && (
          <StepBody>
            <BigField label={t(isGerman, { de: "Wie oft wird der Wert erfasst?", en: "How often is the value recorded?" })}>
              <div className="grid gap-3 md:grid-cols-3">
                {INTERVALS.map((interval) => (
                  <ChoiceCard key={interval.id} selected={(value.reportingInterval || "monthly") === interval.id}
                    onClick={() => set({ reportingInterval: interval.id })} title={t(isGerman, interval.title)} text="" />
                ))}
              </div>
            </BigField>

            <BigField label={t(isGerman, { de: "Wo soll die Kennzahl erscheinen?", en: "Where should the KPI appear?" })}
              hint={t(isGerman, { de: "Nicht ausgewählte Orte blenden die KPI aus. Die Werte bleiben erhalten.", en: "Places not selected hide the KPI. Values are kept." })}>
              <div className="grid gap-3 md:grid-cols-3">
                <ToggleCard checked={value.visibilityWeb !== false} onChange={(v) => set({ visibilityWeb: v })}
                  title={t(isGerman, { de: "Web-Dashboard", en: "Web dashboard" })} />
                <ToggleCard checked={value.visibilityTv !== false} onChange={(v) => set({ visibilityTv: v })}
                  title={t(isGerman, { de: "TV-Bildschirme", en: "TV screens" })} />
                <ToggleCard checked={value.visibilityExtension !== false} onChange={(v) => set({ visibilityExtension: v })}
                  title={t(isGerman, { de: "Browser-Erweiterung", en: "Browser extension" })} />
              </div>
            </BigField>

            <div className="rounded-xl border border-border/50 bg-background/60 p-4">
              <div className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{t(isGerman, { de: "Zusammenfassung", en: "Summary" })}</div>
              <div className="mt-2 text-xl font-bold text-foreground">{value.name || "–"}</div>
              <div className="mt-1 text-sm text-muted-foreground">{ruleSentence(value, isGerman)}</div>
            </div>
          </StepBody>
        )}
      </div>

      {saveError && <p className="text-sm text-rose-400">{saveError}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/30 pt-4">
        <button type="button" onClick={onCancel} className="rounded-xl border border-border/50 px-5 py-3 text-base font-semibold text-muted-foreground hover:text-foreground">
          {t(isGerman, { de: "Abbrechen", en: "Cancel" })}
        </button>
        <div className="flex gap-3">
          <button type="button" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-2 rounded-xl border border-border/50 px-5 py-3 text-base font-semibold text-foreground disabled:opacity-40">
            <ChevronLeft className="h-5 w-5" /> {t(isGerman, { de: "Zurück", en: "Back" })}
          </button>
          {!last ? (
            <button type="button" disabled={!canGoNext} onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-base font-semibold text-white hover:bg-indigo-500 disabled:opacity-40">
              {t(isGerman, { de: "Weiter", en: "Next" })} <ChevronRight className="h-5 w-5" />
            </button>
          ) : (
            <button type="button" disabled={nameMissing} onClick={onSave}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-base font-semibold text-white hover:bg-emerald-500 disabled:opacity-40">
              <Save className="h-5 w-5" /> {t(isGerman, { de: "Kennzahl speichern", en: "Save KPI" })}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function StepBody({ children }: { children: ReactNode }) {
  return <div className="space-y-6">{children}</div>;
}

function BigField({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-lg font-semibold text-foreground">{label}</div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}

function ChoiceCard({ selected, onClick, title, text, wide = false }: {
  selected: boolean; onClick: () => void; title: string; text: string; wide?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={`rounded-2xl border-2 p-4 text-left transition ${wide ? "" : "min-h-[104px]"} ${
        selected ? "border-indigo-400 bg-indigo-500/15" : "border-border/50 bg-background/60 hover:border-indigo-400/40"
      }`}>
      <div className="flex items-start justify-between gap-3">
        <span className="text-lg font-bold text-foreground">{title}</span>
        {selected && <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-indigo-500 text-white"><Check className="h-4 w-4" /></span>}
      </div>
      {text && <p className="mt-1.5 text-sm text-muted-foreground">{text}</p>}
    </button>
  );
}

function ToggleCard({ checked, onChange, title }: { checked: boolean; onChange: (v: boolean) => void; title: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} aria-pressed={checked}
      className={`flex items-center justify-between gap-3 rounded-2xl border-2 p-4 text-left transition ${
        checked ? "border-emerald-400 bg-emerald-500/10" : "border-border/50 bg-background/60 hover:border-border"
      }`}>
      <span className="text-lg font-semibold text-foreground">{title}</span>
      <span className={`rounded-full px-3 py-1 text-sm font-bold ${checked ? "bg-emerald-500 text-white" : "bg-border/40 text-muted-foreground"}`}>
        {checked ? "An" : "Aus"}
      </span>
    </button>
  );
}

function NumberBig({ label, value, unit, onChange, hint }: {
  label: string; value: number | null | undefined; unit: string; onChange: (v: number | null) => void; hint?: string;
}) {
  return (
    <BigField label={label} hint={hint}>
      <div className="flex items-center gap-2">
        <input
          type="number"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          placeholder="–"
          className="w-full rounded-xl border border-border/50 bg-background px-4 py-3 text-lg tabular-nums text-foreground focus:border-indigo-400 focus:outline-none"
        />
        {unit && <span className="shrink-0 text-lg text-muted-foreground">{unit.trim()}</span>}
      </div>
    </BigField>
  );
}
