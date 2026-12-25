/* ================================================ */
/* Editor for all shift wishes of one person        */
/* Controlled component. The wish page (own wishes)  */
/* and the user management (administrator) render    */
/* exactly this component.                          */
/* ================================================ */

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ShieldCheck, Trash2 } from "lucide-react";
import { PLANNING_YEARS } from "../../api/planningPeriods";
import { SearchableSelect } from "../ui/SearchableSelect";
import { buildHolidayOptions } from "./holidayOptions";
import { formatWeekLabel, otherMonthOfWeek, weeksOfMonth } from "./planningWeeks";
import { ActiveBadge, ChoiceButton, Group, Notes, ShiftChoices, WeekdayChoices, WishSection } from "./WishControls";
import {
  changeQuotaPeriod, describeWeekWish, EMPTY_WEEK, formatQuota, isEmptyWeek, monthLabel, summarizeWishes,
  type QuotaPeriod, type QuotaProgress, type QuotaType, type ShiftOption, type WishConflict, type WishRules, type WishValues,
} from "./wishModel";

export interface WishEditorProps {
  value: WishValues;
  onChange: (next: WishValues) => void;
  rules: WishRules;
  shiftOptions: ShiftOption[];
  colleagueOptions: Array<{ id: number; name: string }>;
  isGerman: boolean;
  conflicts?: WishConflict[];
  progress?: QuotaProgress[];
  specialRule?: string | null;
  blockedDaysEnabled?: boolean;
  colleaguesEnabled?: boolean;
  readOnly?: boolean;
  /** The administrator edits somebody else: exact numbers instead of levels, texts in the third person. */
  admin?: boolean;
  /** Further cards between the wishes and the summary (e.g. vacation wishes). */
  children?: ReactNode;
}

const NIGHT_LEVELS = [7, 14, 21] as const;
const WEEKEND_LEVELS = [1, 2, 3] as const;
const EMPTY_SHIFTS = { preferred_shifts: [], unwanted_shifts: [] };
const nearest = (value: number, levels: readonly number[]) => levels.reduce((best, level, index) => (Math.abs(level - value) < Math.abs(levels[best] - value) ? index : best), 0);

