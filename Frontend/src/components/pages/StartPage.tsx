import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, ArrowRightLeft, CalendarDays, FileText, Lightbulb, MessagesSquare, Moon, Settings, SlidersHorizontal, Sparkles, Sun, Sunset, UsersRound, type LucideIcon,
} from "lucide-react";
import { api } from "../../api/api";
import { readShiftOverview, type ShiftOverview, type ShiftOverviewEntry } from "../../api/operations";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { isPanelVisible } from "../../hooks/usePanelVisible";
import { usePlanningDateStore } from "../../store/planningDateStore";
import { OpsNotice } from "../operations/OpsKit";
import { useOpsData, useOpsNavigate } from "../operations/useOpsData";
import {
  addDays, calendarWeek, clock, dateKey, dayText, dutyGroups, firstNameOf, greeting, neededMonths, nextDays, nextShift, relativeDay, span, untilText,
  type Definition, type OwnMonth,
} from "../start/startModel";
import "../../styles/start.css";

const RELOAD_MS = 10 * 60_000;

async function loadOwnPlan(now: number) {
  const read = async ({ year, month }: { year: number; month: number }) => (await api.get<OwnMonth>("/payroll/month-hours", { params: { year, month } })).data;
  const needed = neededMonths(dateKey(now));
  const [definitions, ...months] = await Promise.all([api.get<{ definitions: Definition[] }>("/shift-config/definitions").then((r) => r.data.definitions || []), ...needed.map(read)]);
  // A free week at the end of a month: the next shift may stand in the month after.
  if (months.some((month) => month.matched) && !nextShift(months, definitions, now, true)) {
    const last = needed[needed.length - 1];
    months.push(await read(last.month === 12 ? { year: last.year + 1, month: 1 } : { year: last.year, month: last.month + 1 }));
  }
  return { definitions, months };
}

type Target = { path: string; icon: LucideIcon; area: "plan" | "ops" | "admin"; page?: string; write?: boolean; title: [string, string]; text: [string, string] };
const TARGETS: Target[] = [
  { path: "shiftplan", icon: CalendarDays, area: "plan", page: "shiftplan", title: ["Dienstplan ansehen", "View the shift plan"], text: ["Wer arbeitet wann in diesem Monat?", "Who works when this month?"] },
  { path: "preferences", icon: SlidersHorizontal, area: "plan", page: "settings", title: ["Schichtwünsche eintragen", "Enter shift wishes"], text: ["Sag, wann du gern arbeitest.", "Say when you like to work."] },
  { path: "drafts", icon: FileText, area: "plan", page: "shiftplan_drafts", title: ["Entwurf mitgestalten", "Help shape the draft"], text: ["Den nächsten Plan ansehen und ändern.", "View and change the next plan."] },
  { path: "handover", icon: ArrowRightLeft, area: "ops", title: ["Übergabe schreiben", "Write a handover"], text: ["Was muss die nächste Schicht wissen?", "What does the next shift need to know?"] },
  { path: "operations/meeting", icon: MessagesSquare, area: "ops", page: "operations", title: ["Meeting-Notizen", "Meeting notes"], text: ["Nachlesen, was besprochen wurde.", "Read what was discussed."] },
  { path: "operations/ideas", icon: Lightbulb, area: "ops", page: "operations", title: ["Idee eintragen", "Add an idea"], text: ["Was könnten wir besser machen?", "What could we do better?"] },
  { path: "operations/escalations", icon: AlertTriangle, area: "ops", page: "operations", title: ["Probleme ansehen", "View problems"], text: ["Was gerade klemmt und Hilfe braucht.", "What is stuck and needs help."] },
  { path: "generator", icon: Sparkles, area: "admin", page: "shiftplan_control", write: true, title: ["Plan erstellen", "Create plan"], text: ["Einen neuen Dienstplan berechnen.", "Calculate a new shift plan."] },
  { path: "users", icon: UsersRound, area: "admin", page: "user_management", write: true, title: ["Mitarbeitende", "People"], text: ["Personen anlegen und ändern.", "Add and change people."] },
  { path: "einstellungen", icon: Settings, area: "admin", page: "admin_settings", write: true, title: ["Einstellungen", "Settings"], text: ["Regeln für den Dienstplan festlegen.", "Set the rules of the shift plan."] },
];

