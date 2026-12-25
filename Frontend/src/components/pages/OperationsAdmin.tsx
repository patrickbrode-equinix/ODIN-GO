import { Navigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarRange, ChevronLeft, Gauge, ListChecks, Megaphone, PencilLine, Tv, type LucideIcon } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { adminGetTvAccess, adminListEscalations, adminListHandovers, adminListKpiDefinitions, adminListKpiValuesForPeriod, adminListWeeklyActions } from "../../api/operations";
import DisplayConfigAdmin from "../operations/DisplayConfigAdmin";
import EntryBoard from "../operations/EntryBoard";
import KpiComparisonAdmin from "../operations/KpiComparisonAdmin";
import KpiConfig from "../operations/KpiConfig";
import { defaultEntryMonth, monthBounds } from "../operations/kpiEntry";
import { monthWord, say, type Tone, type Words } from "../operations/opsModel";
import { OpsIntro, OpsPill } from "../operations/OpsKit";
import ValueEntry from "../operations/ValueEntry";
import { useOpsData } from "../operations/useOpsData";

type TaskId = "werte" | "kennzahlen" | "tv" | "probleme" | "aufgaben" | "hinweise" | "vergleich";
type Status = { tone: Tone; text: string };

const TASKS: Array<{ id: TaskId; group: "daily" | "setup"; icon: LucideIcon; title: Words; text: Words }> = [
  { id: "werte", group: "daily", icon: PencilLine, title: { de: "Werte eintragen", en: "Enter values" }, text: { de: "Die Zahlen des Monats eintippen und allen zeigen.", en: "Type in the numbers of the month and show them to everybody." } },
  { id: "probleme", group: "daily", icon: AlertTriangle, title: { de: "Probleme", en: "Problems" }, text: { de: "Melden, was nicht läuft und wo Hilfe nötig ist.", en: "Report what is not working and where help is needed." } },
  { id: "aufgaben", group: "daily", icon: ListChecks, title: { de: "Aufgaben", en: "Tasks" }, text: { de: "Verteilen, wer was bis wann erledigt.", en: "Decide who does what by when." } },
  { id: "hinweise", group: "daily", icon: Megaphone, title: { de: "Hinweise für alle", en: "Notes for everybody" }, text: { de: "Kurze Nachrichten für die nächsten Schichten und den TV.", en: "Short messages for the next shifts and the TV." } },
  { id: "kennzahlen", group: "setup", icon: Gauge, title: { de: "Kennzahlen einrichten", en: "Set up key figures" }, text: { de: "Festlegen, was gemessen wird und wann es gut ist.", en: "Decide what is measured and when it is good." } },
  { id: "tv", group: "setup", icon: Tv, title: { de: "TV-Bildschirm einrichten", en: "Set up the TV screen" }, text: { de: "Auswählen, was der Bildschirm zeigt, und das Passwort setzen.", en: "Choose what the screen shows and set the password." } },
  { id: "vergleich", group: "setup", icon: CalendarRange, title: { de: "Zeiträume vergleichen", en: "Compare periods" }, text: { de: "Zum Beispiel dieses Jahr mit dem letzten.", en: "For example this year with last year." } },
];