export function WishEditor({
  value, onChange, rules, shiftOptions, colleagueOptions, isGerman, conflicts = [], progress = [], specialRule = null,
  blockedDaysEnabled = true, colleaguesEnabled = true, readOnly = false, admin = false, children,
}: WishEditorProps) {
  const t = (de: string, en: string) => (isGerman ? de : en);
  const [month, setMonth] = useState(`${PLANNING_YEARS[0]}-01`);
  const [openWeeks, setOpenWeeks] = useState<string[]>([]);
  const year = Number(month.slice(0, 4));
  const months = useMemo(() => PLANNING_YEARS.flatMap((entry) => Array.from({ length: 12 }, (_, index) => `${entry}-${String(index + 1).padStart(2, "0")}`)), []);
  const holidays = useMemo(() => buildHolidayOptions(PLANNING_YEARS[0], isGerman), [isGerman]);
  const colleagueNames = useMemo(() => new Map(colleagueOptions.map((option) => [option.id, option.name])), [colleagueOptions]);
  const summary = useMemo(() => summarizeWishes(value, isGerman, colleagueNames), [value, isGerman, colleagueNames]);
  const set = (part: Partial<WishValues>) => onChange({ ...value, ...part });
  const notes = (test: (scope: string) => boolean) => conflicts.filter((entry) => test(entry.scope));
  const nightExcluded = value.unwanted_shifts.includes("N");
  const nightQuota = value.shift_quotas.night;
  const monthWish = value.monthly_preferences[month] || EMPTY_SHIFTS;
  const monthActive = monthWish.preferred_shifts.length > 0 || monthWish.unwanted_shifts.length > 0;

  const setWeek = (monday: string, next: typeof EMPTY_WEEK | null) => {
    const weeks = { ...value.week_preferences };
    if (!next || isEmptyWeek(next)) delete weeks[monday]; else weeks[monday] = next;
    set({ week_preferences: weeks });
  };
  const setMonthWish = (next: typeof monthWish | null) => {
    const all = { ...value.monthly_preferences };
    if (!next || (next.preferred_shifts.length === 0 && next.unwanted_shifts.length === 0)) delete all[month]; else all[month] = next;
    set({ monthly_preferences: all });
  };
  const levels = (current: number | null, numbers: readonly number[], unit: string, apply: (next: number | null) => void, max: number, disabled = false) => (
    <div className="flex flex-wrap items-center gap-2">
      <ChoiceButton selected={!current} disabled={disabled} onClick={() => apply(null)}>{t("Keine Begrenzung", "No limit")}</ChoiceButton>
      {numbers.map((number, index) => (
        <ChoiceButton key={number} selected={Boolean(current) && nearest(current as number, numbers) === index && (!admin || current === number)} disabled={disabled} onClick={() => apply(number)}>
          {[t("Niedrig", "Low"), t("Mittel", "Medium"), t("Hoch", "High")][index]} ({t("max.", "max.")} {number})
        </ChoiceButton>
      ))}
      {admin ? (
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("Genauer Wert", "Exact value")}
          <input type="number" min={1} max={max} value={current ?? ""} disabled={disabled} aria-label={unit}
            onChange={(event) => apply(event.target.value === "" ? null : Math.min(Math.max(Number.parseInt(event.target.value, 10) || 1, 1), max))}
            className="w-20 rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground disabled:opacity-60" />
        </label>
      ) : null}
    </div>
  );

  const quotaCard = (type: QuotaType) => {
    const quota = value.shift_quotas[type];
    const limits = rules.quotaLimits[type];
    const name = type === "night" ? t("Nachtschicht", "Night shift") : t("Spätschicht", "Late shift");
    const binding = type === "night" ? rules.nightQuotaBinding : rules.lateQuotaBinding;
    const apply = (next: typeof quota) => {
      const quotas = { ...value.shift_quotas };
      if (next) quotas[type] = next; else delete quotas[type];
      set({ shift_quotas: quotas });
    };
    const periods: Array<[QuotaPeriod | null, string]> = [[null, t("Keine Vorgabe", "No target")], ["month", t("Pro Monat", "Per month")], ["quarter", t("Pro Quartal", "Per quarter")]];
    const own = progress.filter((entry) => entry.type === type && quota && entry.period === quota.period && entry.target === quota.amount);
    return (
      <div key={type} role="group" aria-label={name} className="min-w-0 rounded-lg border border-border bg-background/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">{name}</h3>
          <ActiveBadge active={Boolean(quota)} isGerman={isGerman} />
        </div>
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
          {type === "night"
            ? t("Einheit: Nachtschichtwoche (Montag bis Sonntag). Mehr als zwei Nachtschichtwochen pro Monat sind nie möglich, auch nicht bei einem Quartalswunsch.", "Unit: night week (Monday to Sunday). More than two night weeks per month are never possible, not even with a quarterly wish.")
            : t("Einheit: Spätschichtwoche, das heißt eine Kalenderwoche, in der mindestens die Hälfte der Arbeitstage Spätschichten sind.", "Unit: late week, a calendar week in which at least half of the working days are late shifts.")}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {periods.map(([period, label]) => (
            <ChoiceButton key={label} label={`${name}: ${label}`} selected={(quota?.period || null) === period} onClick={() => apply(changeQuotaPeriod(quota, period, limits))}>{label}</ChoiceButton>
          ))}
        </div>
        {quota ? (
          <>
            <div className="mt-3 text-sm text-foreground">{quota.period === "month" ? t("Wochen pro Monat", "Weeks per month") : t("Wochen pro Quartal", "Weeks per quarter")}</div>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {Array.from({ length: limits[quota.period] + 1 }, (_, amount) => (
                <ChoiceButton key={amount} label={`${name}: ${amount}`} selected={quota.amount === amount} onClick={() => apply({ ...quota, amount })}>{amount}</ChoiceButton>
              ))}
            </div>
            <p className="mt-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm text-foreground">
              <strong className="font-semibold">{formatQuota(type, quota, isGerman)}</strong>
              <span className="mt-0.5 block text-[13px] text-muted-foreground">
                {binding
                  ? t("Diese Menge ist verbindlich, soweit gesetzliche und betriebliche Regeln sie zulassen.", "This amount is binding as far as legal and operational rules allow it.")
                  : t("Diese Menge ist ein Zielwert. Besetzung, Ruhezeiten und betriebliche Regeln gehen vor.", "This amount is a target. Staffing, rest times and operational rules come first.")}
                {quota.period === "quarter" ? ` ${t("Die Wochen werden möglichst gleichmäßig auf die drei Monate verteilt.", "The weeks are spread over the three months as evenly as possible.")}` : ""}
              </span>
            </p>
            {own.length > 0 ? (
              <div className="mt-3">
                <div className="text-[13px] font-medium text-foreground">{t("Im veröffentlichten Plan", "In the published plan")}</div>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {own.map((entry) => (
                    <li key={entry.key} className={`rounded-md border px-2 py-1 text-xs text-foreground ${!entry.complete ? "border-border bg-secondary" : entry.actual === entry.target ? "border-emerald-500/50 bg-emerald-500/10" : "border-amber-500/50 bg-amber-500/10"}`}>
                      {entry.period === "month" ? monthLabel(entry.key, isGerman) : entry.key.replace("-", " ")}: {entry.actual} {t("von", "of")} {entry.target}{entry.complete ? "" : ` (${t("Quartal noch nicht vollständig geplant", "quarter not fully planned yet")})`}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    );
  };

  const monthPicker = (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-label={t("Voriger Monat", "Previous month")} disabled={months.indexOf(month) <= 0} onClick={() => setMonth(months[months.indexOf(month) - 1])} className="rounded-lg border border-border bg-background p-2 text-foreground hover:border-primary/50 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
      <select aria-label={t("Monat der Wochenauswahl", "Month of the week selection")} value={month} onChange={(event) => setMonth(event.target.value)} className="min-w-44 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
        {months.map((entry) => <option key={entry} value={entry}>{monthLabel(entry, isGerman)}</option>)}
      </select>
      <button type="button" aria-label={t("Nächster Monat", "Next month")} disabled={months.indexOf(month) >= months.length - 1} onClick={() => setMonth(months[months.indexOf(month) + 1])} className="rounded-lg border border-border bg-background p-2 text-foreground hover:border-primary/50 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
    </div>
  );

  const disabledHint = (text: string) => <p className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] leading-5 text-foreground">{text}</p>;

  return (
    <div className="min-w-0 space-y-4">
      {specialRule ? (
        <div className="flex items-start gap-3 rounded-xl border border-primary/50 bg-primary/5 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 text-sm leading-6 text-foreground">
            <strong className="font-semibold">{t("Verbindliche Sonderregel", "Binding special rule")}</strong>
            <div>{specialRule}</div>
            <div className="text-muted-foreground">{t("Schichtwünsche können diese Regel nicht verändern.", "Shift wishes cannot change this rule.")}</div>
          </div>
        </div>
      ) : null}

      <fieldset disabled={readOnly} className="m-0 min-w-0 space-y-4 border-0 p-0">
        <WishSection number={1} isGerman={isGerman} active={summary[0].items.length > 0}
          title={t("Allgemeine Schichtpräferenzen", "General shift preferences")}
          description={t("Gelten das ganze Jahr. Ausnahmen für einzelne Monate und Wochen gehen vor.", "Apply all year. Exceptions for single months and weeks take precedence.")}>
          <Group title={t("Schichten", "Shifts")} hint={t("„Bevorzugt“ wird möglichst eingeplant. „Nicht“ schließt die Schicht aus.", "“Preferred” is planned whenever possible. “Not” excludes the shift.")}>
            <ShiftChoices wish={value} options={admin ? [...shiftOptions, ...(shiftOptions.some((option) => option.code === "COLO") ? [] : [{ code: "COLO", name: t("Colo-Aufgaben", "Colo duties") }])] : shiftOptions} onChange={onChange} isGerman={isGerman} context={t("Allgemein", "General")} />
          </Group>
            <Group title={t("Freie Wochentage", "Weekdays off")} hint={t("Tage, an denen keine Arbeit möglich ist.", "Days on which work is not possible.")}>
              {!blockedDaysEnabled ? disabledHint(t("Die Berücksichtigung dieser Tage ist derzeit vom Administrator abgeschaltet. Die Auswahl bleibt gespeichert.", "Considering these days is currently switched off by the administrator. The selection is kept.")) : null}
              <WeekdayChoices days={value.blocked_days} onChange={(blocked_days) => set({ blocked_days })} isGerman={isGerman} />
            </Group>
          <Group title={t("Feiertage, an denen keine Arbeit gewünscht ist", "Holidays without work")}>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-2">
              {holidays.map((holiday) => {
                const checked = value.preferred_holidays.includes(holiday.value);
                return (
                  <label key={holiday.value} className={`flex min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 ${checked ? "border-emerald-500/60 bg-emerald-500/10" : "border-border bg-background/60 hover:border-primary/50"}`}>
                    <input type="checkbox" checked={checked} className="mt-1 h-4 w-4 shrink-0"
                      onChange={() => set({ preferred_holidays: checked ? value.preferred_holidays.filter((entry) => entry !== holiday.value) : [...value.preferred_holidays, holiday.value] })} />
                    <span className="min-w-0 text-sm text-foreground">{holiday.label}
                      <span className="block text-xs text-muted-foreground" title={holiday.dates?.join(" · ")}>{holiday.scope}{holiday.dates ? ` · ${holiday.dates.length > 1 ? t("voraussichtlich ", "expected ") : ""}${holiday.dates[0]}` : ""}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </Group>
          <Group title={t("Wunschkollegen (höchstens vier)", "Preferred colleagues (at most four)")} hint={t("Die Planung versucht, euch in dieselbe Schicht zu legen, ohne andere Regeln zu verletzen.", "Planning tries to put you on the same shift without breaking other rules.")}>
            {!colleaguesEnabled ? disabledHint(t("Wunschkollegen sind derzeit vom Administrator abgeschaltet. Die Auswahl bleibt gespeichert.", "Preferred colleagues are currently switched off by the administrator. The selection is kept.")) : null}
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((slot) => {
                const selected = value.preferred_colleagues[slot];
                return (
                  <SearchableSelect key={slot} value={selected === undefined ? "" : String(selected)} disabled={readOnly || slot > value.preferred_colleagues.length}
                    onChange={(raw) => {
                      const id = Number.parseInt(raw, 10);
                      const next = value.preferred_colleagues.filter((_, index) => index !== slot);
                      if (Number.isInteger(id)) next.splice(Math.min(slot, next.length), 0, id);
                      set({ preferred_colleagues: next.slice(0, 4) });
                    }}
                    emptyLabel={t(`Person ${slot + 1} – keine`, `Person ${slot + 1} – none`)}
                    searchPlaceholder={t("Kollegen suchen…", "Search colleagues…")} noResultsLabel={t("Keine Treffer", "No matches")}
                    options={colleagueOptions.filter((option) => option.id === selected || !value.preferred_colleagues.includes(option.id)).map((option) => ({ value: String(option.id), label: option.name }))} />
                );
              })}
            </div>
          </Group>
          <Notes entries={notes((scope) => scope === "general")} />
        </WishSection>

        <WishSection number={2} isGerman={isGerman} active={summary[1].items.length > 0}
          title={t("Monatliche und quartalsweise Schichtwünsche", "Monthly and quarterly shift wishes")}
          description={t("Gewünschte Anzahl an Nacht- und Spätschichtwochen. Je Schichtart gilt entweder ein Monats- oder ein Quartalswunsch.", "Wanted number of night and late weeks. Each shift type has either a monthly or a quarterly wish.")}>
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">{(["night", "late"] as QuotaType[]).map(quotaCard)}</div>
          <Group title={t("Obergrenze für Nachtschichten pro Monat", "Upper limit of night shifts per month")}
            hint={nightQuota
              ? t("Wird durch den Mengenwunsch oben ersetzt, solange dieser aktiv ist.", "Replaced by the amount above while it is active.")
              : t("Einfache Begrenzung ohne Zielwert. Gezählt werden einzelne Nächte.", "Simple limit without a target. Single nights are counted.")}>
            {levels(value.max_nights_per_month, NIGHT_LEVELS, t("Nachtschichten pro Monat", "Night shifts per month"), (max_nights_per_month) => set({ max_nights_per_month }), 21, nightExcluded || Boolean(nightQuota))}
          </Group>
          <Notes entries={notes((scope) => scope === "quota")} />
        </WishSection>

        <WishSection number={3} isGerman={isGerman} active={summary[2].items.length > 0}
          title={t("Wochenendpräferenzen", "Weekend preferences")}
          description={t("Regeln für den Fall, dass ein Wochenenddienst nötig ist. Sie führen nicht zu zusätzlichen Wochenenddiensten.", "Rules in case a weekend duty is needed. They never create additional weekend duties.")}>
          <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${value.weekend_late_preferred ? "border-emerald-500/60 bg-emerald-500/10" : "border-border bg-background/60 hover:border-primary/50"}`}>
            <input type="checkbox" role="switch" checked={value.weekend_late_preferred} onChange={(event) => set({ weekend_late_preferred: event.target.checked })} className="mt-1 h-4 w-4 shrink-0" />
            <span className="min-w-0 text-sm text-foreground">
              <strong className="font-semibold">{t("Wenn ich am Wochenende eingeplant werde, bevorzuge ich die Spätschicht.", "If I am scheduled on a weekend, I prefer the late shift.")}</strong>
              <span className="mt-0.5 block text-[13px] leading-5 text-muted-foreground">
                {t("Unabhängig von der allgemeinen Spätschichtpräferenz.", "Independent of the general late-shift preference.")}{" "}
                {rules.weekendLateCountsToQuota
                  ? t("Spätschichten am Wochenende zählen zum Spätschichtwunsch (Einstellung des Administrators).", "Late shifts on weekends count towards the late-shift wish (administrator setting).")
                  : t("Wochen mit Spätdienst am Wochenende zählen nicht zum Spätschichtwunsch (Einstellung des Administrators).", "Weeks with late duty on the weekend do not count towards the late-shift wish (administrator setting).")}
              </span>
            </span>
          </label>
          <Group title={t("Höchstzahl an Wochenenden pro Monat", "Maximum number of weekends per month")}
            hint={`${t("Ein Wochenende zählt einmal, sobald am Samstag oder Sonntag gearbeitet wird.", "A weekend counts once as soon as there is work on Saturday or Sunday.")}${rules.maxWeekendsPerMonth ? ` ${t(`Betrieblich gelten höchstens ${rules.maxWeekendsPerMonth}.`, `The company limit is ${rules.maxWeekendsPerMonth}.`)}` : ""}`}>
            {levels(value.max_weekends_per_month, WEEKEND_LEVELS, t("Wochenenden pro Monat", "Weekends per month"), (max_weekends_per_month) => set({ max_weekends_per_month }), 3)}
          </Group>
          <Notes entries={notes((scope) => scope === "weekend")} />
        </WishSection>

        <WishSection number={4} isGerman={isGerman} active={summary[3].items.length > 0}
          title={t("Monatliche Ausnahmeregelungen", "Monthly exceptions")}
          description={t("Eine Auswahl ersetzt in diesem Monat die allgemeinen Schichtpräferenzen. Monate ohne Auswahl folgen den allgemeinen Wünschen.", "A selection replaces the general shift preferences in that month. Months without a selection follow the general wishes.")}>
          {PLANNING_YEARS.length > 1 ? (
            <div className="flex flex-wrap gap-2">{PLANNING_YEARS.map((entry) => <ChoiceButton key={entry} selected={entry === year} onClick={() => setMonth(`${entry}-${month.slice(5)}`)}>{entry}</ChoiceButton>)}</div>
          ) : null}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
            {months.filter((entry) => entry.startsWith(String(year))).map((entry) => {
              const wish = value.monthly_preferences[entry];
              const active = Boolean(wish && (wish.preferred_shifts.length || wish.unwanted_shifts.length));
              return (
                <ChoiceButton key={entry} selected={entry === month} onClick={() => setMonth(entry)} label={`${monthLabel(entry, isGerman)}${active ? t(", Ausnahme aktiv", ", exception active") : ""}`}>
                  <span className="inline-flex items-center gap-1.5">{active ? <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" /> : null}{monthLabel(entry, isGerman).split(" ")[0]}</span>
                </ChoiceButton>
              );
            })}
          </div>
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">{t("Schichten im", "Shifts in")} {monthLabel(month, isGerman)}</h3>
              {monthActive ? <button type="button" onClick={() => setMonthWish(null)} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-sm text-foreground hover:border-red-500/60"><Trash2 className="h-4 w-4" />{t("Monatsausnahme entfernen", "Remove month exception")}</button> : null}
            </div>
            <ShiftChoices wish={monthWish} options={shiftOptions} onChange={setMonthWish} isGerman={isGerman} context={monthLabel(month, isGerman)} />
          </div>
          <Notes entries={notes((scope) => scope.startsWith("month:"))} />
        </WishSection>

        <WishSection number={5} isGerman={isGerman} active={summary[4].items.length > 0}
          title={t("Wochenbezogene Ausnahmeregelungen", "Weekly exceptions")}
          description={`${t("Jede Woche kann eigene Regeln haben. Sie gehen den Monats- und den allgemeinen Wünschen vor, nicht aber gesetzlichen und betrieblichen Regeln.", "Each week can have its own rules. They take precedence over monthly and general wishes, but not over legal and operational rules.")} ${rules.weekExceptionBinding ? "" : t("Der Administrator wertet sie derzeit als bevorzugt, nicht als verbindlich.", "The administrator currently treats them as preferred, not as binding.")}`}>
          {monthPicker}
          <ul className="space-y-2">
            {weeksOfMonth(month).map((monday) => {
              const week = value.week_preferences[monday] || EMPTY_WEEK;
              const active = !isEmptyWeek(week);
              const open = openWeeks.includes(monday);
              const other = otherMonthOfWeek(monday, month);
              const label = formatWeekLabel(monday, isGerman);
              const own = notes((scope) => scope === `week:${monday}`);
              return (
                <li key={monday} className={`min-w-0 rounded-lg border ${active ? "border-emerald-500/50" : "border-border"} bg-background/60`}>
                  <div className="flex flex-wrap items-center gap-2 p-3">
                    <button type="button" aria-expanded={open} aria-label={`${label} ${t("bearbeiten", "edit")}`} onClick={() => setOpenWeeks((current) => (open ? current.filter((entry) => entry !== monday) : [...current, monday]))} className="flex min-w-0 flex-1 basis-60 items-start gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "" : "-rotate-90"}`} />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-foreground">{label}</span>
                        <span className="block text-[13px] leading-5 text-muted-foreground">
                          {active ? describeWeekWish(week, isGerman) : t("Keine Ausnahme", "No exception")}
                          {other ? ` · ${t("gilt gemeinsam mit", "shared with")} ${monthLabel(other, isGerman)}` : ""}
                        </span>
                      </span>
                    </button>
                    {active ? <button type="button" onClick={() => setWeek(monday, null)} aria-label={`${label} ${t("entfernen", "remove")}`} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-sm text-foreground hover:border-red-500/60"><Trash2 className="h-4 w-4" />{t("Entfernen", "Remove")}</button> : null}
                    <ActiveBadge active={active} isGerman={isGerman} />
                  </div>
                  {open ? (
                    <div className="space-y-4 border-t border-border p-3">
                      <ShiftChoices wish={week} options={shiftOptions} onChange={(next) => setWeek(monday, next)} isGerman={isGerman} context={label} />
                      <div className="grid gap-4 lg:grid-cols-2">
                        <Group title={t("Freie Tage in dieser Woche", "Days off in this week")}><WeekdayChoices days={week.blocked_days} onChange={(blocked_days) => setWeek(monday, { ...week, blocked_days })} isGerman={isGerman} /></Group>
                        <Group title={t("Wochenende", "Weekend")}>
                          <div className="flex flex-wrap gap-2">
                            <ChoiceButton selected={!week.weekend} onClick={() => setWeek(monday, { ...week, weekend: null })}>{t("Keine Angabe", "Not set")}</ChoiceButton>
                            <ChoiceButton tone="good" selected={week.weekend === "prefer"} onClick={() => setWeek(monday, { ...week, weekend: "prefer" })}>{t("Wochenenddienst bevorzugen", "Prefer weekend duty")}</ChoiceButton>
                            <ChoiceButton tone="bad" selected={week.weekend === "avoid"} onClick={() => setWeek(monday, { ...week, weekend: "avoid" })}>{t("Wochenenddienst vermeiden", "Avoid weekend duty")}</ChoiceButton>
                          </div>
                        </Group>
                      </div>
                    </div>
                  ) : null}
                  {own.length > 0 ? <div className="border-t border-border p-3"><Notes entries={own} /></div> : null}
                </li>
              );
            })}
          </ul>
          <Notes entries={notes((scope) => scope === "week")} />
        </WishSection>
      </fieldset>

      {children}

      <WishSection number={6} isGerman={isGerman} active={summary.some((group) => group.items.length > 0)}
        title={t("Zusammenfassung der aktiven Wünsche", "Summary of the active wishes")}
        description={t("Reihenfolge der Geltung: Woche vor Monat vor allgemeinem Wunsch. Gesetzliche, betriebliche und administrative Regeln gehen immer vor.", "Order of precedence: week before month before general wish. Legal, operational and administrative rules always come first.")}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4">
          {summary.map((group) => (
            <div key={group.title} className="min-w-0 rounded-lg border border-border bg-background/60 p-3">
              <h3 className="text-sm font-semibold text-foreground">{group.title}</h3>
              {group.items.length === 0
                ? <p className="mt-1 text-sm text-muted-foreground">{t("Keine Wünsche", "No wishes")}</p>
                : <ul className="mt-1 space-y-1 text-sm leading-5 text-foreground">{group.items.map((item) => <li key={item} className="break-words">{item}</li>)}</ul>}
            </div>
          ))}
        </div>
        {conflicts.length > 0 ? (
          <Group title={t("Widersprüche und Hinweise", "Contradictions and hints")} hint={t("Widersprüche verhindern das Speichern nicht. Hier steht, welche Angabe gilt.", "Contradictions do not prevent saving. This list says which entry applies.")}>
            <Notes entries={[...conflicts].sort((left, right) => Number(left.level === "info") - Number(right.level === "info"))} />
          </Group>
        ) : <p className="text-sm text-muted-foreground">{t("Keine Widersprüche gefunden.", "No contradictions found.")}</p>}
      </WishSection>
    </div>
  );
}

export default WishEditor;
