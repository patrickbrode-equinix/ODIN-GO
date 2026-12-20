import { useEffect, useState } from "react";
import { Loader2, ArrowRightLeft, AlertTriangle, Lightbulb, ListChecks, CalendarClock, Clock } from "lucide-react";
import { PriorityBadge, OverdueBadge } from "./StatusBadge";
import { OpsEmptyState, OpsChip, OPS_ROW, OPS_CARD } from "./OpsUi";
import {
  readHandovers, readEscalations, readIdeas, readWeeklyActions, readShiftOverview,
  type ShiftHandoverEntry, type Escalation, type ImprovementIdea, type WeeklyAction, type ShiftOverview, type ShiftOverviewEntry,
} from "../../api/operations";

type Surface = "extension" | "web";

const LIST_CARD = OPS_CARD;
const DIVIDER = "divide-y divide-white/[0.06]";

/** Thin coloured rail on the left edge of a row, keyed to priority. */
function railClass(priority: string): string {
  if (priority === "critical") return "bg-rose-500";
  if (priority === "high") return "bg-amber-400";
  return "bg-white/10";
}

function useLoaded<T>(loader: () => Promise<T[]>, deps: unknown[]): T[] | null {
  const [rows, setRows] = useState<T[] | null>(null);
  useEffect(() => {
    let active = true;
    setRows(null);
    loader().then((data) => { if (active) setRows(data); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return rows;
}

function Loading() {
  return <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
}

export function HandoverList({ surface, isGerman, compact }: { surface: Surface; isGerman: boolean; compact: boolean }) {
  const rows = useLoaded(() => readHandovers(surface), [surface]);
  if (rows === null) return <Loading />;
  const visible = compact ? rows.slice(0, 6) : rows;
  if (visible.length === 0) return <OpsEmptyState icon={ArrowRightLeft} message={isGerman ? "Keine aktiven Schichtübergaben." : "No active shift handovers."} />;
  return (
    <div className={LIST_CARD}>
      <div className={DIVIDER}>
        {visible.map((item: ShiftHandoverEntry) => (
          <div key={item.id} className={OPS_ROW}>
            <span className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${railClass(item.priority)}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold text-foreground">{item.title}</span>
                <PriorityBadge priority={item.priority} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{item.nextAction}</div>
              {!compact && <div className="mt-1.5 text-[11px] text-muted-foreground/80">{item.category} · {item.targetShift || "all"} · {item.status}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EscalationList({ surface, isGerman, compact }: { surface: Surface; isGerman: boolean; compact: boolean }) {
  const rows = useLoaded(() => readEscalations(surface), [surface]);
  if (rows === null) return <Loading />;
  const visible = compact ? rows.slice(0, 6) : rows;
  if (visible.length === 0) return <OpsEmptyState icon={AlertTriangle} message={isGerman ? "Keine aktiven Eskalationen." : "No active escalations."} />;
  return (
    <div className={LIST_CARD}>
      <div className={DIVIDER}>
        {visible.map((item: Escalation) => {
          const overdue = item.nextUpdateDue ? new Date(item.nextUpdateDue).getTime() < Date.now() && !["resolved", "closed"].includes(item.status) : false;
          return (
            <div key={item.id} className={OPS_ROW}>
              <span className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${railClass(item.priority)}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{item.title}</span>
                  <PriorityBadge priority={item.priority} />
                  {overdue && <OverdueBadge isGerman={isGerman} />}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{item.supportNeeded}</div>
                {!compact && <div className="mt-1.5 text-[11px] text-muted-foreground/80">{isGerman ? "Status" : "Status"}: {item.status}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function IdeasList({ surface, isGerman, compact }: { surface: Surface; isGerman: boolean; compact: boolean }) {
  const rows = useLoaded(() => readIdeas(surface), [surface]);
  if (rows === null) return <Loading />;
  const visible = compact ? rows.slice(0, 6) : rows;
  if (visible.length === 0) return <OpsEmptyState icon={Lightbulb} message={isGerman ? "Noch keine Verbesserungsideen." : "No improvement ideas yet."} />;
  return (
    <div className={LIST_CARD}>
      <div className={DIVIDER}>
        {visible.map((item: ImprovementIdea) => (
          <div key={item.id} className={`${OPS_ROW} justify-between`}>
            <span className="min-w-0 truncate text-sm font-semibold text-foreground">{item.title}</span>
            <OpsChip tone="info" className="capitalize">{item.status.replace(/_/g, " ")}</OpsChip>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Real ODIN-GO shift staffing for today, not a duplicate/manual shift system. Every entry is
 * "Scheduled" — attendance is not cross-referenced, and no absence/sickness reason is ever shown. */
export function ShiftOverviewList({ isGerman, compact }: { isGerman: boolean; compact: boolean }) {
  const [overview, setOverview] = useState<ShiftOverview | null>(null);
  useEffect(() => {
    let active = true;
    readShiftOverview().then((data) => { if (active) setOverview(data); });
    return () => { active = false; };
  }, []);

  if (overview === null) return <Loading />;

  const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(isGerman ? "de-DE" : "en-US", { hour: "2-digit", minute: "2-digit" });

  function Row({ entry }: { entry: ShiftOverviewEntry }) {
    return (
      <div className={`${OPS_ROW} justify-between`}>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{entry.employeeName}</span>
            {entry.roles.length > 0 && (
              <span className="shrink-0 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                {entry.roles.join(", ")}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
            <Clock className="h-3 w-3" />
            {entry.shiftName} ({entry.shortName}) · {formatTime(entry.startsAt)}–{formatTime(entry.endsAt)}
          </div>
        </div>
        <span
          className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide"
          style={{ color: entry.colorHex, backgroundColor: `${entry.colorHex}1f`, border: `1px solid ${entry.colorHex}59` }}
        >
          {entry.shiftCode}
        </span>
      </div>
    );
  }

  const activeList = compact ? overview.active.slice(0, 6) : overview.active;
  const upcomingList = compact ? overview.upcoming.slice(0, 6) : overview.upcoming;

  return (
    <div className="space-y-6">
      <div className="text-[11px] tabular-nums text-muted-foreground">
        {isGerman ? "Geplante Mitarbeitende" : "Scheduled employees"} · {isGerman ? "Stand" : "As of"} {formatTime(overview.asOf)}
      </div>
      <div>
        <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
          {isGerman ? "Aktuell im Dienst" : "Currently on shift"} <span className="tabular-nums text-muted-foreground">({overview.counts.active})</span>
        </div>
        {activeList.length === 0 ? (
          <OpsEmptyState icon={CalendarClock} message={isGerman ? "Aktuell niemand im Dienst." : "No one currently on shift."} />
        ) : (
          <div className={LIST_CARD}><div className={DIVIDER}>{activeList.map((e, i) => <Row key={`${e.employeeName}-${i}`} entry={e} />)}</div></div>
        )}
      </div>
      {!compact && (
        <div>
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-400" aria-hidden="true" />
            {isGerman ? "Später heute" : "Later today"} <span className="tabular-nums text-muted-foreground">({overview.counts.upcoming})</span>
          </div>
          {upcomingList.length === 0 ? (
            <OpsEmptyState icon={CalendarClock} message={isGerman ? "Keine weiteren Schichten heute." : "No further shifts today."} />
          ) : (
            <div className={LIST_CARD}><div className={DIVIDER}>{upcomingList.map((e, i) => <Row key={`${e.employeeName}-${i}`} entry={e} />)}</div></div>
          )}
        </div>
      )}
    </div>
  );
}

export function WeeklyActionsList({ surface, isGerman, compact }: { surface: Surface; isGerman: boolean; compact: boolean }) {
  const rows = useLoaded(() => readWeeklyActions(surface), [surface]);
  if (rows === null) return <Loading />;
  const visible = compact ? rows.slice(0, 6) : rows;
  if (visible.length === 0) return <OpsEmptyState icon={ListChecks} message={isGerman ? "Keine offenen Weekly Actions." : "No open weekly actions."} />;
  return (
    <div className={LIST_CARD}>
      <div className={DIVIDER}>
        {visible.map((item: WeeklyAction) => (
          <div key={item.id} className={OPS_ROW}>
            <span className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${item.overdue ? "bg-amber-400" : railClass(item.priority)}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold text-foreground">{item.title}</span>
                <PriorityBadge priority={item.priority} />
                {item.overdue && <OverdueBadge isGerman={isGerman} />}
              </div>
              <div className="mt-1.5 text-[11px] tabular-nums text-muted-foreground">{isGerman ? "Fällig" : "Due"} {item.dueDate} · {item.status}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
