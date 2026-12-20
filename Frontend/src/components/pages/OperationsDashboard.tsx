import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Gauge, ClipboardList, Users, ArrowRightLeft, AlertTriangle, Lightbulb, ListChecks, CalendarClock } from "lucide-react";
import { EnterprisePageShell, EnterpriseHeader, EnterpriseCard } from "../layout/EnterpriseLayout";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import KpiStatusGrid from "../operations/KpiStatusGrid";
import { HandoverList, EscalationList, IdeasList, WeeklyActionsList, ShiftOverviewList } from "../operations/OperationsLists";
import { readKpis, readHandovers, readEscalations, readWeeklyActions, readShiftOverview, type KpiOverviewEntry } from "../../api/operations";

export type DashboardTab = "overview" | "shift-overview" | "operational" | "workforce" | "handover" | "escalations" | "ideas" | "weekly-actions";

const TAB_ROUTE: Record<DashboardTab, string> = {
  overview: "operations/overview",
  "shift-overview": "operations/shift-overview",
  operational: "operations/operational",
  workforce: "operations/workforce",
  handover: "handover",
  escalations: "operations/escalations",
  ideas: "operations/ideas",
  "weekly-actions": "operations/weekly-actions",
};

export default function OperationsDashboard({ view }: { view?: DashboardTab } = {}) {
  const { isWebSession } = useAuth();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const isGerman = language === "de";
  // Embedded in the Jarvis/Chrome extension side panel: a compact view. A
  // standalone web (manager) session gets the fuller dashboard — same data,
  // different density, per the spec's three information layers.
  const compact = !isWebSession;
  const surface: "extension" | "web" = isWebSession ? "web" : "extension";
  const [internalTab, setInternalTab] = useState<DashboardTab>("overview");
  const tab = view ?? internalTab;
  const selectTab = (next: DashboardTab) => {
    if (view) navigate(`/odin-go/${TAB_ROUTE[next]}`);
    else setInternalTab(next);
  };

  const tabs: Array<{ id: DashboardTab; label: string; icon: typeof Gauge }> = [
    { id: "overview", label: isGerman ? "Übersicht" : "Overview", icon: Gauge },
    { id: "shift-overview", label: isGerman ? "Schichtübersicht" : "Shift Overview", icon: CalendarClock },
    { id: "operational", label: isGerman ? "Operative Performance" : "Operational Performance", icon: ClipboardList },
    { id: "workforce", label: "Workforce", icon: Users },
    { id: "handover", label: isGerman ? "Schichtübergabe" : "Shift Handover", icon: ArrowRightLeft },
    { id: "escalations", label: isGerman ? "Eskalationen" : "Escalations", icon: AlertTriangle },
    { id: "ideas", label: isGerman ? "Ideen" : "Ideas", icon: Lightbulb },
    { id: "weekly-actions", label: "Weekly Actions", icon: ListChecks },
  ];

  return (
    <EnterprisePageShell className="overflow-visible" style={compact ? undefined : { maxWidth: "none" }}>
      <EnterpriseHeader
        icon={<Gauge className="h-6 w-6 text-indigo-400" />}
        title="ODIN Operations"
        subtitle={isGerman
          ? "KPIs, Schichtübergabe, Eskalationen, Verbesserungsideen und Weekly Actions auf einen Blick."
          : "KPIs, shift handover, escalations, improvement ideas and weekly actions at a glance."}
      />
      {!view && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Operations dashboard sections">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => selectTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${tab === id ? "border-indigo-500/60 bg-indigo-600 text-white" : "border-border/40 bg-background/80 text-muted-foreground hover:text-foreground"}`}>
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      )}
      <div>
        {tab === "overview" && <OperationsOverview surface={surface} isGerman={isGerman} compact={compact} onNavigate={selectTab} />}
        {tab === "shift-overview" && <ShiftOverviewList isGerman={isGerman} compact={false} />}
        {tab === "operational" && <KpiStatusGrid surface={surface} category="operational" isGerman={isGerman} compact={compact} />}
        {tab === "workforce" && <KpiStatusGrid surface={surface} category="workforce" isGerman={isGerman} compact={compact} />}
        {tab === "handover" && <HandoverList surface={surface} isGerman={isGerman} compact={false} />}
        {tab === "escalations" && <EscalationList surface={surface} isGerman={isGerman} compact={false} />}
        {tab === "ideas" && <IdeasList surface={surface} isGerman={isGerman} compact={false} />}
        {tab === "weekly-actions" && <WeeklyActionsList surface={surface} isGerman={isGerman} compact={false} />}
      </div>
    </EnterprisePageShell>
  );
}

