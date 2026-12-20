/* ================================================ */
/* Employee Preferences – Mitarbeiterwünsche        */
/* Full self-service preference management          */
/* ================================================ */

import { useEffect, useState, useCallback } from 'react';
import { api } from '../../api/api';
import { EnterpriseCard } from '../layout/EnterpriseLayout';
import { useLanguage, getLanguageLocale } from '../../context/LanguageContext';

import { getHessenHolidayMap } from '../../utils/deHolidays';
import { VacationWishes } from './VacationWishes';
import { PLANNING_YEARS } from '../../api/planningPeriods';
import { SearchableSelect } from '../ui/SearchableSelect';
import { FieldHelp } from '../ui/FieldHelp';
import {
  Heart, Moon, Sun, CalendarDays,
  HelpCircle, Save, CheckCircle2, AlertTriangle,
} from 'lucide-react';

const COPY = {
  de: {
    help: 'Hilfe',
    saved: 'Wünsche gespeichert',
    saveFailed: 'Fehler beim Speichern',
    preferredShifts: 'Bevorzugte Schichten',
    preferredShiftsHelp: 'Wähle die Schichten, die du bevorzugst. Bei aktivierter Wunschberücksichtigung plant ODIN dich ausschließlich in diesen Schichten. Ohne Auswahl bleiben alle nicht ausgeschlossenen Schichten möglich. COLO gilt für Werktags-Vorbereitung (Früh), Nacht-Colo und Wochenend-Einsätze (Früh) innerhalb des administrativ gepflegten Kompetenzpools.',
    unwantedShifts: 'Unerwünschte Schichten',
    unwantedShiftsHelp: 'Eine ausgewählte Schicht ist ein absolutes Tabu. Die automatische Planung darf dich dafür niemals einteilen. COLO schließt dich von automatisch geplanten Colo-Aufgaben aus.',
    monthlyTitle: 'Zeitlich begrenzte Schichtwünsche',
    monthlyHelp: 'Lege für einen bestimmten Monat eigene Wünsche fest. Sobald du in einem Monat etwas auswählst, ersetzt diese Auswahl dort die allgemeinen Wünsche vollständig (bevorzugt und unerwünscht). Monate ohne Auswahl folgen den allgemeinen Wünschen.',
    year: 'Jahr',
    month: 'Monat',
    wholeYearHint: 'Die bisherigen Schichtwünsche gelten als Ganzjahreswunsch.',
    holidays: 'Feiertage, an denen du nicht arbeiten möchtest',
    holidaysHelp: 'Wähle Feiertage aus, an denen du nicht eingeplant werden möchtest. Bei aktivierter Wunschberücksichtigung bleiben diese Feiertage frei.',
    nightsLoad: 'Schichten und Wochenenden',
    nightsLoadHelp: 'Wähle dein Nachtmodell. Eine abgewählte Nachtschicht bleibt ein absolutes Tabu und wird unabhängig vom Modell niemals geplant.',
    nightModel: 'Nachtschicht-Modell',
    sevenDayNight: '7 Tage am Stück',
    shortNight: 'Kurze Nachtblöcke',
    sevenDayNightInfo: 'Ein Block umfasst sieben aufeinanderfolgende Nachtschichten. Dieses Modell bündelt die Nächte in einer vollen Woche.',
    shortNightInfo: 'Ein Block umfasst zwei bis drei aufeinanderfolgende Nachtschichten. Nach jedem Block plant ODIN die hinterlegten Erholungstage.',
    nightBlockDefinition: 'Ein Nachtblock ist eine zusammenhängende Periode von Nachtschichten, nicht nur eine einzelne Nachtschicht. Bei kurzen Blöcken können daher pro Monat mehr Blöcke gewählt werden als beim 7-Tage-Modell.',
    nightHealthInfo: 'Arbeitsmedizinischer Hinweis: Kürzere Nachtfolgen begrenzen die Ansammlung von Schlafdefizit. Die BAuA empfiehlt möglichst wenige, in der Regel höchstens drei aufeinanderfolgende Nachtschichten sowie ausreichende Erholung danach.',
    nightModelDisabled: 'Nachtschicht ist als unerwünscht markiert. Das Nachtmodell wird nicht für die Planung verwendet.',
    maxNights: 'Häufigkeit von Nachtblöcken',
    maxWeekends: 'Häufigkeit von Wochenenddiensten',
    weekendDefinition: 'Ein Wochenende zählt einmal, sobald du am Samstag oder Sonntag eingeplant bist. Arbeit an beiden Tagen bleibt ein Wochenendblock.',
    low: 'Niedrig', medium: 'Mittel', high: 'Hoch', noLimit: 'Keine persönliche Begrenzung',
    weekDays: 'Tage, an denen du nicht arbeiten kannst',
    weekDaysHelp: 'Ausgewählte Wochentage sind verbindlich gesperrt. Die automatische Planung darf dich an diesen Tagen niemals einteilen.',
    weekDayLegend: 'Ausgewählte Tage sind ein absolutes Tabu für die Planung.',
    monthsWithPreferences: 'Monate mit Auswahl',
    noMonthSelections: 'Noch keine Monatsauswahl gespeichert.',
    saving: 'Wird gespeichert...',
    savePreferences: 'Wünsche speichern',
    rules: 'Meine Regeln', rulesHelp: 'Regeln gelten ausschließlich für deine eigene Planung und beeinflussen keine anderen Mitarbeiter.', addRule: 'Regel hinzufügen', removeRules: 'Eigene Regeln entfernen',
  },
  en: {
    help: 'Help',
    saved: 'Preferences saved',
    saveFailed: 'Failed to save',
    preferredShifts: 'Preferred shifts',
    preferredShiftsHelp: 'Choose the shifts you prefer. When employee wishes are enabled, ODIN assigns you only to these shifts. Without a selection, all shifts that are not excluded remain eligible. COLO covers weekday preparation (early), night Colo and weekend work (early) within the administrator-managed competence pool.',
    unwantedShifts: 'Unwanted shifts',
    unwantedShiftsHelp: 'A selected shift is an absolute exclusion. Automatic planning must never assign you to it. COLO excludes you from automatically planned Colo duties.',
    monthlyTitle: 'Time-limited shift wishes',
    monthlyHelp: 'Set dedicated wishes for one month. As soon as you select something in a month, that selection completely replaces the general wishes there (preferred and unwanted). Months without a selection follow the general wishes.',
    year: 'Year',
    month: 'Month',
    wholeYearHint: 'The existing shift wishes apply as a whole-year preference.',
    holidays: 'Holidays you do not want to work',
    holidaysHelp: 'Choose holidays on which you do not want to be scheduled. These holidays remain free when employee wishes are enabled.',
    nightsLoad: 'Shifts and weekends',
    nightsLoadHelp: 'Choose your night model. An unwanted night shift remains an absolute exclusion and is never planned regardless of the model.',
    nightModel: 'Night-shift model',
    sevenDayNight: '7 consecutive days',
    shortNight: 'Short night blocks',
    sevenDayNightInfo: 'One block contains seven consecutive night shifts. This model groups nights into one full week.',
    shortNightInfo: 'One block contains two to three consecutive night shifts. ODIN schedules the configured recovery days after each block.',
    nightBlockDefinition: 'A night block is a continuous period of night shifts, not just one individual night shift. Short blocks can therefore be selected more often per month than seven-day blocks.',
    nightHealthInfo: 'Occupational-health note: Shorter night sequences limit the accumulation of sleep deficit. BAuA recommends as few consecutive night shifts as possible, generally no more than three, followed by adequate recovery.',
    nightModelDisabled: 'Night shift is marked as unwanted. The night model is not used for planning.',
    maxNights: 'Night-block frequency',
    maxWeekends: 'Weekend-duty frequency',
    weekendDefinition: 'A weekend counts once when you are scheduled on Saturday or Sunday. Working both days remains one weekend block.',
    low: 'Low', medium: 'Medium', high: 'High', noLimit: 'No personal limit',
    weekDays: 'Days you cannot work',
    weekDaysHelp: 'Selected weekdays are binding exclusions. Automatic planning must never assign you on those days.',
    weekDayLegend: 'Selected days are absolute exclusions for planning.',
    monthsWithPreferences: 'Months with selections',
    noMonthSelections: 'No monthly selections saved yet.',
    saving: 'Saving...',
    savePreferences: 'Save preferences',
    rules: 'My rules', rulesHelp: 'Rules apply only to your own plan and never change other employees.', addRule: 'Add rule', removeRules: 'Remove my rules',
  },
} as const;

