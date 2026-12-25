import { getHessenHolidayMap } from "../../utils/deHolidays";

/* Holidays that can be chosen as a wish. value = stored name (always German). */

export interface HolidayOption { value: string; label: string; scope: string; dates?: string[] }

const HOLIDAYS: Array<[string, string, string, string]> = [
  // value, German label, English label, scope
  ["Neujahr", "Neujahr", "New Year's Day", "national"],
  ["Karfreitag", "Karfreitag", "Good Friday", "national"],
  ["Ostermontag", "Ostermontag", "Easter Monday", "national"],
  ["Tag der Arbeit", "Tag der Arbeit", "Labour Day", "national"],
  ["Christi Himmelfahrt", "Christi Himmelfahrt", "Ascension Day", "national"],
  ["Pfingstmontag", "Pfingstmontag", "Whit Monday", "national"],
  ["Tag der Deutschen Einheit", "Tag der Deutschen Einheit", "German Unity Day", "national"],
  ["Heiligabend", "Heiligabend (24.12.)", "Christmas Eve (24 Dec)", "company"],
  ["1. Weihnachtstag", "1. Weihnachtstag", "Christmas Day", "national"],
  ["2. Weihnachtstag", "2. Weihnachtstag", "Boxing Day", "national"],
  ["Silvester", "Silvester (31.12.)", "New Year's Eve (31 Dec)", "company"],
  ["Fronleichnam", "Fronleichnam", "Corpus Christi", "hesse"],
  ["Eid al-Fitr", "Eid al-Fitr (Zuckerfest)", "Eid al-Fitr", "islamic"],
  ["Eid al-Adha", "Eid al-Adha (Opferfest)", "Eid al-Adha", "islamic"],
  ["Islamisches Neujahr", "Islamisches Neujahr", "Islamic New Year", "islamic"],
  ["Aschura", "Aschura", "Ashura", "islamic"],
  ["Mawlid", "Mawlid (Geburtstag des Propheten)", "Mawlid", "islamic"],
];
const SCOPES: Record<string, [string, string]> = {
  national: ["Bundesweit", "Nationwide"], company: ["Betrieblich", "Company"], hesse: ["Hessen", "Hesse"], islamic: ["Islamisch", "Islamic"],
};
/** Expected dates 2027-2031 (depends on the moon sighting). */
const ISLAMIC_DATES: Record<string, string[]> = {
  "Eid al-Fitr": ["10.03.2027", "27.02.2028", "15.02.2029", "05.02.2030", "25.01.2031"],
  "Eid al-Adha": ["17.05.2027", "05.05.2028", "24.04.2029", "14.04.2030", "03.04.2031"],
  "Islamisches Neujahr": ["07.06.2027", "26.05.2028", "15.05.2029", "05.05.2030", "24.04.2031"],
  Aschura: ["15.06.2027", "03.06.2028", "24.05.2029", "13.05.2030", "03.05.2031"],
  Mawlid: ["14.08.2027", "03.08.2028", "24.07.2029", "14.07.2030", "03.07.2031"],
};

export function buildHolidayOptions(year: number, isGerman: boolean): HolidayOption[] {
  const dates = new Map(Object.entries(getHessenHolidayMap(year, "de")).map(([date, name]) => [name, date]));
  return HOLIDAYS.map(([value, de, en, scope]) => {
    const date = dates.get(value);
    return {
      value,
      label: isGerman ? de : en,
      scope: SCOPES[scope][isGerman ? 0 : 1],
      dates: ISLAMIC_DATES[value] || (date ? [new Date(`${date}T00:00:00`).toLocaleDateString(isGerman ? "de-DE" : "en-US", { day: "2-digit", month: "2-digit", year: "numeric" })] : undefined),
    };
  });
}