/** One compact summary, not a repeat of every list in full — just counts plus the most urgent items. */
function OperationsOverview({ surface, isGerman, compact, onNavigate }: { surface: "extension" | "web"; isGerman: boolean; compact: boolean; onNavigate: (tab: DashboardTab) => void }) {
  const [kpis, setKpis] = useState<KpiOverviewEntry[] | null>(null);
  const [onShiftCount, setOnShiftCount] = useState<number | null>(null);
  const [handoverCount, setHandoverCount] = useState<number | null>(null);
  const [escalationCount, setEscalationCount] = useState<number | null>(null);
  const [overdueActionCount, setOverdueActionCount] = useState<number | null>(null);

  useEffect(() => {
    readKpis(surface).then(setKpis);
    readShiftOverview().then((overview) => setOnShiftCount(overview.counts.active));
    readHandovers(surface).then((rows) => setHandoverCount(rows.filter((r) => r.status === "open" || r.status === "in_progress").length));
    readEscalations(surface).then((rows) => setEscalationCount(rows.filter((r) => !["resolved", "closed"].includes(r.status)).length));
    readWeeklyActions(surface).then((rows) => setOverdueActionCount(rows.filter((r) => r.overdue).length));
  }, [surface]);

  const kpiOffTarget = kpis ? kpis.filter((k) => k.status === "warning" || k.status === "critical").length : null;

  return (
    <div className="space-y-4">
      <div className={`grid gap-3 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-5"}`}>
        <SummaryTile label={isGerman ? "Aktuell im Dienst" : "Currently on shift"} value={onShiftCount} tone="neutral" onClick={() => onNavigate("shift-overview")} />
        <SummaryTile label={isGerman ? "KPIs außerhalb Ziel" : "KPIs off target"} value={kpiOffTarget} tone={kpiOffTarget ? (kpiOffTarget > 0 ? "warning" : "good") : "neutral"} onClick={() => onNavigate("operational")} />
        <SummaryTile label={isGerman ? "Offene Übergaben" : "Open handovers"} value={handoverCount} tone="neutral" onClick={() => onNavigate("handover")} />
        <SummaryTile label={isGerman ? "Aktive Eskalationen" : "Active escalations"} value={escalationCount} tone={escalationCount ? (escalationCount > 0 ? "critical" : "good") : "neutral"} onClick={() => onNavigate("escalations")} />
        <SummaryTile label={isGerman ? "Überfällige Weekly Actions" : "Overdue weekly actions"} value={overdueActionCount} tone={overdueActionCount ? (overdueActionCount > 0 ? "warning" : "good") : "neutral"} onClick={() => onNavigate("weekly-actions")} />
      </div>
      {!compact && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-xs font-semibold text-foreground">{isGerman ? "Eskalationen (Ausschnitt)" : "Escalations (excerpt)"}</div>
            <EscalationList surface={surface} isGerman={isGerman} compact />
          </div>
          <div>
            <div className="mb-2 text-xs font-semibold text-foreground">{isGerman ? "Schichtübergabe (Ausschnitt)" : "Shift handover (excerpt)"}</div>
            <HandoverList surface={surface} isGerman={isGerman} compact />
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryTile({ label, value, tone, onClick }: { label: string; value: number | null; tone: "good" | "warning" | "critical" | "neutral"; onClick: () => void }) {
  const toneClass = { good: "text-emerald-400", warning: "text-amber-400", critical: "text-rose-400", neutral: "text-foreground" }[tone];
  return (
    <button type="button" onClick={onClick} className="text-left">
      <EnterpriseCard className="gap-1">
        <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
        <span className={`text-2xl font-bold tabular-nums ${toneClass}`}>{value == null ? "–" : value}</span>
      </EnterpriseCard>
    </button>
  );
}