function HelpTip({ text }: { text: string }) {
  const { language } = useLanguage();
  const copy = COPY[language as keyof typeof COPY] || COPY.en;
  const [show, setShow] = useState(false);
  return (
    <span className="relative inline-flex ml-1">
      <button type="button" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}
        className="text-muted-foreground hover:text-blue-400 transition" aria-label={copy.help}>
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {show && (
        <div className="absolute left-6 top-0 z-50 w-56 p-2.5 text-xs leading-relaxed rounded-lg border border-blue-500/30 bg-[#0a0f1e]/95 text-muted-foreground shadow-xl">
          {text}
        </div>
      )}
    </span>
  );
}

interface Preferences {
  preferred_shifts: string[];
  unwanted_shifts: string[];
  monthly_preferences: Record<string, { preferred_shifts: string[]; unwanted_shifts: string[] }>;
  preferred_holidays: string[];
  max_nights_per_month: number | null;
  night_model: 'SEVEN_DAY' | 'SHORT';
  max_weekends_per_month: number | null;
  preferred_days: number[];
  blocked_days: number[];
  preferred_colleagues: number[];
}

const SHIFT_CODES = ['E1', 'E2', 'L1', 'L2', 'N'];
// Legacy half-shift definitions are planning-only and must never be selectable
// as an employee preference.
// NK / NS are the short night: the admin chooses the night model (7 nights or short) separately, so it is no shift wish.
const EMPLOYEE_PREFERENCE_EXCLUDED_CODES = new Set(['DBS', 'E1SA', 'E1WE', 'E2SA', 'E2WE', 'L1WE', 'NK', 'NS', 'HE1', 'HE2', 'HL1', 'HL2']);
const SHIFT_LABELS_DE: Record<string, string> = { E1: 'Frühschicht 1', E2: 'Frühschicht 2', L1: 'Spätschicht 1', L2: 'Spätschicht 2', N: 'Nachtschicht' };
const SHIFT_LABELS_EN: Record<string, string> = { E1: 'Early shift 1', E2: 'Early shift 2', L1: 'Late shift 1', L2: 'Late shift 2', N: 'Night shift' };
const DAY_LABELS_DE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const DAY_LABELS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HOLIDAY_OPTIONS_DE = [
  { value: 'Neujahr', label: 'Neujahr', scope: 'Bundesweit' },
  { value: 'Karfreitag', label: 'Karfreitag', scope: 'Bundesweit' },
  { value: 'Ostermontag', label: 'Ostermontag', scope: 'Bundesweit' },
  { value: 'Tag der Arbeit', label: 'Tag der Arbeit', scope: 'Bundesweit' },
  { value: 'Christi Himmelfahrt', label: 'Christi Himmelfahrt', scope: 'Bundesweit' },
  { value: 'Pfingstmontag', label: 'Pfingstmontag', scope: 'Bundesweit' },
  { value: 'Tag der Deutschen Einheit', label: 'Tag der Deutschen Einheit', scope: 'Bundesweit' },
  { value: 'Heiligabend', label: 'Heiligabend (24.12.)', scope: 'Betrieblich' },
  { value: '1. Weihnachtstag', label: '1. Weihnachtstag', scope: 'Bundesweit' },
  { value: '2. Weihnachtstag', label: '2. Weihnachtstag', scope: 'Bundesweit' },
  { value: 'Silvester', label: 'Silvester (31.12.)', scope: 'Betrieblich' },
  { value: 'Fronleichnam', label: 'Fronleichnam', scope: 'Hessen' },
] as const;
const HOLIDAY_OPTIONS_EN = [
  { value: 'Neujahr', label: "New Year's Day", scope: 'Nationwide' },
  { value: 'Karfreitag', label: 'Good Friday', scope: 'Nationwide' },
  { value: 'Ostermontag', label: 'Easter Monday', scope: 'Nationwide' },
  { value: 'Tag der Arbeit', label: 'Labour Day', scope: 'Nationwide' },
  { value: 'Christi Himmelfahrt', label: 'Ascension Day', scope: 'Nationwide' },
  { value: 'Pfingstmontag', label: 'Whit Monday', scope: 'Nationwide' },
  { value: 'Tag der Deutschen Einheit', label: 'German Unity Day', scope: 'Nationwide' },
  { value: 'Heiligabend', label: 'Christmas Eve (24 Dec)', scope: 'Company' },
  { value: '1. Weihnachtstag', label: 'Christmas Day', scope: 'Nationwide' },
  { value: '2. Weihnachtstag', label: 'Boxing Day', scope: 'Nationwide' },
  { value: 'Silvester', label: "New Year's Eve (31 Dec)", scope: 'Company' },
  { value: 'Fronleichnam', label: 'Corpus Christi', scope: 'Hesse' },
] as const;

