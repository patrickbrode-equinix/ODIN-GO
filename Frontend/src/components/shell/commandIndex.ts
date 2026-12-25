/** Search of the shell: finds pages and frequent actions by everyday words. Pure functions, no React. */
export type Words = { de: string; en: string };
export type CommandPage = { id: string; label: Words; path: string; help?: Words };
export type Command = { key: string; pageId: string; title: Words; text: Words; path: string; kind: "action" | "page"; words: string };

type CanAccess = (pageKey: string, min?: "none" | "view" | "write") => boolean;

/** The right each page asks for; pages without an entry are open to everybody. */
const PAGE_RIGHTS: Record<string, string> = {
  shiftplan: "shiftplan", week: "shiftplan", day: "shiftplan", drafts: "shiftplan_drafts",
  payroll: "settings", preferences: "settings",
  overview: "operations", operational: "operations", meeting: "operations", escalations: "operations", "weekly-actions": "operations", ideas: "operations",
  users: "user_management", generator: "shiftplan_control", settings: "admin_settings", "team-load": "admin_settings", "operations-admin": "operations_admin",
};

export const mayOpen = (pageId: string, canAccess: CanAccess) => !PAGE_RIGHTS[pageId] || canAccess(PAGE_RIGHTS[pageId], "view");

/** Everyday words that lead to a page. */
const PAGE_WORDS: Record<string, string> = {
  start: "startseite anfang home überblick",
  shiftplan: "schichtplan monat kalender plan schichten rota schedule month",
  week: "woche wochenansicht week",
  day: "tag tagesansicht heute besetzung day today",
  payroll: "gehalt lohn geld verdienst brutto netto zuschlag salary pay money",
  preferences: "wunsch wünsche frei urlaub nachtschicht frühschicht spätschicht wish off holiday vacation",
  drafts: "entwurf nächster plan abstimmen statistik fairness draft next",
  overview: "lage überblick wichtig dringend now",
  operational: "kpi zahlen ziele statistik auswertung figures",
  handover: "schichtbuch schichtübergabe information weitergeben note",
  meeting: "besprechung notizen protokoll thema notes",
  escalations: "störung ausfall eskalation kaputt defekt hilfe issue",
  "weekly-actions": "todo to do erledigen aufgabe task",
  ideas: "idee vorschlag verbesserung suggestion",
  projects: "projekt vorhaben project",
  "team-handovers": "tickets fremde abteilung andere teams team",
  notifications: "nachricht benachrichtigung erinnerung mitteilung message reminder",
  polls: "umfrage abstimmung abstimmen vote survey",
  feedback: "fehler bug melden verbesserung rückmeldung",
  users: "personen mitarbeiter kollegen team rollen people staff employee",
  generator: "generator schichtplan erzeugen neuer plan generate",
  settings: "regeln besetzung grenzen schichtzeiten einstellen passwort rules",
  "team-load": "belastung wellbeing überlastung nächte wochenenden stress",
  "operations-admin": "tv bildschirm kennzahlen eintragen verwalten screen",
  logs: "verlauf protokoll änderungen wer hat geändert history changes",
};

