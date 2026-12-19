import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { PriorityBadge, OverdueBadge } from "./StatusBadge";
import {
  readHandovers, readEscalations, readIdeas, readWeeklyActions, readShiftOverview,
  type ShiftHandoverEntry, type Escalation, type ImprovementIdea, type WeeklyAction, type ShiftOverview, type ShiftOverviewEntry,
} from "../../api/operations";

type Surface = "extension" | "web";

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
  return <div className="flex items-center justify-center py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
}

export function HandoverList({ surface, isGerman, compact }: { surface: Surface; isGerman: boolean; compact: boolean }) {
  const rows = useLoaded(() => readHandovers(surface), [surface]);
  if (rows === null) return <Loading />;
  const visible = compact ? rows.slice(0, 6) : rows;
  if (visible.length === 0) return <p className="text-sm text-muted-foreground">{isGerman ? "Keine aktiven Schichtübergaben." : "No active shift handovers."}</p>;
  return (
    <EnterpriseCard noPadding>
      <div className="divide-y divide-border/30">
        {visible.map((item: ShiftHandoverEntry) => (
          <div key={item.id} className="p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground">{item.title}</span>
              <PriorityBadge priority={item.priority} />
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">{item.nextAction}</div>
            {!compact && <div className="mt-1 text-[11px] text-muted-foreground">{item.category} · {item.targetShift || "all"} · {item.status}</div>}
          </div>
        ))}
      </div>
    </EnterpriseCard>
  );
}

export function EscalationList({ surface, isGerman, compact }: { surface: Surface; isGerman: boolean; compact: boolean }) {
  const rows = useLoaded(() => readEscalations(surface), [surface]);
  if (rows === null) return <Loading />;
  const visible = compact ? rows.slice(0, 6) : rows;
  if (visible.length === 0) return <p className="text-sm text-muted-foreground">{isGerman ? "Keine aktiven Eskalationen." : "No active escalations."}</p>;
  return (
    <EnterpriseCard noPadding>
      <div className="divide-y divide-border/30">
        {visible.map((item: Escalation) => {
          const overdue = item.nextUpdateDue ? new Date(item.nextUpdateDue).getTime() < Date.now() && !["resolved", "closed"].includes(item.status) : false;
          return (
            <div key={item.id} className="p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">{item.title}</span>
                <div className="flex gap-1.5"><PriorityBadge priority={item.priority} />{overdue && <OverdueBadge isGerman={isGerman} />}</div>
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">{item.supportNeeded}</div>
              {!compact && <div className="mt-1 text-[11px] text-muted-foreground">{isGerman ? "Status" : "Status"}: {item.status}</div>}
            </div>
          );
        })}
      </div>
    </EnterpriseCard>
  );
}

export function IdeasList({ surface, isGerman, compact }: { surface: Surface; isGerman: boolean; compact: boolean }) {
  const rows = useLoaded(() => readIdeas(surface), [surface]);
  if (rows === null) return <Loading />;
  const visible = compact ? rows.slice(0, 6) : rows;
  if (visible.length === 0) return <p className="text-sm text-muted-foreground">{isGerman ? "Noch keine Verbesserungsideen." : "No improvement ideas yet."}</p>;
  return (
    <EnterpriseCard noPadding>
      <div className="divide-y divide-border/30">
        {visible.map((item: ImprovementIdea) => (
          <div key={item.id} className="flex items-center justify-between gap-2 p-3">
            <span className="text-sm font-semibold text-foreground">{item.title}</span>
            <span className="text-[11px] capitalize text-muted-foreground">{item.status.replace(/_/g, " ")}</span>
          </div>
        ))}
      </div>
    </EnterpriseCard>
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
      <div className="flex items-center justify-between gap-2 p-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">
            {entry.employeeName}
            {entry.roles.length > 0 && (
              <span className="ml-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-400">
                {entry.roles.join(", ")}
              </span>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground">{entry.shiftName} ({entry.shortName}) · {formatTime(entry.startsAt)}–{formatTime(entry.endsAt)}</div>
        </div>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
          style={{ color: entry.colorHex, backgroundColor: `${entry.colorHex}1a`, border: `1px solid ${entry.colorHex}4d` }}
        >
          {entry.shiftCode}
        </span>
      </div>
    );
  }

  const activeList = compact ? overview.active.slice(0, 6) : overview.active;
  const upcomingList = compact ? overview.upcoming.slice(0, 6) : overview.upcoming;

  return (
    <div className="space-y-4">
      <div className="text-[11px] text-muted-foreground">
        {isGerman ? "Geplante Mitarbeitende" : "Scheduled employees"} · {isGerman ? "Stand" : "As of"} {formatTime(overview.asOf)}
      </div>
      <div>
        <div className="mb-2 text-xs font-semibold text-foreground">{isGerman ? "Aktuell im Dienst" : "Currently on shift"} ({overview.counts.active})</div>
        {activeList.length === 0 ? (
          <p className="text-sm text-muted-foreground">{isGerman ? "Aktuell niemand im Dienst." : "No one currently on shift."}</p>
        ) : (
          <EnterpriseCard noPadding><div className="divide-y divide-border/30">{activeList.map((e, i) => <Row key={`${e.employeeName}-${i}`} entry={e} />)}</div></EnterpriseCard>
        )}
      </div>
      {!compact && (
        <div>
          <div className="mb-2 text-xs font-semibold text-foreground">{isGerman ? "Später heute" : "Later today"} ({overview.counts.upcoming})</div>
          {upcomingList.length === 0 ? (
            <p className="text-sm text-muted-foreground">{isGerman ? "Keine weiteren Schichten heute." : "No further shifts today."}</p>
          ) : (
            <EnterpriseCard noPadding><div className="divide-y divide-border/30">{upcomingList.map((e, i) => <Row key={`${e.employeeName}-${i}`} entry={e} />)}</div></EnterpriseCard>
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
  if (visible.length === 0) return <p className="text-sm text-muted-foreground">{isGerman ? "Keine offenen Weekly Actions." : "No open weekly actions."}</p>;
  return (
    <EnterpriseCard noPadding>
      <div className="divide-y divide-border/30">
        {visible.map((item: WeeklyAction) => (
          <div key={item.id} className="p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground">{item.title}</span>
              <div className="flex gap-1.5"><PriorityBadge priority={item.priority} />{item.overdue && <OverdueBadge isGerman={isGerman} />}</div>
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{isGerman ? "Fällig" : "Due"} {item.dueDate} · {item.status}</div>
          </div>
        ))}
      </div>
    </EnterpriseCard>
  );
}