const ISLAMIC_HOLIDAY_OPTIONS_DE = [
  { value: 'Eid al-Fitr', label: 'Eid al-Fitr (Zuckerfest)', scope: 'Islamisch', futureDates: ['10.03.2027', '27.02.2028', '15.02.2029', '05.02.2030', '25.01.2031'] },
  { value: 'Eid al-Adha', label: 'Eid al-Adha (Opferfest)', scope: 'Islamisch', futureDates: ['17.05.2027', '05.05.2028', '24.04.2029', '14.04.2030', '03.04.2031'] },
  { value: 'Islamisches Neujahr', label: 'Islamisches Neujahr', scope: 'Islamisch', futureDates: ['07.06.2027', '26.05.2028', '15.05.2029', '05.05.2030', '24.04.2031'] },
  { value: 'Aschura', label: 'Aschura', scope: 'Islamisch', futureDates: ['15.06.2027', '03.06.2028', '24.05.2029', '13.05.2030', '03.05.2031'] },
  { value: 'Mawlid', label: 'Mawlid (Geburtstag des Propheten)', scope: 'Islamisch', futureDates: ['14.08.2027', '03.08.2028', '24.07.2029', '14.07.2030', '03.07.2031'] },
] as const;
const ISLAMIC_HOLIDAY_OPTIONS_EN = ISLAMIC_HOLIDAY_OPTIONS_DE.map((holiday) => ({
  ...holiday,
  label: ({
    'Eid al-Fitr': 'Eid al-Fitr',
    'Eid al-Adha': 'Eid al-Adha',
    'Islamisches Neujahr': 'Islamic New Year',
    Aschura: 'Ashura',
    Mawlid: 'Mawlid',
  } as Record<string, string>)[holiday.value] || holiday.label,
}));

const HOLIDAY_DATE_NAMES: Record<string, string> = {
  Neujahr: 'Neujahr',
  Karfreitag: 'Karfreitag',
  Ostermontag: 'Ostermontag',
  'Tag der Arbeit': 'Tag der Arbeit',
  'Christi Himmelfahrt': 'Christi Himmelfahrt',
  Pfingstmontag: 'Pfingstmontag',
  'Tag der Deutschen Einheit': 'Tag der Deutschen Einheit',
  '1. Weihnachtstag': '1. Weihnachtstag',
  '2. Weihnachtstag': '2. Weihnachtstag',
  Heiligabend: 'Heiligabend',
  Silvester: 'Silvester',
  Fronleichnam: 'Fronleichnam',
};

const DEFAULTS: Preferences = {
  preferred_shifts: [], unwanted_shifts: [], preferred_holidays: [], max_nights_per_month: null, night_model: 'SEVEN_DAY',
  monthly_preferences: {},
  preferred_days: [], blocked_days: [],
  max_weekends_per_month: null,
  preferred_colleagues: [],
};

function applyEmployeeSelectableShiftDefinitions(
  definitions: any[],
  setOptions: (codes: string[]) => void,
  setNames: (names: Record<string, string>) => void,
) {
  const selectableDefinitions = definitions.filter((definition: any) => {
    const code = String(definition?.code || '').trim().toUpperCase();
    const duration = Number(definition?.duration_hours);
    const isHalfShift = EMPLOYEE_PREFERENCE_EXCLUDED_CODES.has(code)
      || (Number.isFinite(duration) && duration > 0 && duration < 6);
    return Boolean(code) && definition?.is_active !== false && !isHalfShift;
  });
  const configuredCodes = selectableDefinitions.map((definition: any) => String(definition.code).trim().toUpperCase());
  setOptions(Array.from(new Set([...SHIFT_CODES, ...configuredCodes])).filter((code) => !EMPLOYEE_PREFERENCE_EXCLUDED_CODES.has(code)));

  const configuredNames: Record<string, string> = {};
  selectableDefinitions.forEach((definition: any) => {
    const code = String(definition.code || '').trim().toUpperCase();
    const name = String(definition.name || '').trim();
    if (code && name) configuredNames[code] = name;
  });
  setNames(configuredNames);
}


function normalizeNightBlockLimit(value: unknown): number | null {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isInteger(parsed) || parsed <= 0) return null;
  return Math.min(parsed, 21);
}

type FrequencyLevel = '' | 'low' | 'medium' | 'high';

const NIGHT_BLOCK_LIMITS: Record<Preferences['night_model'], Record<Exclude<FrequencyLevel, ''>, number>> = {
  SEVEN_DAY: { low: 7, medium: 14, high: 21 },
  SHORT: { low: 6, medium: 12, high: 18 },
};

