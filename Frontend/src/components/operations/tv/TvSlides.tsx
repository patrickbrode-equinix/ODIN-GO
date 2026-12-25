import { useLayoutEffect, useRef, type ReactNode } from "react";
import { AlertTriangle, Check, ClipboardList, Eye, Gauge, Info, Lightbulb, MessageSquare, Minus, Moon, RefreshCw, Sparkles, Sun, Sunset, type LucideIcon } from "lucide-react";
import type { DisplayDataResponse, DisplayProfileConfig, TvMeetingTopic, TvShiftGroup } from "../../../api/operationsDisplayClient";
import type { TvCategory } from "../tvLayout";
import { KPI_WORDS, dayWord, formatKpi, goalPhrase, monthWord, num, type Tone } from "../opsModel";
import { formatShiftWindow, getShiftCountdown } from "../shiftCountdown";
import { AnimatedNumber } from "../../widgets/MotionWidgets";
import {
  TV_SLIDES, allKpis, attentionPoints, changeWords, dutySentence, escalationEntry, headline, ideaEntry, kpiPages, noteEntry, spanWords, taskEntry,
  type TvEntry, type TvKpi,
} from "./tvModel";
import { useNow } from "./useNow";

/* ------------------------------------------------------------------ */
/* The slides of the TV. Sizes are in em: one em grows with the screen */
/* and with the area a slide gets, so nothing has to be scaled.        */
/* ------------------------------------------------------------------ */

const TONE_ICON: Record<Tone, LucideIcon> = { good: Check, warning: Eye, critical: AlertTriangle, info: Info, neutral: Minus };
const POINT_ICON = { problem: AlertTriangle, task: ClipboardList, kpi: Gauge } as const;
const SHIFT_ICON: Record<string, LucideIcon> = { early: Sun, late: Sunset, night: Moon, special: Sparkles };
const ENTRY_ICON: Partial<Record<TvCategory, LucideIcon>> = { shift_handover: MessageSquare, continuous_improvement: Lightbulb, weekly_actions: ClipboardList };

