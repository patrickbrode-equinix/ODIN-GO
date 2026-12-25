/* The change log stores technical keys. This says in plain words what was changed. */

const WORDS: Record<string, [string, string]> = {
  active_shift_modes: ["Aktive Schichtarten", "Active shift types"],
  colo_enabled: ["Colo-Einsätze ein- oder ausgeschaltet", "Colo duties switched on or off"],
  colo_night_staff: ["Colo: Personen in der Nacht", "Colo: people at night"],
  colo_pool: ["Colo: beteiligte Personen", "Colo: people involved"],
  colo_pool_rules: ["Colo: Regeln für einzelne Personen", "Colo: rules for single people"],
  colo_requirements: ["Colo: Bedarf", "Colo: demand"],
  colo_weekday_preparation_staff: ["Colo: Vorbereitung unter der Woche", "Colo: preparation on weekdays"],
  colo_weekend_day_staff: ["Colo: Personen am Wochenende (Tag)", "Colo: people at the weekend (day)"],
  colo_weekend_installation_staff: ["Colo: Installation am Wochenende", "Colo: installation at the weekend"],
  dbs_double_weeks: ["DBS: Doppelwochen", "DBS: double weeks"],
  dbs_enabled: ["DBS ein- oder ausgeschaltet", "DBS switched on or off"],
  dbs_fill_gaps: ["DBS: Lücken auffüllen", "DBS: fill gaps"],
  dbs_free_days_after_block: ["DBS: freie Tage danach", "DBS: free days afterwards"],
  dbs_shift_code: ["DBS: Schichtart", "DBS: shift type"],
  dbs_weekdays: ["DBS: Wochentage", "DBS: weekdays"],
  dispatcher_enabled: ["Dispatcher ein- oder ausgeschaltet", "Dispatcher switched on or off"],
  dispatcher_pool: ["Dispatcher: beteiligte Personen", "Dispatcher: people involved"],
  holiday_staffing_limits: ["Besetzung an Feiertagen", "Staffing on public holidays"],
  inexperienced_employees: ["Neue Mitarbeitende", "New employees"],
  late_overflow_thu_fri: ["Zusätzliche Spätschichten am Donnerstag und Freitag", "Additional late shifts on Thursday and Friday"],
  max_overtime_hours: ["Höchstzahl an Überstunden", "Maximum overtime"],
  min_weekend_gap_weeks: ["Mindestabstand zwischen Wochenenddiensten", "Minimum gap between weekend duties"],
  overtime_unlimited: ["Unbegrenzte Überstunden", "Unlimited overtime"],
  plan_notifications_enabled: ["Mitteilungen bei Planänderungen", "Notifications about plan changes"],
  plan_notify_admin_user_ids: ["Wer Mitteilungen zu Planänderungen erhält", "Who is notified about plan changes"],
  ramadan_late_enabled: ["Spätschichten im Ramadan ein- oder ausgeschaltet", "Late shifts during Ramadan switched on or off"],
  ramadan_late_extra: ["Zusätzliche Spätschichten im Ramadan", "Additional late shifts during Ramadan"],
  skills_enabled: ["Kompetenzen bei der Planung", "Skills in planning"],
  variety_priority: ["Abwechslung bei den Schichten", "Variety of shifts"],
  "optimization.weights": ["Gewichtungen der Planung", "Weights of the planning"],
  "optimization.limits": ["Allgemeine Grenzwerte", "General limits"],
  "optimization.weekend": ["Verteilung der Wochenenden", "Distribution of weekends"],
  "optimization.wishes": ["Regeln für Schichtwünsche", "Rules for shift wishes"],
  "optimization.blocks": ["Regeln für Schichtblöcke", "Rules for shift blocks"],
  "optimization.enabled": ["Optimierung ein- oder ausgeschaltet", "Optimisation switched on or off"],
  "optimization.generator": ["Stunden und Lücken im Plan", "Hours and gaps in the plan"],
  "optimization.hints": ["Hinweise im Entwurf", "Hints in the draft"],
  "optimization.holidays": ["Planung an Feiertagen", "Planning on public holidays"],
  overtime_mode: ["Umgang mit der Überstundengrenze", "Handling of the overtime limit"],
  max_daily_hours: ["Höchstens Stunden pro Tag", "Maximum hours per day"],
  max_weekly_hours: ["Höchstens Stunden pro Woche", "Maximum hours per week"],
  daily_mode: ["Umgang mit der Tagesgrenze", "Handling of the daily limit"],
  weekly_mode: ["Umgang mit der Wochengrenze", "Handling of the weekly limit"],
  issue_panel_enabled: ["Übersicht der Planungsprobleme", "Overview of planning problems"],
  issue_show_solutions: ["Lösungsvorschläge bei Planungsproblemen", "Suggested solutions for planning problems"],
  issue_priority_mode: ["Reihenfolge der Planungsprobleme", "Order of planning problems"],
  admin_flags_enabled: ["Markierungen der Verwaltung", "Management flags"],
  dbs_required_staff: ["DBS: benötigte Personen", "DBS: people needed"],
};