/** One short status per card. A part that cannot be loaded simply shows no status. */
async function loadStatus(isGerman: boolean): Promise<Partial<Record<TaskId, Status>>> {
  const month = defaultEntryMonth();
  const { periodStart, periodEnd } = monthBounds(month);
  const [definitions, values, problems, tasks, notes, tv] = await Promise.all([
    adminListKpiDefinitions(), adminListKpiValuesForPeriod("month", periodStart, periodEnd), adminListEscalations(), adminListWeeklyActions(), adminListHandovers(), adminGetTvAccess(),
  ].map((promise) => (promise as Promise<unknown>).catch(() => null))) as [
    Awaited<ReturnType<typeof adminListKpiDefinitions>> | null, Awaited<ReturnType<typeof adminListKpiValuesForPeriod>> | null, Awaited<ReturnType<typeof adminListEscalations>> | null,
    Awaited<ReturnType<typeof adminListWeeklyActions>> | null, Awaited<ReturnType<typeof adminListHandovers>> | null, Awaited<ReturnType<typeof adminGetTvAccess>> | null,
  ];
  const status: Partial<Record<TaskId, Status>> = {};
  const active = definitions?.filter((kpi) => kpi.active) || [];
  if (definitions && values) {
    const visible = new Set(values.filter((value) => value.status === "published").map((value) => value.kpiId));
    const missing = active.filter((kpi) => !visible.has(kpi.id)).length;
    const name = monthWord(periodStart, isGerman);
    status.werte = active.length === 0 ? { tone: "neutral", text: isGerman ? "Zuerst eine Kennzahl anlegen" : "Create a key figure first" }
      : missing ? { tone: "warning", text: isGerman ? `Für ${name} ${missing === 1 ? "fehlt 1 Wert" : `fehlen ${missing} Werte`}` : `${missing} ${missing === 1 ? "value" : "values"} missing for ${name}` }
        : { tone: "good", text: isGerman ? `${name} ist vollständig` : `${name} is complete` };
  }
  if (definitions) status.kennzahlen = { tone: "neutral", text: isGerman ? `${active.length} in Benutzung` : `${active.length} in use` };
  if (problems) {
    const open = problems.filter((item) => item.status !== "resolved" && item.status !== "closed").length;
    status.probleme = open ? { tone: "warning", text: isGerman ? `${open} offen` : `${open} open` } : { tone: "good", text: isGerman ? "Nichts offen" : "Nothing open" };
  }
  if (tasks) {
    const open = tasks.filter((item) => item.status !== "completed" && item.status !== "cancelled");
    const late = open.filter((item) => item.overdue).length;
    status.aufgaben = late ? { tone: "critical", text: isGerman ? `${late} überfällig` : `${late} overdue` } : open.length ? { tone: "neutral", text: isGerman ? `${open.length} offen` : `${open.length} open` } : { tone: "good", text: isGerman ? "Nichts offen" : "Nothing open" };
  }
  if (notes) {
    const open = notes.filter((item) => item.status === "open" || item.status === "in_progress").length;
    status.hinweise = { tone: "neutral", text: isGerman ? `${open} aktuell` : `${open} current` };
  }
  if (tv) status.tv = !tv.enabled ? { tone: "neutral", text: isGerman ? "Ausgeschaltet" : "Switched off" }
    : tv.isDefaultPassword ? { tone: "warning", text: isGerman ? "Bitte eigenes Passwort setzen" : "Please set your own password" }
      : { tone: "good", text: isGerman ? "Eingeschaltet" : "Switched on" };
  return status;
}

export default function OperationsAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [params, setParams] = useSearchParams();
  const task = TASKS.find((item) => item.id === params.get("aufgabe"))?.id ?? null;
  const open = (id: TaskId | null) => {
    const next = new URLSearchParams(params);
    for (const key of ["aufgabe", "kennzahl", "monat", "ansicht"]) next.delete(key);
    if (id) next.set("aufgabe", id);
    setParams(next);
  };
  // The log has its own page now; old links still lead there.
  if (params.get("aufgabe") === "protokoll") {
    const next = new URLSearchParams(params);
    next.delete("aufgabe");
    next.set("log", "operations");
    return <Navigate to={`/odin-go/logs?${next}`} replace />;
  }
  const board = { surface: "web" as const, isGerman, canWrite: true };
  return (
    <div className="ops-page">
      {task ? <button type="button" className="ops-back" onClick={() => open(null)}><ChevronLeft aria-hidden="true" />{isGerman ? "Zurück zur Auswahl" : "Back to the overview"}</button> : <Start isGerman={isGerman} onOpen={open} />}
      {task === "werte" && <ValueEntry onSetup={() => open("kennzahlen")} />}
      {task === "kennzahlen" && <KpiConfig />}
      {task === "tv" && <DisplayConfigAdmin />}
      {task === "probleme" && <EntryBoard key={task} {...board} kind="problems" />}
      {task === "aufgaben" && <EntryBoard key={task} {...board} kind="tasks" />}
      {task === "hinweise" && <EntryBoard key={task} {...board} kind="notes" />}
      {task === "vergleich" && <KpiComparisonAdmin />}
    </div>
  );
}

function Start({ isGerman, onOpen }: { isGerman: boolean; onOpen: (id: TaskId) => void }) {
  const { data } = useOpsData(() => loadStatus(isGerman), String(isGerman));
  const groups = [{ id: "daily" as const, title: isGerman ? "Regelmäßig" : "Regular tasks" }, { id: "setup" as const, title: isGerman ? "Einmal einrichten" : "Set up once" }];
  return (
    <>
      <OpsIntro icon={Gauge} area="admin" title={isGerman ? "Operations verwalten" : "Manage Operations"} text={isGerman ? "Was möchtest du tun?" : "What would you like to do?"} />
      {groups.map((group) => (
        <section key={group.id} className="ops-stack">
          <h2 className="ops-h2">{group.title}</h2>
          <div className="ops-tasks">{TASKS.filter((item) => item.group === group.id).map(({ id, icon: Icon, title, text }) => (
            <button key={id} type="button" className="ops-task" onClick={() => onOpen(id)}>
              <span><Icon aria-hidden="true" /></span><b>{say(isGerman, title)}</b><p>{say(isGerman, text)}</p>
              {data?.[id] ? <OpsPill tone={data[id]!.tone}>{data[id]!.text}</OpsPill> : null}
            </button>
          ))}</div>
        </section>
      ))}
    </>
  );
}