const ACTIONS: Array<{ pageId: string; title: Words; text: Words; words: string }> = [
  { pageId: "day", title: { de: "Wer arbeitet heute?", en: "Who is working today?" }, text: { de: "Früh, Spät und Nacht mit Namen", en: "Early, late and night with names" }, words: "dienst kollegen jetzt anwesend besetzung schicht on duty now" },
  { pageId: "preferences", title: { de: "Freie Tage oder Urlaub wünschen", en: "Ask for days off or holiday" }, text: { de: "Trag ein, wann du frei haben möchtest", en: "Enter when you would like to be off" }, words: "frei urlaub ferien abwesend blockieren nicht verfügbar vacation leave" },
  { pageId: "preferences", title: { de: "Nachtschicht wünschen oder vermeiden", en: "Ask for or avoid night shifts" }, text: { de: "Sag, welche Schichten du gern machst", en: "Say which shifts you like" }, words: "nacht nachtschicht frühschicht spätschicht wunsch früh spät wochenende night early late" },
  { pageId: "shiftplan", title: { de: "Meine Schichten ansehen", en: "See my shifts" }, text: { de: "Der Dienstplan für den ganzen Monat", en: "The shift plan of the whole month" }, words: "wann arbeite ich mein plan schicht dienst when work" },
  { pageId: "handover", title: { de: "Übergabe schreiben", en: "Write a handover" }, text: { de: "Wichtiges an die nächste Schicht weitergeben", en: "Pass important things on to the next shift" }, words: "nächste schicht notiz eintrag information" },
  { pageId: "escalations", title: { de: "Problem melden", en: "Report a problem" }, text: { de: "Störung oder offenes Problem eintragen", en: "Enter a fault or an open problem" }, words: "störung defekt kaputt ausfall hilfe eskalation" },
  { pageId: "ideas", title: { de: "Idee vorschlagen", en: "Suggest an idea" }, text: { de: "Einen Verbesserungsvorschlag eintragen", en: "Enter an improvement" }, words: "vorschlag verbesserung" },
  { pageId: "payroll", title: { de: "Mein Gehalt berechnen", en: "Estimate my pay" }, text: { de: "Brutto und Netto aus deinem Dienstplan", en: "Gross and net from your shift plan" }, words: "lohn geld verdienst zuschläge salary money" },
  { pageId: "generator", title: { de: "Neuen Schichtplan erstellen", en: "Create a new shift plan" }, text: { de: "Plan erzeugen, prüfen und aktivieren", en: "Generate, review and activate a plan" }, words: "plan erstellen generieren erzeugen automatisch generate" },
  { pageId: "users", title: { de: "Person anlegen", en: "Add a person" }, text: { de: "Neue Mitarbeitende eintragen", en: "Add new people" }, words: "mitarbeiter hinzufügen neu kollege employee user" },
  { pageId: "logs", title: { de: "Wer hat etwas geändert?", en: "Who changed something?" }, text: { de: "Verlauf aller Änderungen", en: "History of all changes" }, words: "protokoll verlauf log" },
];

/** Only pages the person may open belong into `pages`. */
export function buildCommands(pages: CommandPage[]): Command[] {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const actions = ACTIONS.flatMap((action, index): Command[] => {
    const page = byId.get(action.pageId);
    return page ? [{ ...action, key: `action-${index}`, path: page.path, kind: "action" }] : [];
  });
  return [...actions, ...pages.map((page): Command => ({
    key: `page-${page.id}`, pageId: page.id, title: page.label, text: page.help ?? { de: "", en: "" }, path: page.path, kind: "page", words: PAGE_WORDS[page.id] ?? "",
  }))];
}

/** Lower case, "ü" and "ue" are the same, no punctuation. */
export function plain(text: string): string {
  return text.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const FILLERS = new Set("ich du wir will moechte kann wie wo was der die das den dem ein eine einen einer mein meine meinen mir mich bitte zu zum zur im in am an auf fuer und oder ist sind haben i want to the a an my me how can where is are please of for and or do".split(" "));

function score(command: Command, words: string[]): number {
  const title = plain(`${command.title.de} ${command.title.en}`).split(" ");
  const more = plain(command.words).split(" ");
  const text = plain(`${command.text.de} ${command.text.en}`).split(" ");
  let sum = 0;
  for (const word of words) {
    const hit = (list: string[], full: number, start: number) => (list.includes(word) ? full : list.some((item) => item.startsWith(word)) ? start : 0);
    const best = Math.max(hit(title, 10, 7), hit(more, 8, 5), hit(text, 3, 2));
    if (!best) return 0;
    sum += best;
  }
  return sum;
}

export function findCommands(commands: Command[], query: string, limit = 9): Command[] {
  const all = plain(query).split(" ").filter(Boolean);
  if (!all.length) return commands.slice(0, limit);
  const useful = all.filter((word) => !FILLERS.has(word));
  const words = useful.length ? useful : all;
  return commands.map((command, index) => ({ command, index, value: score(command, words) }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .slice(0, limit).map((entry) => entry.command);
}