const WISHES: Record<string, [string, string]> = {
  shift_quotas: ["Anzahl der Spät- und Nachtschichten", "number of late and night shifts"],
  week_preferences: ["Ausnahmen für einzelne Wochen", "exceptions for single weeks"],
  weekend_late_preferred: ["Spätschicht am Wochenende", "late shift at the weekend"],
  preferred_shifts: ["gewünschte Schichten", "preferred shifts"],
  unwanted_shifts: ["unerwünschte Schichten", "unwanted shifts"],
  preferred_holidays: ["gewünschte freie Feiertage", "preferred holidays off"],
  preferred_days: ["bevorzugte Tage", "preferred days"],
  blocked_days: ["gesperrte Tage", "blocked days"],
  preferred_colleagues: ["bevorzugte Kolleginnen und Kollegen", "preferred colleagues"],
  avoid_colleagues: ["ungern gemeinsam eingeplant mit", "prefers not to work with"],
  max_nights_per_month: ["Höchstzahl der Nächte im Monat", "maximum nights per month"],
  max_weekends_per_month: ["Höchstzahl der Wochenenden im Monat", "maximum weekends per month"],
  workload_preference: ["gewünschte Auslastung", "preferred workload"],
  night_model: ["Art der Nachtschichten", "kind of night shifts"],
  monthly_preferences: ["Ausnahmen für einzelne Monate", "exceptions for single months"],
};

const STRENGTHS: Record<string, [string, string]> = {
  unwanted_shifts: WISHES.unwanted_shifts,
  preferred_shifts: WISHES.preferred_shifts,
  holidays: WISHES.preferred_holidays,
  blocked_days: WISHES.blocked_days,
  max_nights: ["Höchstzahl der Nächte", "maximum nights"],
  max_weekends: ["Höchstzahl der Wochenenden", "maximum weekends"],
  colleagues: ["Kolleginnen und Kollegen", "colleagues"],
};

const readable = (value: string) => { const text = value.replace(/[_.]+/g, " ").trim(); return text ? text[0].toUpperCase() + text.slice(1) : value; };

/** `nameOf` turns a user id into a name; unknown ids are described neutrally. */
export function describeAudit(entry: { domain?: string | null; setting_key?: string | null }, german: boolean, nameOf: (id: number) => string | undefined = () => undefined): string {
  const pick = (words: [string, string]) => words[german ? 0 : 1];
  const key = String(entry.setting_key || "").replace(/^shiftplan\./, "");
  const person = (id: string) => nameOf(Number(id)) || (german ? "einer Person" : "a person");

  const wish = /^user:(\d+)\.(.+)$/.exec(key);
  if (wish) return `${german ? "Schichtwünsche von" : "Shift wishes of"} ${person(wish[1])}: ${WISHES[wish[2]] ? pick(WISHES[wish[2]]) : readable(wish[2])}`;
  const limits = /^employee_limits:(\d+)$/.exec(key);
  if (limits) return `${german ? "Eigene Grenzwerte von" : "Own limits of"} ${person(limits[1])}`;
  if (/^special_rule:\d+$/.test(key)) return german ? "Sonderregel für eine Person" : "Special rule for a person";
  const draft = /^draft:(\d+)\.activate$/.exec(key);
  if (draft) return german ? `Entwurf ${draft[1]} aktiviert, obwohl verbindliche Vorgaben offen waren` : `Draft ${draft[1]} activated although binding requirements were open`;
  const strength = /^pref_strength\.(.+)$/.exec(key);
  if (strength) return `${german ? "Verbindlichkeit der Wünsche" : "Strength of wishes"}: ${STRENGTHS[strength[1]] ? pick(STRENGTHS[strength[1]]) : readable(strength[1])}`;
  return WORDS[key] ? pick(WORDS[key]) : readable(key);
}
