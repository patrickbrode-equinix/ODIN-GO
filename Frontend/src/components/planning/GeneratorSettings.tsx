/* Settings: public holidays, how the generator works, hints in the draft (part of the optimisation settings). */
import { FIELD, NumberField, Panel, SettingRow, Switch } from "./SettingControls";

type Section = "holidays" | "generator" | "hints";
export function GeneratorSettings({ settings, set, isGerman, disabled }: {
  settings: Record<Section, Record<string, any>>; set: (section: Section, key: string, value: unknown) => void; isGerman: boolean; disabled: boolean;
}) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const { holidays, generator, hints } = settings;
  const number = (section: Section, key: string, label: string, unit: string, min: number, max: number, hint: string, step = 1) => (
    <SettingRow label={label} hint={hint}><NumberField label={label} min={min} max={max} step={step} value={settings[section][key]} disabled={disabled} onChange={(value) => set(section, key, value)} /><span className="text-sm text-muted-foreground">{unit}</span></SettingRow>
  );
  const toggle = (section: Section, key: string, label: string, hint?: string) => <Switch checked={settings[section][key] === true} disabled={disabled} onChange={(value) => set(section, key, value)} label={label} hint={hint} />;
  const longBlocks = holidays.mode === "long_blocks";
  return (
    <>
      <Panel title={t("Feiertage", "Public holidays")} description={t("Wen darf der Generator an einem Feiertag einteilen?", "Whom may the generator plan on a public holiday?")}>
        <div className="grid gap-3 xl:grid-cols-2">
          <SettingRow label={t("Am Feiertag arbeiten", "Working on a holiday")} hint={longBlocks ? t("Alle anderen bleiben frei. Fehlende Plätze zeigt der Entwurf als „noch zu planen“, sie zählen nicht als Fehler.", "Everybody else stays free. The draft shows missing places as “still to be planned”, not as a mistake.") : t("Der Generator füllt Feiertage bis zur eingestellten Besetzung auf.", "The generator fills holidays up to the staffing set.")}>
            <select aria-label={t("Am Feiertag arbeiten", "Working on a holiday")} value={holidays.mode} disabled={disabled} onChange={(event) => set("holidays", "mode", event.target.value)} className={FIELD}>
              <option value="long_blocks">{t("nur lange Blöcke mit Wochenende", "only long blocks with a weekend")}</option><option value="all">{t("alle", "everybody")}</option>
            </select>
          </SettingRow>
          {longBlocks ? <>
            <SettingRow label={t("Ab wann ist ein Block lang?", "When is a block long?")} hint={t("Gilt für Früh, Spät und Nacht.", "Applies to early, late and night.")}>
              <select aria-label={t("Ab wann ist ein Block lang?", "When is a block long?")} value={holidays.min_days} disabled={disabled} onChange={(event) => set("holidays", "min_days", Number(event.target.value))} className={FIELD}>
                <option value={6}>{t("6 Tage mit Samstag oder 7 Tage", "6 days with Saturday or 7 days")}</option><option value={7}>{t("nur 7 Tage", "7 days only")}</option>
              </select>
            </SettingRow>
            {toggle("holidays", "company_days", t("Auch an Heiligabend und Silvester", "Also on Christmas Eve and New Year's Eve"), t("Ausgeschaltet werden diese beiden Tage wie normale Arbeitstage geplant.", "When switched off these two days are planned like normal working days."))}
          </> : null}
        </div>
      </Panel>

      <Panel title={t("Stunden und Lücken", "Hours and gaps")} description={t("So gleicht der Generator fehlende Stunden aus, nachdem alle Pflichtschichten besetzt sind.", "How the generator makes up missing hours once all mandatory shifts are staffed.")}>
        <div className="grid gap-3 xl:grid-cols-2">
          {number("generator", "catchup_hours", t("Minusstunden aufholen", "Make up minus hours"), t("Std. pro Monat", "h per month"), 0, 80, t("Höchstens so viele Stunden aus Vormonaten werden in einem Monat nachgeholt.", "At most this many hours of earlier months are made up in one month."), 4)}
          {number("generator", "relief_hours", t("Plusstunden abbauen", "Reduce plus hours"), t("Std. pro Monat", "h per month"), 0, 40, t("Wer viel gearbeitet hat, bekommt höchstens so viele Stunden weniger.", "People with many hours get at most this many hours less."), 4)}
          {number("generator", "max_below_target", t("Unter dem Monatssoll erlaubt", "Allowed below the monthly target"), t("Std.", "h"), 8, 60, t("Erst wenn mehr Stunden fehlen, greift der Generator zu Notlösungen und meldet es deutlich.", "Only when more hours are missing the generator uses fallback solutions and reports it clearly."))}
          {number("generator", "extra_staff", t("Über die Höchstbesetzung hinaus", "Above the maximum staffing"), t("Personen", "people"), 0, 5, t("So viele Personen mehr sind erlaubt, wenn jemand sonst zu wenige Stunden hätte. An Feiertagen gilt das nicht.", "This many more people are allowed when somebody would otherwise have too few hours. Not on public holidays."))}
          {toggle("generator", "fill_weekends", t("Stunden auch am Wochenende ausgleichen", "Make up hours on weekends too"), t("Ausgeschaltet entstehen zum Stundenausgleich keine zusätzlichen Wochenenddienste.", "When switched off no additional weekend duties are created to make up hours."))}
          {toggle("generator", "early_fallback", t("Frühschicht als Ausweichschicht", "Early shift as a fallback"), t("Wer sonst zu wenige Stunden hätte, bekommt eine Frühschicht, auch wenn andere Schichten gewünscht sind.", "Somebody with too few hours gets an early shift even when other shifts are preferred."))}
          {toggle("generator", "use_blocked_weekdays", t("Gewünschte freie Wochentage im Notfall nutzen", "Use preferred free weekdays in an emergency"), t("Nur, wenn mehr Stunden fehlen als oben erlaubt.", "Only when more hours are missing than allowed above."))}
          <SettingRow label={t("Gründlichkeit", "Thoroughness")} hint={t("Gründlich sucht länger nach einer besseren Verteilung.", "Thorough searches longer for a better distribution.")}>
            <select aria-label={t("Gründlichkeit", "Thoroughness")} value={generator.thoroughness} disabled={disabled} onChange={(event) => set("generator", "thoroughness", event.target.value)} className={FIELD}>
              <option value="quick">{t("schnell", "quick")}</option><option value="normal">normal</option><option value="thorough">{t("gründlich", "thorough")}</option>
            </select>
          </SettingRow>
        </div>
      </Panel>

      <Panel title={t("Hinweise im Entwurf", "Hints in the draft")} description={t("Hinweise machen nur aufmerksam. Sie ändern weder den Entwurf noch die Planerstellung und gelten sofort für alle Entwürfe.", "Hints only point something out. They change neither the draft nor the plan creation and apply to all drafts at once.")}>
        {toggle("hints", "enabled", t("Hinweise anzeigen", "Show hints"))}
        {hints.enabled ? (
          <div className="grid gap-3 xl:grid-cols-2">
            {toggle("hints", "understaffed", t("Zu wenige Personen melden", "Report too few people"), t("Früh, Spät, Nacht und Colo.", "Early, late, night and Colo."))}
            {toggle("hints", "overstaffed", t("Zu viele Personen melden", "Report too many people"), t("Früh, Spät, Nacht und Colo.", "Early, late, night and Colo."))}
            {hints.overstaffed ? number("hints", "overstaffed_from", t("Zu viele Personen ab", "Too many people from"), t("Personen darüber", "people above"), 1, 10, t("Kleinere Überschreitungen werden nicht gemeldet.", "Smaller excesses are not reported.")) : null}
            {toggle("hints", "frequency", t("Auffällig oft dieselbe Schicht melden", "Report unusually frequent shifts"), t("Wer sich eine Schicht gewünscht hat, wird dafür nicht gemeldet.", "People who asked for a shift are not reported for it."))}
            {hints.frequency ? <>
              {number("hints", "percent", t("Auffällig ab", "Unusual from"), t("% über dem Durchschnitt", "% above the average"), 10, 200, t("Zusätzlich muss es mindestens ein ganzer Block mehr sein.", "In addition it must be at least one whole block more."), 10)}
              <SettingRow label={t("Verglichener Zeitraum", "Period compared")} hint={t("Der Monat des Entwurfs und die Monate davor.", "The month of the draft and the months before.")}>
                <select aria-label={t("Verglichener Zeitraum", "Period compared")} value={hints.window_months} disabled={disabled} onChange={(event) => set("hints", "window_months", Number(event.target.value))} className={FIELD}>
                  {[1, 3, 6, 12].map((months) => <option key={months} value={months}>{months === 1 ? t("nur dieser Monat", "this month only") : `${months} ${t("Monate", "months")}`}</option>)}
                </select>
              </SettingRow>
              <fieldset className="rounded-lg border border-border bg-background/60 p-3 xl:col-span-2" disabled={disabled}>
                <legend className="px-1 text-sm font-medium text-foreground">{t("Welche Schichten vergleichen?", "Which shifts to compare?")}</legend>
                <div className="flex flex-wrap gap-x-6 gap-y-2">{([["early", "Früh", "Early"], ["late", "Spät", "Late"], ["night", "Nacht", "Night"], ["weekend", "Wochenende", "Weekend"], ["colo", "Colo", "Colo"]] as const).map(([key, de, en]) => (
                  <label key={key} className="flex cursor-pointer items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={hints[key] === true} onChange={(event) => set("hints", key, event.target.checked)} className="h-4 w-4" />{t(de, en)}</label>
                ))}</div>
              </fieldset>
            </> : null}
          </div>
        ) : null}
      </Panel>
    </>
  );
}