const WEEKEND_LIMITS: Record<Exclude<FrequencyLevel, ''>, number> = { low: 1, medium: 2, high: 3 };

function getFrequencyLevel(value: number | null, limits: Record<Exclude<FrequencyLevel, ''>, number>): FrequencyLevel {
  if (!value || value <= 0) return '';
  return (Object.entries(limits) as Array<[Exclude<FrequencyLevel, ''>, number]>).reduce<Exclude<FrequencyLevel, ''>>((closest, entry) => (
    Math.abs(entry[1] - value) < Math.abs(limits[closest] - value) ? entry[0] : closest
  ), 'low');
}

function formatHolidayDates(value: string, locale: string): string {
  const holidayName = HOLIDAY_DATE_NAMES[value];
  if (!holidayName) return '';
  const year = new Date().getFullYear();
  return (() => {
    const entry = Object.entries(getHessenHolidayMap(year, 'de')).find(([, name]) => name === holidayName);
    if (!entry) return null;
    const date = new Date(`${entry[0]}T00:00:00`);
    return date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  })() || '';
}

export default function EmployeePreferences() {
  const { language } = useLanguage();
  const locale = getLanguageLocale(language);
  const copy = COPY[language as keyof typeof COPY] || COPY.en;
  const isGerman = language === 'de';
  const shiftLabels = isGerman ? SHIFT_LABELS_DE : SHIFT_LABELS_EN;
  const dayLabels = isGerman ? DAY_LABELS_DE : DAY_LABELS_EN;
  const holidayOptions = isGerman
    ? [...HOLIDAY_OPTIONS_DE, ...ISLAMIC_HOLIDAY_OPTIONS_DE]
    : [...HOLIDAY_OPTIONS_EN, ...ISLAMIC_HOLIDAY_OPTIONS_EN];
  const [prefs, setPrefs] = useState<Preferences>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
  const [dirty, setDirty] = useState(false);
  // The planner plans the open planning years only (2027 and following): the month wishes start there, ascending.
  const [preferenceYear, setPreferenceYear] = useState<number>(PLANNING_YEARS[0]);
  const [preferenceMonth, setPreferenceMonth] = useState(1);
  const [shiftOptions, setShiftOptions] = useState<string[]>(SHIFT_CODES);
  const [shiftNameMap, setShiftNameMap] = useState<Record<string, string>>({});
  const [blockedDaysEnabled, setBlockedDaysEnabled] = useState(false);
  const [colleagueOptions, setColleagueOptions] = useState<Array<{ id: number; name: string }>>([]);
  const [preferredColleaguesEnabled, setPreferredColleaguesEnabled] = useState(false);
  // Personal "do not work with" list: the server only offers it to one person (allowed: false for everybody else).
  const [avoidList, setAvoidList] = useState<{ allowed: boolean; selected: number[]; options: Array<{ id: number; name: string }> }>({ allowed: false, selected: [], options: [] });
  const [avoidSaving, setAvoidSaving] = useState(false);

  const refreshShiftOptions = useCallback(async () => {
    try {
      const response = await api.get('/shift-config/definitions');
      applyEmployeeSelectableShiftDefinitions(response.data?.definitions || [], setShiftOptions, setShiftNameMap);
    } catch {
      // Keep the existing options available if the configuration cannot be refreshed.
    }
  }, []);

  const showToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const saveAvoidList = async (selected: number[]) => {
    const previous = avoidList.selected;
    setAvoidList((current) => ({ ...current, selected }));
    setAvoidSaving(true);
    try {
      const response = await api.put('/shift-config/personal-avoid-colleagues', { colleagues: selected });
      setAvoidList((current) => ({ ...current, selected: Array.isArray(response.data?.selected) ? response.data.selected : selected }));
      showToast(copy.saved);
    } catch (e: any) {
      setAvoidList((current) => ({ ...current, selected: previous }));
      showToast(e?.response?.data?.error || copy.saveFailed, 'err');
    } finally {
      setAvoidSaving(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      api.get('/shift-config/personal-avoid-colleagues')
        .then((response) => setAvoidList(response.data?.allowed === true
          ? { allowed: true, selected: Array.isArray(response.data.selected) ? response.data.selected : [], options: Array.isArray(response.data.options) ? response.data.options : [] }
          : { allowed: false, selected: [], options: [] }))
        .catch(() => setAvoidList({ allowed: false, selected: [], options: [] }));
      const [prefRes, definitionsRes] = await Promise.all([
        api.get('/shift-config/employee-preferences'),
        api.get('/shift-config/definitions').catch(() => ({ data: { definitions: [] } })),
      ]);
      applyEmployeeSelectableShiftDefinitions(definitionsRes.data?.definitions || [], setShiftOptions, setShiftNameMap);
      setBlockedDaysEnabled(prefRes.data?.blockedDaysEnabled === true);
      setColleagueOptions(Array.isArray(prefRes.data?.colleagueOptions) ? prefRes.data.colleagueOptions : []);
      setPreferredColleaguesEnabled(prefRes.data?.preferredColleaguesEnabled === true);
      if (prefRes.data.preferences) {
        const stored = prefRes.data.preferences;
        const allowed = (value: unknown) => (Array.isArray(value) ? value.filter((code) => {
          const normalized = String(code).toUpperCase();
          return normalized !== 'COLO' && !EMPLOYEE_PREFERENCE_EXCLUDED_CODES.has(normalized);
        }) : []);
        const monthly = Object.fromEntries(Object.entries(stored.monthly_preferences || {}).map(([key, value]: [string, any]) => [key, { ...value, preferred_shifts: allowed(value?.preferred_shifts), unwanted_shifts: allowed(value?.unwanted_shifts) }]));
        setPrefs({
          preferred_shifts: allowed(stored.preferred_shifts), unwanted_shifts: allowed(stored.unwanted_shifts), monthly_preferences: monthly,
          preferred_holidays: stored.preferred_holidays || [], max_nights_per_month: normalizeNightBlockLimit(stored.max_nights_per_month), night_model: stored.night_model === 'SHORT' ? 'SHORT' : 'SEVEN_DAY', max_weekends_per_month: stored.max_weekends_per_month ?? null, preferred_days: [], blocked_days: stored.blocked_days || [],
                    preferred_colleagues: Array.isArray(stored.preferred_colleagues) ? stored.preferred_colleagues.map((id: unknown) => Number(id)).filter((id: number) => Number.isInteger(id)).slice(0, 4) : [],
                  });
      } else {
        setPrefs(DEFAULTS);
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || e.message, 'err');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const refreshWhenReturning = () => {
      if (document.visibilityState === 'visible') void refreshShiftOptions();
    };
    window.addEventListener('focus', refreshWhenReturning);
    document.addEventListener('visibilitychange', refreshWhenReturning);
    return () => {
      window.removeEventListener('focus', refreshWhenReturning);
      document.removeEventListener('visibilitychange', refreshWhenReturning);
    };
  }, [refreshShiftOptions]);

  const handleSave = async () => {
    setSaving(true);
    try {
      // Only months with a selection are wishes (empty months and months outside the planning years are dropped).
      const monthly = Object.fromEntries(Object.entries(prefs.monthly_preferences).filter(([key, value]) => (
        PLANNING_YEARS.includes(Number(key.slice(0, 4))) && (value.preferred_shifts.length > 0 || value.unwanted_shifts.length > 0)
      )));
      await api.put('/shift-config/employee-preferences', { ...prefs, monthly_preferences: monthly, preferred_days: [] });
      showToast(copy.saved);
      setDirty(false);
    } catch (e: any) {
      showToast(e?.response?.data?.error || copy.saveFailed, 'err');
    } finally {
      setSaving(false);
    }
  };

  const update = (field: keyof Preferences, value: any) => {
    setPrefs(prev => ({ ...prev, [field]: value }));
    setDirty(true);
  };

  const toggleInArray = (field: 'preferred_shifts' | 'unwanted_shifts' | 'preferred_holidays' | 'preferred_days' | 'blocked_days', value: any) => {
    setPrefs(prev => {
      const arr = (prev[field] as any[]) || [];
      const next = arr.includes(value) ? arr.filter((v: any) => v !== value) : [...arr, value];
      // A shift can not be preferred and unwanted at the same time: choosing one side clears the other.
      const opposite = field === 'preferred_shifts' ? 'unwanted_shifts' : field === 'unwanted_shifts' ? 'preferred_shifts' : null;
      if (opposite && !arr.includes(value)) {
        return { ...prev, [field]: next, [opposite]: (prev[opposite] as string[]).filter((code) => code !== value) };
      }
      return { ...prev, [field]: next };
    });
    setDirty(true);
  };

  const selectedMonthKey = `${preferenceYear}-${String(preferenceMonth).padStart(2, '0')}`;
  const selectedMonthPreferences = prefs.monthly_preferences[selectedMonthKey] || { preferred_shifts: [], unwanted_shifts: [] };
  const nightFrequency = getFrequencyLevel(prefs.max_nights_per_month, NIGHT_BLOCK_LIMITS[prefs.night_model]);
  const weekendFrequency = getFrequencyLevel(prefs.max_weekends_per_month, WEEKEND_LIMITS);
  const updateNightModel = (nightModel: Preferences['night_model']) => {
    setPrefs((current) => {
      const currentFrequency = getFrequencyLevel(current.max_nights_per_month, NIGHT_BLOCK_LIMITS[current.night_model]);
      return {
        ...current,
        night_model: nightModel,
        max_nights_per_month: currentFrequency ? NIGHT_BLOCK_LIMITS[nightModel][currentFrequency] : null,
      };
    });
    setDirty(true);
  };
  const monthsWithPreferences = Object.entries(prefs.monthly_preferences)
    .filter(([key, value]) => PLANNING_YEARS.includes(Number(key.slice(0, 4))) && (value.preferred_shifts.length > 0 || value.unwanted_shifts.length > 0))
    .sort(([left], [right]) => left.localeCompare(right));
  const toggleMonthlyShift = (field: 'preferred_shifts' | 'unwanted_shifts', code: string) => {
    setPrefs((current) => {
      const existing = current.monthly_preferences[selectedMonthKey] || { preferred_shifts: [], unwanted_shifts: [] };
      const adding = !existing[field].includes(code);
      const nextValues = adding ? [...existing[field], code] : existing[field].filter((value) => value !== code);
      // Preferred and unwanted exclude each other (also inside one month).
      const otherField = field === 'preferred_shifts' ? 'unwanted_shifts' : 'preferred_shifts';
      const nextEntry = { ...existing, [field]: nextValues, [otherField]: adding ? existing[otherField].filter((value) => value !== code) : existing[otherField] };
      const monthly = { ...current.monthly_preferences, [selectedMonthKey]: nextEntry };
      // A month without any selection is no wish: drop it, so it does not hide the general wishes.
      if (nextEntry.preferred_shifts.length === 0 && nextEntry.unwanted_shifts.length === 0) delete monthly[selectedMonthKey];
      return { ...current, monthly_preferences: monthly };
    });
    setDirty(true);
  };

  if (loading) return <div className="flex items-center justify-center h-32"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500" /></div>;

  return (
    <div className="space-y-4">
      {toast && (
        <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${toast.type === 'ok' ? 'border-green-500/30 bg-green-500/10 text-green-400' : 'border-red-500/30 bg-red-500/10 text-red-400'}`}>
          {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {toast.msg}
        </div>
      )}

      {/* Preferred Shifts */}
      <EnterpriseCard>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-3">
          <Sun className="w-4 h-4 text-amber-400" />
          {copy.preferredShifts}
          <HelpTip text={copy.preferredShiftsHelp} />
        </h3>
        <div className="flex flex-wrap gap-2">
          {shiftOptions.map(code => (
            <button key={code} onClick={() => toggleInArray('preferred_shifts', code)}
              className={`px-3 py-1.5 text-xs rounded-full border transition font-medium ${
                prefs.preferred_shifts.includes(code)
                  ? 'border-green-500/50 bg-green-500/15 text-green-400'
                  : 'border-border/30 bg-background/40 text-muted-foreground hover:border-green-500/30'
              }`}>
              {code} – {shiftNameMap[code] || shiftLabels[code] || code}
            </button>
          ))}
        </div>
      </EnterpriseCard>

      {/* Unwanted Shifts */}
      <EnterpriseCard>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-3">
          <Moon className="w-4 h-4 text-purple-400" />
          {copy.unwantedShifts}
          <HelpTip text={copy.unwantedShiftsHelp} />
        </h3>
        <div className="flex flex-wrap gap-2">
          {shiftOptions.map(code => (
            <button key={code} onClick={() => toggleInArray('unwanted_shifts', code)}
              className={`px-3 py-1.5 text-xs rounded-full border transition font-medium ${
                prefs.unwanted_shifts.includes(code)
                  ? 'border-red-500/50 bg-red-500/15 text-red-400'
                  : 'border-border/30 bg-background/40 text-muted-foreground hover:border-red-500/30'
              }`}>
              {code} – {shiftNameMap[code] || shiftLabels[code] || code}
            </button>
          ))}
        </div>
      </EnterpriseCard>

      <EnterpriseCard>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-1">
          <CalendarDays className="w-4 h-4 text-sky-400" />
          {copy.monthlyTitle}
          <HelpTip text={copy.monthlyHelp} />
        </h3>
        <p className="mb-3 text-xs text-muted-foreground">{copy.wholeYearHint}</p>
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_190px] sm:items-end">
          <label className="text-xs text-muted-foreground">
            {copy.year}
            <select value={preferenceYear} onChange={(event) => setPreferenceYear(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-border bg-background/85 px-3 py-2 text-sm text-foreground focus:border-sky-500/50 focus:outline-none">
              {PLANNING_YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
            <FieldHelp text={isGerman ? 'Wähle das Jahr, für das du Schichtwünsche festlegen möchtest. Die Wünsche gelten nur für diesen Monat.' : 'Choose the year for which you want to set shift wishes. The wishes apply only to that month.'} />
          </label>
          <label className="text-xs text-muted-foreground">
            {copy.month}
            <select value={preferenceMonth} onChange={(event) => setPreferenceMonth(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-border bg-background/85 px-3 py-2 text-sm text-foreground focus:border-sky-500/50 focus:outline-none">
              {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <option key={month} value={month}>{new Date(preferenceYear, month - 1, 1).toLocaleDateString(locale, { month: 'long' })}</option>)}
            </select>
            <FieldHelp text={isGerman ? 'Wähle den Monat, für den du abweichende Schichtwünsche festlegen möchtest.' : 'Choose the month for which you want to set different shift wishes.'} />
          </label>
          <div className="min-w-0">
            <div className="mb-1 text-xs text-muted-foreground">{copy.monthsWithPreferences}</div>
            <div className="max-h-20 overflow-y-auto rounded-lg border border-border/40 bg-background/40 p-1.5 pr-1 scrollbar-thin scrollbar-thumb-slate-500/60">
              {monthsWithPreferences.length === 0 ? (
                <div className="px-2 py-1 text-[11px] text-muted-foreground">{copy.noMonthSelections}</div>
              ) : monthsWithPreferences.map(([key]) => {
                const [year, month] = key.split('-').map(Number);
                const active = key === selectedMonthKey;
                return (
                  <button key={key} type="button" onClick={() => { setPreferenceYear(year); setPreferenceMonth(month); }}
                    className={`mb-1 block w-full rounded-md px-2 py-1 text-left text-[11px] transition last:mb-0 ${active ? 'bg-sky-500/20 text-sky-200' : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'}`}>
                    {new Date(year, month - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{copy.preferredShifts}</div>
            <div className="flex flex-wrap gap-2">
              {shiftOptions.map((code) => <button key={`monthly-preferred-${code}`} type="button" onClick={() => toggleMonthlyShift('preferred_shifts', code)} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${selectedMonthPreferences.preferred_shifts.includes(code) ? 'border-green-500/50 bg-green-500/15 text-green-400' : 'border-border/30 bg-background/40 text-muted-foreground hover:border-green-500/30'}`}>{code} – {shiftLabels[code] || code}</button>)}
            </div>
          </div>
          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{copy.unwantedShifts}</div>
            <div className="flex flex-wrap gap-2">
              {shiftOptions.map((code) => <button key={`monthly-unwanted-${code}`} type="button" onClick={() => toggleMonthlyShift('unwanted_shifts', code)} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${selectedMonthPreferences.unwanted_shifts.includes(code) ? 'border-red-500/50 bg-red-500/15 text-red-400' : 'border-border/30 bg-background/40 text-muted-foreground hover:border-red-500/30'}`}>{code} – {shiftLabels[code] || code}</button>)}
            </div>
          </div>
        </div>
      </EnterpriseCard>

      {/* Holiday Preferences */}
      <EnterpriseCard>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-3">
          <CalendarDays className="w-4 h-4 text-emerald-400" />
          {copy.holidays}
          <HelpTip text={copy.holidaysHelp} />
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {holidayOptions.map((holiday) => {
            const checked = prefs.preferred_holidays.includes(holiday.value);
            return (
              <label key={holiday.value} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2 transition ${checked ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-border/30 bg-background/40 hover:border-emerald-500/25'}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleInArray('preferred_holidays', holiday.value)}
                  className="mt-0.5 h-4 w-4 rounded border-border/40 bg-background/80 text-emerald-500"
                />
                <div className="min-w-0">
                  <div className={`flex items-center gap-1 text-sm font-medium ${checked ? 'text-emerald-300' : 'text-foreground'}`}>{holiday.label}<FieldHelp text={isGerman ? 'Hake diesen Feiertag an, wenn du an ihm nicht arbeiten möchtest. Bei aktiver Wunschberücksichtigung bleibt er dann frei.' : 'Tick this holiday if you do not want to work on it. It stays free when employee wishes are enabled.'} /></div>
                  <div className="relative text-[11px] text-muted-foreground">
                    {holiday.scope}{'futureDates' in holiday ? '' : (formatHolidayDates(holiday.value, locale) ? ` · ${formatHolidayDates(holiday.value, locale)}` : '')}
                    {'futureDates' in holiday && (
                      <span className="ml-1 cursor-help underline decoration-dotted underline-offset-2" title={holiday.futureDates.map((date, index) => `${new Date().getFullYear() + 1 + index}: ${date}`).join(' · ')}>
                        (voraussichtlich 2027–2031)
                      </span>
                    )}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </EnterpriseCard>

      {/* Night blocks and weekend duties */}
      <EnterpriseCard>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-3">
          <Moon className="w-4 h-4 text-indigo-400" />
          {copy.nightsLoad}
          <HelpTip text={copy.nightsLoadHelp} />
        </h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">{copy.nightModel}<FieldHelp text={isGerman ? 'Legt fest, wie deine Nachtschichten zusammengefasst werden: sieben Nächte am Stück oder kurze Nachtblöcke mit Erholungstagen danach.' : 'Decides how your night shifts are grouped: seven nights in a row or short night blocks followed by recovery days.'} /></label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {([
                ['SEVEN_DAY', copy.sevenDayNight],
                ['SHORT', copy.shortNight],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  disabled={prefs.unwanted_shifts.includes('N')}
                  onClick={() => updateNightModel(value)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${prefs.night_model === value
                    ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300'
                    : 'border-border/30 bg-background/40 text-muted-foreground hover:border-indigo-500/30'} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-3 space-y-2 text-[11px] leading-5 text-muted-foreground">
              <p>{prefs.night_model === 'SEVEN_DAY' ? copy.sevenDayNightInfo : copy.shortNightInfo}</p>
              <p>{copy.nightBlockDefinition}</p>
            </div>
            {prefs.unwanted_shifts.includes('N') && <p className="mt-2 text-[11px] text-muted-foreground">{copy.nightModelDisabled}</p>}
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">{copy.maxNights}<FieldHelp text={isGerman ? 'Begrenzt, wie oft du pro Monat einen Nachtblock übernehmen möchtest. „Keine persönliche Begrenzung“ lässt die Anzahl offen.' : 'Limits how often per month you want to take a night block. „No personal limit“ leaves the number open.'} /></label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {(['low', 'medium', 'high'] as const).map((level) => (
                <button key={level} type="button" disabled={prefs.unwanted_shifts.includes('N')}
                  onClick={() => update('max_nights_per_month', NIGHT_BLOCK_LIMITS[prefs.night_model][level])}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${nightFrequency === level ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300' : 'border-border/30 bg-background/40 text-muted-foreground hover:border-indigo-500/30'} disabled:cursor-not-allowed disabled:opacity-50`}>
                  {copy[level]}
                </button>
              ))}
              <button type="button" disabled={prefs.unwanted_shifts.includes('N')} onClick={() => update('max_nights_per_month', null)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${nightFrequency === '' ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300' : 'border-border/30 bg-background/40 text-muted-foreground hover:border-indigo-500/30'} disabled:cursor-not-allowed disabled:opacity-50`}>
                {copy.noLimit}
              </button>
            </div>
          </div>
          <div className="md:col-span-2 rounded-lg border border-indigo-500/20 bg-indigo-500/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
            {copy.nightHealthInfo}
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">{copy.maxWeekends}<FieldHelp text={isGerman ? 'Begrenzt, an wie vielen Wochenenden im Monat du eingeplant werden möchtest. „Keine persönliche Begrenzung“ lässt die Anzahl offen.' : 'Limits on how many weekends per month you want to be scheduled. „No personal limit“ leaves the number open.'} /></label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {(['low', 'medium', 'high'] as const).map((level) => (
                <button key={level} type="button" onClick={() => update('max_weekends_per_month', WEEKEND_LIMITS[level])}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${weekendFrequency === level ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300' : 'border-border/30 bg-background/40 text-muted-foreground hover:border-indigo-500/30'}`}>
                  {copy[level]}
                </button>
              ))}
              <button type="button" onClick={() => update('max_weekends_per_month', null)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${weekendFrequency === '' ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300' : 'border-border/30 bg-background/40 text-muted-foreground hover:border-indigo-500/30'}`}>
                {copy.noLimit}
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-muted-foreground">{copy.weekendDefinition}</p>
          </div>
        </div>
      </EnterpriseCard>

      {/* Vacation wishes (self-service; independent of the preference save button) */}
      <VacationWishes />

      {/* Unavailable weekdays - every employee can select them; the administrator decides
          whether the generator honours them. */}
      <EnterpriseCard>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-3">
          <CalendarDays className="w-4 h-4 text-blue-400" />
          {copy.weekDays}
          <HelpTip text={copy.weekDaysHelp} />
        </h3>
        {!blockedDaysEnabled && (
          <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-5 text-amber-300">
            {isGerman
              ? 'Die Berücksichtigung dieser Tage ist aktuell vom Admin deaktiviert. Deine Auswahl bleibt gespeichert und wird genutzt, sobald die Funktion aktiviert wird.'
              : 'Considering these days is currently disabled by the administrator. Your selection is kept and used once the feature is enabled.'}
          </p>
        )}
        <div className="grid grid-cols-7 gap-2">
          {dayLabels.map((label, idx) => {
            const isBlocked = prefs.blocked_days.includes(idx);
            return (
              <div key={idx} className="text-center">
                <span className="text-[10px] text-muted-foreground">{label.slice(0, 2)}</span>
                <div className="mt-1">
                  <button onClick={() => toggleInArray('blocked_days', idx)}
                    aria-pressed={isBlocked}
                    className={`px-2 py-1 text-[10px] rounded border transition ${isBlocked ? 'border-red-500/50 bg-red-500/15 text-red-400' : 'border-border/30 bg-background/40 text-muted-foreground'}`}>
                    {isBlocked ? 'X' : '-'}
                  </button>
                  <FieldHelp text={isGerman ? `Klicke, um ${label} als Tag zu markieren, an dem du nicht arbeiten kannst. Ein zweiter Klick hebt die Sperre wieder auf.` : `Click to mark ${label} as a day you cannot work. A second click removes the block.`} />
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-[10px] text-muted-foreground mt-2">{copy.weekDayLegend}</p>
      </EnterpriseCard>

      {/* Preferred colleagues */}
      <EnterpriseCard>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-3">
          <Heart className="w-4 h-4 text-pink-400" />
          {isGerman ? 'Wunschkollegen' : 'Preferred colleagues'}
          <HelpTip text={isGerman
            ? 'Wähle bis zu vier Kollegen, mit denen du gerne in derselben Schicht arbeitest. Die Planung versucht, euch gemeinsam einzuteilen, ohne Ruhezeiten, Stundenziele oder deine Schichtwünsche zu verletzen.'
            : 'Choose up to four colleagues you like to work the same shift with. Planning tries to schedule you together without breaking rest rules, target hours or your shift wishes.'} />
        </h3>
        {!preferredColleaguesEnabled && (
          <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-5 text-amber-300">
            {isGerman
              ? 'Die Berücksichtigung von Wunschkollegen ist aktuell vom Admin deaktiviert. Deine Auswahl bleibt gespeichert und wird genutzt, sobald die Funktion aktiviert wird.'
              : 'Preferred colleagues are currently disabled by the administrator. Your selection is kept and used once the feature is enabled.'}
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {[0, 1, 2, 3].map((slot) => {
            const selectedId = prefs.preferred_colleagues[slot];
            return (
              <SearchableSelect
                key={slot}
                value={selectedId === undefined ? '' : String(selectedId)}
                onChange={(value) => {
                  const nextId = Number.parseInt(value, 10);
                  const next = prefs.preferred_colleagues.filter((_, index) => index !== slot);
                  if (Number.isInteger(nextId)) next.splice(Math.min(slot, next.length), 0, nextId);
                  update('preferred_colleagues', next.slice(0, 4));
                }}
                disabled={slot > prefs.preferred_colleagues.length}
                emptyLabel={isGerman ? `Wunschkollege ${slot + 1} – keiner` : `Colleague ${slot + 1} – none`}
                searchPlaceholder={isGerman ? 'Kollegen suchen…' : 'Search colleagues…'}
                noResultsLabel={isGerman ? 'Keine Treffer' : 'No matches'}
                options={colleagueOptions
                  .filter((option) => option.id === selectedId || !prefs.preferred_colleagues.includes(option.id))
                  .map((option) => ({ value: String(option.id), label: option.name }))}
              />
            );
          })}
        </div>
      </EnterpriseCard>

      {/* Personal list: only visible for the one person the server allows */}
      {avoidList.allowed && (
        <EnterpriseCard>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-1">
            <Heart className="w-4 h-4 text-rose-400" />
            {isGerman ? 'Nicht planen mit' : 'Do not plan together with'}
            <FieldHelp text={isGerman ? 'Wähle Kollegen aus, mit denen du nicht gemeinsam in der Nachtschicht oder am Wochenende eingeplant werden möchtest. Die Auswahl wird sofort gespeichert.' : 'Choose colleagues you do not want to be scheduled with on night shifts or weekends. The selection is saved immediately.'} />
          </h3>
          <p className="mb-3 text-[11px] leading-5 text-muted-foreground">
            {isGerman
              ? 'Mit diesen Kollegen möchtest du weder in der Nachtschicht noch am Wochenende (Samstag/Sonntag) arbeiten. An allen anderen Tagen ist es egal. Die Auswahl wird sofort gespeichert und bei der Planung fest beachtet.'
              : 'You do not want to work with these colleagues on night shifts or on weekends (Saturday/Sunday). Other days do not matter. The selection is saved immediately and always respected by the planning.'}
          </p>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {avoidList.selected.length === 0 && <span className="text-xs text-muted-foreground">{isGerman ? 'Noch niemand ausgewählt' : 'Nobody selected yet'}</span>}
            {avoidList.selected.map((id) => (
              <button
                key={id}
                type="button"
                disabled={avoidSaving}
                onClick={() => void saveAvoidList(avoidList.selected.filter((entry) => entry !== id))}
                title={isGerman ? 'Entfernen' : 'Remove'}
                className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-xs text-rose-100 transition hover:bg-rose-500/25 disabled:opacity-50"
              >
                {avoidList.options.find((option) => option.id === id)?.name || `#${id}`} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
          <SearchableSelect
            value=""
            onChange={(value) => {
              const id = Number.parseInt(value, 10);
              if (Number.isInteger(id) && !avoidList.selected.includes(id)) void saveAvoidList([...avoidList.selected, id]);
            }}
            disabled={avoidSaving}
            emptyLabel={isGerman ? 'Kollegen hinzufügen …' : 'Add colleague …'}
            searchPlaceholder={isGerman ? 'Kollegen suchen…' : 'Search colleagues…'}
            noResultsLabel={isGerman ? 'Keine Treffer' : 'No matches'}
            options={avoidList.options.filter((option) => !avoidList.selected.includes(option.id)).map((option) => ({ value: String(option.id), label: option.name }))}
          />
        </EnterpriseCard>
      )}

      {/* Save */}
      <div className="flex justify-end">
        <button onClick={handleSave} disabled={saving || !dirty}
          className="flex items-center gap-1.5 text-sm px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition disabled:opacity-50 font-medium">
          <Save className="w-4 h-4" />
          {saving ? copy.saving : copy.savePreferences}
        </button>
        <FieldHelp text={isGerman ? 'Speichert alle Wünsche auf dieser Seite. Der Button ist erst aktiv, wenn du etwas geändert hast.' : 'Saves all wishes on this page. The button is only active once you have changed something.'} />
      </div>
    </div>
  );
}