const KIND_ICON: Record<string, LucideIcon> = { early: Sun, late: Sunset, night: Moon };

export default function StartPage() {
  const isGerman = useLanguage().language === "de";
  const { user, canAccess } = useAuth();
  const go = useOpsNavigate();
  const setPlanningDate = usePlanningDateStore((state) => state.setDate);
  const [now, setNow] = useState(() => Date.now());
  const [loadedAt, setLoadedAt] = useState(now);
  useEffect(() => {
    const id = window.setInterval(() => { if (isPanelVisible()) setNow(Date.now()); }, 30_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => { if (now - loadedAt > RELOAD_MS || dateKey(now) !== dateKey(loadedAt)) setLoadedAt(now); }, [now, loadedAt]);

  const own = useOpsData(() => loadOwnPlan(Date.now()), `own${loadedAt}`);
  const team = useOpsData<ShiftOverview & { nextDay?: ShiftOverviewEntry[] }>(readShiftOverview, `team${loadedAt}`);
  const t = (de: string, en: string) => (isGerman ? de : en);
  const today = dateKey(now);
  const retry = t("Noch einmal versuchen", "Try again");
  const hour = t(" Uhr", "");
  const inPlan = own.data?.months.some((month) => month.matched) ?? false;
  const next = own.data ? nextShift(own.data.months, own.data.definitions, now, isGerman) : null;
  const duty = team.data ? dutyGroups([...team.data.active, ...team.data.upcoming, ...team.data.ended, ...(team.data.nextDay ?? [])], now, isGerman) : null;
  const onDuty = duty?.active.reduce((sum, group) => sum + group.people.length, 0) ?? 0;
  const name = firstNameOf(user.displayName);
  const targets = TARGETS.filter((target) => !target.page || canAccess(target.page, target.write ? "write" : "view"));

  const openPlan = (date: string) => { setPlanningDate(date); go("shiftplan"); };
  const card = (kind: string, label: string, title: string, line: string, badge: string, action?: ReactNode) => {
    const Icon = KIND_ICON[kind] ?? CalendarDays;
    return (
      <section className={`start-next is-${kind}`}>
        <Icon className="start-next-art" aria-hidden="true" />
        <p>{label}</p><h2>{title}</h2><p className="start-next-line">{line}</p>
        <div>{badge ? <strong>{badge}</strong> : null}{action}</div>
      </section>
    );
  };
  const planButton = (date: string) => <button type="button" onClick={() => openPlan(date)}>{t("Im Dienstplan ansehen", "Open in shift plan")}<ArrowRight aria-hidden="true" /></button>;

  let hero: ReactNode;
  if (!own.data) hero = own.failed ? <OpsNotice tone="critical" onRetry={own.reload} retryLabel={retry}>{t("Deine Schichten konnten nicht geladen werden.", "Your shifts could not be loaded.")}</OpsNotice> : <div className="start-next is-loading" aria-busy="true" />;
  else if (next) {
    const { shift, running } = next;
    const time = shift.start !== null && shift.end !== null ? ` · ${clock(shift.start)} ${t("bis", "to")} ${clock(shift.end)}${hour}` : "";
    const badge = running ? t(`noch ${span(shift.end! - now, true)}`, `${span(shift.end! - now, false)} left`) : shift.start !== null ? untilText(shift.start, now, isGerman) : "";
    hero = card(shift.kind, running ? t("Du bist gerade im Dienst", "You are on duty now") : t("Deine nächste Schicht", "Your next shift"), shift.name, `${relativeDay(shift.date, today, isGerman)}${time}`, badge, planButton(shift.date));
  } else if (user.isAdmin && !inPlan) {
    hero = !team.data ? <div className={`start-next ${team.failed ? "is-neutral" : "is-loading"}`}>{team.failed ? <h2>{t("Die Teamübersicht ist gerade nicht erreichbar", "The team overview is not available")}</h2> : null}</div>
      : card("neutral", t("Dein Team gerade", "Your team right now"), t(`${onDuty} ${onDuty === 1 ? "Person" : "Personen"} im Dienst`, `${onDuty} ${onDuty === 1 ? "person" : "people"} on duty`), duty?.next ? t(`Als Nächstes: ${duty.next.name} ab ${clock(duty.next.start)} Uhr`, `Next: ${duty.next.name} from ${clock(duty.next.start)}`) : t("Danach ist noch niemand eingeplant.", "Nobody is scheduled after that."), "", planButton(today));
  } else hero = card("neutral", t("Deine nächste Schicht", "Your next shift"), inPlan ? t("Kein Dienst geplant", "No shift planned") : t("Du stehst noch nicht im Dienstplan", "You are not in the shift plan yet"), inPlan ? t("Sobald ein neuer Plan gilt, siehst du deine Schichten hier.", "Your shifts appear here once a new plan is valid.") : t("Frag bitte die Person, die den Dienstplan erstellt.", "Please ask the person who creates the shift plan."), "", planButton(today));

  return (
    <div className="ops-page start-page">
      <header className="start-hero">
        <div className="start-hello">
          <p>{dayText(today, isGerman)} · {t("Kalenderwoche", "Week")} {calendarWeek(today)}</p>
          <h1>{greeting(now, isGerman)}{name ? `, ${name}` : ""}</h1>
          <p>{t("Hier siehst du, wann du arbeitest, wer gerade im Dienst ist und was du tun kannst.", "See when you work, who is on duty and what you can do here.")}</p>
        </div>
        {hero}
        {!own.data && !own.failed ? <div className="start-week is-loading" aria-hidden="true" /> : inPlan && own.data ? (
          <ol className="start-week" aria-label={t("Deine nächsten sieben Tage", "Your next seven days")}>
            {nextDays(own.data.months, own.data.definitions, today, isGerman).map((day) => (
              <li key={day.date} aria-current={day.date === today ? "date" : undefined}>
                <span>{day.date === today ? t("Heute", "Today") : day.date === addDays(today, 1) ? t("Morgen", "Tomorrow") : dayText(day.date, isGerman, "short")}</span>
                <b className={day.kind ? `sh-${day.kind}` : ""}>{day.word}</b><small>{day.time ? `${t("ab", "from")} ${day.time}` : "\u00a0"}</small>
              </li>
            ))}
          </ol>
        ) : null}
      </header>

      <div className="start-columns">
        <section className="ops-card start-duty">
          <h2>{t("Gerade im Dienst", "On duty now")}{duty ? <small>{onDuty} {onDuty === 1 ? "Person" : t("Personen", "people")}</small> : null}</h2>
          {!duty ? (team.failed ? <OpsNotice tone="critical" onRetry={team.reload} retryLabel={retry}>{t("Das Team konnte nicht geladen werden.", "The team could not be loaded.")}</OpsNotice> : <div className="start-duty-wait" aria-busy="true" />) : (
            <>
              {duty.active.length === 0 ? <p className="ops-muted">{t("Gerade ist niemand eingeplant.", "Nobody is scheduled right now.")}</p> : duty.active.map((group) => (
                <div key={group.key} className="start-group">
                  <h3><i className={`sh-${group.kind}`} aria-hidden="true" />{group.name}<span>{t(`bis ${clock(group.end)} Uhr, noch ${span(group.end - now, true)}`, `until ${clock(group.end)}, ${span(group.end - now, false)} left`)}</span></h3>
                  <p>{group.people.slice(0, 8).join(", ")}{group.people.length > 8 ? t(` und ${group.people.length - 8} weitere`, ` and ${group.people.length - 8} more`) : ""}</p>
                </div>
              ))}
              {duty.next ? <div className="start-group is-next"><h3><i className={`sh-${duty.next.kind}`} aria-hidden="true" />{t("Danach", "Next")}: {duty.next.name}<span>{relativeDay(dateKey(duty.next.start), today, isGerman)} {t("ab", "from")} {clock(duty.next.start)}{hour}</span></h3></div> : null}
              {canAccess("operations") ? <button type="button" className="start-more" onClick={() => go("operations/shift-overview")}>{t("Ganzen Tag ansehen", "See the whole day")}<ArrowRight aria-hidden="true" /></button> : null}
            </>
          )}
        </section>
        <section>
          <h2 className="ops-h2">{t("Was möchtest du tun?", "What would you like to do?")}</h2>
          <div className="start-actions">
            {targets.map(({ icon: Icon, ...target }) => (
              <button key={target.path} type="button" data-area={target.area} onClick={() => go(target.path)}>
                <span><Icon aria-hidden="true" /></span><div><b>{target.title[isGerman ? 0 : 1]}</b><small>{target.text[isGerman ? 0 : 1]}</small></div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
