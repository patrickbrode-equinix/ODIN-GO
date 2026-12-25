/* The settings menu: topics, their everyday search words and where old links lead. */
import type { SettingsGroupId } from "../pages/ShiftAdminSettings";

export type SettingsPageId = "start" | "shifts" | "staffing" | "rules" | "wishes" | "generator" | "people" | "exceptions" | "special" | "password";
export interface SettingsPage {
  id: SettingsPageId; section: string; access: "shiftplan_control" | "admin_settings";
  /** Area of the planning panel; missing for pages with their own form. */
  group?: SettingsGroupId;
  de: string; en: string; textDe: string; textEn: string; words: string;
}

export const SETTINGS_SECTIONS = [
  { id: "overview", de: "Überblick", en: "Overview" },
  { id: "basics", de: "Grundlagen", en: "Basics" },
  { id: "rules", de: "Regeln", en: "Rules" },
  { id: "people", de: "Menschen", en: "People" },
  { id: "special", de: "Sonderdienste", en: "Special duties" },
  { id: "access", de: "Zugang", en: "Access" },
];

const plan = "shiftplan_control" as const;
export const SETTINGS_PAGES: SettingsPage[] = [
  { id: "start", section: "overview", access: plan, group: "overview", de: "Start", en: "Start", textDe: "Passen alle Einstellungen zusammen?", textEn: "Do all settings fit together?", words: "prüfung check widerspruch fehler überblick hilfe schritte contradiction" },
  { id: "shifts", section: "basics", access: plan, group: "shifts", de: "Schichten & Zeiten", en: "Shifts & times", textDe: "Welche Schichten es gibt und wann sie laufen", textEn: "Which shifts exist and when they run", words: "uhrzeit beginn ende dauer farbe früh spät nacht wochentag block modus e1 e2 l1 l2 anlegen time colour early late night" },
  { id: "staffing", section: "basics", access: plan, de: "Besetzung", en: "Staffing", textDe: "Wie viele Personen pro Tag nötig sind", textEn: "How many people are needed per day", words: "personen anzahl minimum maximum ziel feiertag samstag sonntag früh spät nacht unterbesetzt überbesetzt people holiday" },
  { id: "rules", section: "rules", access: plan, group: "rules", de: "Regeln & Erholung", en: "Rules & recovery", textDe: "Ruhetage, Nächte, Wochenenden, Überstunden", textEn: "Days off, nights, weekends, overtime", words: "frei ruhezeit pause arbeitstage nacht wochenende überstunden höchstarbeitszeit stunden wechsel rest night weekend hours" },
  { id: "generator", section: "rules", access: plan, group: "optimization", de: "Planerstellung", en: "Plan creation", textDe: "Feiertage, Stundenausgleich, Gewichtungen, Warnungen", textEn: "Holidays, hour balance, weights, warnings", words: "generator optimierung feiertag weihnachten silvester minusstunden plusstunden gewicht warnung hinweis entwurf wochenende quartal gerecht grenzwert holiday warning weekend" },
  { id: "wishes", section: "people", access: plan, group: "wishes", de: "Wünsche & Fairness", en: "Wishes & fairness", textDe: "Wie stark Wünsche zählen, Sollstunden", textEn: "How much wishes count, target hours", words: "wunsch gerecht ausgleich abwechslung sollstunden monat jahr kollegen ramadan mitteilungen benachrichtigung wenig erfahrung neu wish fair target notification" },
  { id: "people", section: "people", access: plan, group: "people", de: "Einzelne Personen", en: "Single people", textDe: "Feste Regeln und eigene Grenzwerte", textEn: "Fixed rules and own limits", words: "mitarbeiter sonderregel grenzwert gesperrt person vertrag employee rule limit" },
  { id: "exceptions", section: "people", access: plan, group: "exceptions", de: "Ausnahmen & Hinweise", en: "Exceptions & hints", textDe: "Personen nicht planen, Hinweise im Plan", textEn: "Exclude people, hints in the plan", words: "ausschließen nicht planen nur früh nur spät nur nacht notiz problem lösung exclude note" },
  { id: "special", section: "special", access: plan, group: "special", de: "DBS & Colo", en: "DBS & Colo", textDe: "Sonderdienste und ihr Personal", textEn: "Special duties and their staff", words: "dbs colo pool bedarf kompetenz wochenweise" },
  { id: "password", section: "access", access: "admin_settings", de: "Admin-Passwort", en: "Admin password", textDe: "Passwort für den Admin-Zugang ändern", textEn: "Change the password of the admin access", words: "sicherheit anmeldung login kennwort security" },
];

const OLD: Record<string, SettingsPageId> = { shiftplan: "start", security: "password" };
const MOVED: Record<string, string> = { wellbeing: "team-load", audit: "logs" };

/** ?section= of new and old links -> page of the menu, or the route of a page that moved out. */
export function resolveSection(section: string | null): { page: SettingsPageId; route?: string } {
  const key = section ?? "";
  if (Object.hasOwn(MOVED, key)) return { page: "start", route: MOVED[key] };
  if (Object.hasOwn(OLD, key)) return { page: OLD[key] };
  return { page: SETTINGS_PAGES.find((page) => page.id === key)?.id ?? "start" };
}

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("de");
/** Every typed word must occur in the title, the description or the everyday words. */
export function findPages(pages: SettingsPage[], query: string): SettingsPage[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return pages.filter((page) => { const text = plain([page.de, page.en, page.textDe, page.textEn, page.words].join(" ")); return words.every((word) => text.includes(word)); });
}