/** Largest text that still fits: readable from a distance, and nothing has to be scrolled. */
export function FitBox({ children, watch, max = 1 }: { children: ReactNode; watch: unknown; max?: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return undefined;
    const fit = () => {
      for (let size = max * 100; size >= 40; size -= 5) {
        content.style.fontSize = `${size / 100}em`;
        if (content.scrollHeight <= box.clientHeight + 1 && content.scrollWidth <= box.clientWidth + 1) return;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [watch, max]);
  return <div ref={outer} className="tvx-fit"><div ref={inner}>{children}</div></div>;
}

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  const Icon = TONE_ICON[tone];
  return <span className={`tvx-pill tone-${tone}`}>{tone === "neutral" ? null : <Icon aria-hidden="true" />}{children}</span>;
}

/* ---------------------------- slide frame ---------------------------- */

export function TvSlide({ category, page, pageCount, isEmpty, data, profile }: {
  category: TvCategory; page: number; pageCount: number; isEmpty: boolean; data: DisplayDataResponse; profile: DisplayProfileConfig;
}) {
  const words = TV_SLIDES[category];
  if (category === "daily_briefing" && !isEmpty) return <Briefing data={data} />;
  return (
    <div className="tvx-slide">
      <header className="tvx-head">
        <div><h1>{words.title}</h1>{words.text ? <p>{words.text}</p> : null}</div>
        {pageCount > 1 ? <span className="tvx-page">{page + 1} von {pageCount}</span> : null}
      </header>
      {isEmpty ? <TvEmpty good={category === "escalations" || category === "weekly_actions"} text={words.empty} /> : <Body category={category} page={page} data={data} profile={profile} />}
    </div>
  );
}

export function TvEmpty({ text, good }: { text: string; good?: boolean }) {
  const Icon = good ? Check : Info;
  return <div className="tvx-empty"><span className={`tvx-disc tone-${good ? "good" : "info"}`}><Icon aria-hidden="true" /></span><b>{text}</b></div>;
}

function Body({ category, page, data, profile }: { category: TvCategory; page: number; data: DisplayDataResponse; profile: DisplayProfileConfig }) {
  const zone = data.shiftOverview.timeZone || "Europe/Berlin";
  switch (category) {
    case "shift_overview": return <Shifts groups={data.shiftOverview.groups} timeZone={zone} />;
    case "shift_early": case "shift_late": case "shift_night": {
      const slot = data.shiftOverview.singleShifts?.[category];
      return slot ? <Shifts groups={[slot.group]} timeZone={zone} isNext={slot.isNext} /> : null;
    }
    case "operational_performance": return <Kpis kpis={kpiPages(data.kpis.operational as TvKpi[], profile.maxKpisPerSlide)[page] ?? []} />;
    case "workforce_performance": return <Kpis kpis={kpiPages(data.kpis.workforce as TvKpi[], profile.maxKpisPerSlide)[page] ?? []} />;
    case "shift_handover": return <Entries category={category} items={(data.handovers.pages[page] ?? []).map(noteEntry)} />;
    case "escalations": return <Entries category={category} items={(data.escalations.pages[page] ?? []).map((row) => escalationEntry(row))} />;
    case "continuous_improvement": return <Entries category={category} items={(data.ideas.pages[page] ?? []).map(ideaEntry)} />;
    case "weekly_actions": return <Entries category={category} items={(data.weeklyActions.pages[page] ?? []).map((row) => taskEntry(row))} />;
    case "meeting": return <Meeting topics={data.meeting?.pages[page] ?? []} />;
    default: return null;
  }
}

/* ------------------------------ briefing ------------------------------ */

const SHOWN_POINTS = 5;

function Briefing({ data }: { data: DisplayDataResponse }) {
  const points = attentionPoints(data);
  const head = headline(points);
  const Icon = TONE_ICON[head.tone];
  const kpis = allKpis(data);
  const groups = data.shiftOverview.groups;
  const zone = data.shiftOverview.timeZone || "Europe/Berlin";
  return (
    <div className="tvx-slide">
      <header className={`tvx-head tvx-brief-head tone-${head.tone}`}>
        <span className="tvx-disc is-big"><Icon aria-hidden="true" /></span>
        <div><h1>{head.title}</h1><p>{dutySentence(groups)}</p></div>
      </header>
      <FitBox watch={data} max={1.2}>
        <div className="tvx-brief">
          <section className="tvx-card">
            <h2>Darum kümmern wir uns</h2>
            {points.length === 0 ? <TvEmpty good text="Keine offenen Probleme, keine überfälligen Aufgaben, alle Ziele erreicht." /> : (
              <ul className="tvx-points">
                {points.slice(0, SHOWN_POINTS).map((point, i) => {
                  const PointIcon = POINT_ICON[point.kind];
                  return <li key={i} className={`tone-${point.tone}`}><span className="tvx-disc"><PointIcon aria-hidden="true" /></span><div><b>{point.title}</b>{point.text ? <small>{point.text}</small> : null}</div></li>;
                })}
              </ul>
            )}
            {points.length > SHOWN_POINTS ? <p className="tvx-rest">und {points.length - SHOWN_POINTS} weitere</p> : null}
          </section>
          <section className="tvx-card">
            <h2>Unser Team heute</h2>
            {groups.length === 0 ? <TvEmpty text="Zurzeit ist niemand eingeplant." /> : (
              <ul className="tvx-duty">{groups.map((group) => <DutyRow key={group.shiftType} group={group} timeZone={zone} />)}</ul>
            )}
          </section>
          {kpis.length ? (
            <section className="tvx-tally">
              <h2>Unsere Ziele</h2>
              {(["good", "warning", "critical"] as const).map((status) => {
                const count = kpis.filter((entry) => entry.status === status).length;
                return <span key={status} className={`tone-${status} ${count ? "" : "is-zero"}`}><b>{count}</b>{KPI_WORDS[status].de}</span>;
              })}
            </section>
          ) : null}
        </div>
      </FitBox>
    </div>
  );
}

function shiftPhase(group: TvShiftGroup, now: number, isNext = false) {
  const countdown = group.windowStart && group.windowEnd ? getShiftCountdown(group.windowStart, group.windowEnd, now) : null;
  if (!countdown) return { live: false, progress: 0, text: "" };
  if (countdown.phase === "active") return { live: true, progress: countdown.progress, text: `läuft noch ${spanWords(countdown.remainingMs)}` };
  if (countdown.phase === "ended") return { live: false, progress: 1, text: "beendet" };
  return { live: false, progress: 0, text: `${isNext ? "nächster Beginn" : "beginnt"} in ${spanWords(countdown.remainingMs)}` };
}

function shiftTimes(group: TvShiftGroup, timeZone: string): string {
  const time = group.windowStart && group.windowEnd ? formatShiftWindow(group.windowStart, group.windowEnd, timeZone) : null;
  return time ? `${time.from} bis ${time.to} Uhr` : "";
}

function DutyRow({ group, timeZone }: { group: TvShiftGroup; timeZone: string }) {
  const phase = shiftPhase(group, useNow(15_000));
  const Icon = SHIFT_ICON[group.shiftType] ?? Sparkles;
  return (
    <li>
      <span className={`tvx-disc sh-${group.shiftType}`}><Icon aria-hidden="true" /></span>
      <div><b>{group.label}</b><small>{shiftTimes(group, timeZone)}</small></div>
      <div className="tvx-duty-count"><b>{group.members.length}</b><small className={phase.live ? "is-live" : ""}>{phase.text}</small></div>
    </li>
  );
}

/* ------------------------------- shifts ------------------------------- */

function Shifts({ groups, timeZone, isNext }: { groups: TvShiftGroup[]; timeZone: string; isNext?: boolean }) {
  // A large team gets more room, but every shift stays readable.
  const columns = groups.map((group) => `minmax(20em, ${(1 + Math.min(1.4, group.members.length / 14)).toFixed(2)}fr)`).join(" ");
  return (
    <FitBox watch={groups} max={1.45}>
      <div className="tvx-shifts" style={{ "--cols": columns } as React.CSSProperties}>
        {groups.map((group) => <ShiftColumn key={group.shiftType} group={group} timeZone={timeZone} isNext={isNext} />)}
      </div>
    </FitBox>
  );
}

function ShiftColumn({ group, timeZone, isNext }: { group: TvShiftGroup; timeZone: string; isNext?: boolean }) {
  const phase = shiftPhase(group, useNow(15_000), isNext);
  const Icon = SHIFT_ICON[group.shiftType] ?? Sparkles;
  return (
    <section className={`tvx-shift ${phase.live ? "is-live" : ""}`} data-shift={group.shiftType}>
      <header>
        <span className={`tvx-disc sh-${group.shiftType}`}><Icon aria-hidden="true" /></span>
        <div><h2>{group.label}</h2><p>{shiftTimes(group, timeZone)}</p></div>
        <strong>{group.members.length}</strong>
      </header>
      <div className="tvx-bar"><i style={{ transform: `scaleX(${phase.progress})` }} /></div>
      <p className="tvx-phase">{phase.live ? <i aria-hidden="true" /> : null}{phase.live ? `Jetzt im Dienst, ${phase.text}` : phase.text}</p>
      <ul>
        {group.members.map((member, i) => <li key={`${member.employeeName}-${i}`}><b>{member.employeeName || "Name ausgeblendet"}</b>{member.roles[0] ? <small>{member.roles[0]}</small> : null}</li>)}
      </ul>
    </section>
  );
}

/* -------------------------------- KPIs -------------------------------- */

function Kpis({ kpis }: { kpis: TvKpi[] }) {
  return (
    <FitBox watch={kpis} max={kpis.length <= 2 ? 1.4 : 1.15}>
      <div className="tvx-kpis" data-count={Math.min(6, kpis.length)}>{kpis.map((entry) => <KpiTile key={entry.kpi.id} entry={entry} />)}</div>
    </FitBox>
  );
}

function KpiTile({ entry }: { entry: TvKpi }) {
  const { kpi, history } = entry;
  const words = KPI_WORDS[entry.status] ?? KPI_WORDS.not_evaluated;
  const goal = goalPhrase(kpi, true);
  const value = num(entry.currentPeriod?.value);
  const change = changeWords(entry);
  return (
    <article className={`tvx-kpi tone-${words.tone}`}>
      <header><h2>{kpi.name}</h2><Pill tone={words.tone}>{words.de}</Pill></header>
      {kpi.description ? <p className="tvx-kpi-text">{kpi.description}</p> : null}
      <div className="tvx-kpi-value">
        <strong>{value === null ? "–" : <AnimatedNumber value={value} initialRatio={0.85} format={(v) => formatKpi(v, kpi, true)} />}</strong>
        <div>
          {goal ? <b>Ziel: {goal}</b> : null}
          <small className={change.better === true ? "is-better" : change.better === false ? "is-worse" : ""}>{change.text || monthWord(entry.currentPeriod?.periodStart, true)}</small>
        </div>
      </div>
      <Trend history={history} target={num(kpi.targetValue)} />
      {entry.stale ? <p className="tvx-stale">Letzter Wert: {monthWord(entry.currentPeriod?.periodStart, true)}</p> : null}
    </article>
  );
}

function Trend({ history, target }: { history: TvKpi["history"]; target: number | null }) {
  if (!history || history.length < 2) return <div className="tvx-trend is-empty">Der Verlauf erscheint ab dem zweiten Monat.</div>;
  const values = history.map((point) => Number(point.value));
  const all = target === null ? values : [...values, target];
  const min = Math.min(...all);
  const span = Math.max(...all) - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 90 - ((v - min) / span) * 78;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join("");
  const last = y(values[values.length - 1]);
  return (
    <div className="tvx-trend">
      <div className="tvx-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path className="area" d={`${line}L100 100L0 100Z`} />
          {target !== null ? <path className="goal" d={`M0 ${y(target)}H100`} /> : null}
          <path className="line" d={line} />
        </svg>
        <i style={{ top: `${last}%` }} />
        {target !== null ? <span style={{ top: `${y(target)}%` }}>Ziel</span> : null}
      </div>
      <footer><span>{monthWord(history[0].periodStart, true, true)}</span><span>{monthWord(history[history.length - 1].periodStart, true, true)}</span></footer>
    </div>
  );
}

/* ------------------------------- entries ------------------------------ */

function Entries({ items, category }: { items: TvEntry[]; category: TvCategory }) {
  return (
    <FitBox watch={items.map((item) => item.title).join("|")} max={1.4}>
      <ul className="tvx-entries" data-few={items.length < 3 || undefined}>
        {items.map((item, i) => {
          const Icon = ENTRY_ICON[category] ?? TONE_ICON[item.tone];
          return (
            <li key={i} className={`tone-${item.tone}`}>
              <span className="tvx-disc"><Icon aria-hidden="true" /></span>
              <div><h2>{item.title}</h2>{item.text ? <p>{item.text}</p> : null}</div>
              <div className="tvx-entry-side"><span>{item.pills.map((pill) => <Pill key={pill.label} tone={pill.tone}>{pill.label}</Pill>)}</span>{item.side ? <small>{item.side}</small> : null}</div>
            </li>
          );
        })}
      </ul>
    </FitBox>
  );
}

/* ------------------------------- meeting ------------------------------ */

function Meeting({ topics }: { topics: TvMeetingTopic[] }) {
  return (
    <FitBox watch={topics} max={1.3}>
      <div className="tvx-meet" data-count={topics.length}>
        {topics.map((topic) => (
          <article key={topic.id}>
            <header><h2>{topic.title}</h2><small>Meeting {dayWord(topic.meetingDate, true)}</small></header>
            {topic.more > 0 ? <p className="tvx-meet-more">{topic.more === 1 ? "Ein früherer Beitrag steht" : `${topic.more} frühere Beiträge stehen`} in ODIN GO unter Meeting.</p> : null}
            <ul>
              {topic.entries.map((entry, i) => (
                <li key={i} className={entry.kind === "update" ? "is-update" : ""}>
                  <div>{entry.kind === "update" ? <em><RefreshCw aria-hidden="true" />Update {dayWord(entry.createdAt, true)}</em> : null}{entry.speaker ? <b>{entry.speaker}</b> : null}</div>
                  <p>{entry.body}</p>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </FitBox>
  );
}
