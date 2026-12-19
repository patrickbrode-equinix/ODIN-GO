import { useState } from "react";
import { ClipboardList, Gauge, ArrowRightLeft, AlertTriangle, Lightbulb, ListChecks, Tv, ScrollText } from "lucide-react";
import { EnterprisePageShell, EnterpriseHeader } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import QuickUpdate from "../operations/QuickUpdate";
import KpiConfig from "../operations/KpiConfig";
import HandoverAdmin from "../operations/HandoverAdmin";
import EscalationAdmin from "../operations/EscalationAdmin";
import IdeasAdmin from "../operations/IdeasAdmin";
import WeeklyActionsAdmin from "../operations/WeeklyActionsAdmin";
import DisplayConfigAdmin from "../operations/DisplayConfigAdmin";
import AuditLogView from "../operations/AuditLogView";

type AdminTabId = "quick-update" | "kpi-config" | "handovers" | "escalations" | "ideas" | "weekly-actions" | "tv-display" | "audit-log";

export default function OperationsAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [tab, setTab] = useState<AdminTabId>("quick-update");

  const tabs: Array<{ id: AdminTabId; label: string; icon: typeof Gauge }> = [
    { id: "quick-update", label: isGerman ? "Quick Update" : "Quick Update", icon: Gauge },
    { id: "kpi-config", label: isGerman ? "KPI-Konfiguration" : "KPI Configuration", icon: ClipboardList },
    { id: "handovers", label: isGerman ? "Schichtübergabe" : "Shift Handover", icon: ArrowRightLeft },
    { id: "escalations", label: isGerman ? "Eskalationen" : "Escalations", icon: AlertTriangle },
    { id: "ideas", label: isGerman ? "Verbesserungsideen" : "Improvement Ideas", icon: Lightbulb },
    { id: "weekly-actions", label: "Weekly Actions", icon: ListChecks },
    { id: "tv-display", label: isGerman ? "TV-Anzeige" : "TV Display", icon: Tv },
    { id: "audit-log", label: isGerman ? "Audit-Log" : "Audit Log", icon: ScrollText },
  ];

  return (
    <EnterprisePageShell className="overflow-visible" style={{ maxWidth: "none" }}>
      <EnterpriseHeader
        icon={<Gauge className="h-6 w-6 text-indigo-400" />}
        title={isGerman ? "ODIN Operations – Verwaltung" : "ODIN Operations – Management"}
        subtitle={isGerman
          ? "KPIs, Schichtübergabe, Eskalationen, Verbesserungsideen, Weekly Actions und TV-Anzeige zentral verwalten."
          : "Manage KPIs, shift handover, escalations, improvement ideas, weekly actions and the TV display centrally."}
      />
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Operations admin sections">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${tab === id ? "border-indigo-500/60 bg-indigo-600 text-white" : "border-border/40 bg-background/80 text-muted-foreground hover:text-foreground"}`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>
      <div>
        {tab === "quick-update" && <QuickUpdate />}
        {tab === "kpi-config" && <KpiConfig />}
        {tab === "handovers" && <HandoverAdmin />}
        {tab === "escalations" && <EscalationAdmin />}
        {tab === "ideas" && <IdeasAdmin />}
        {tab === "weekly-actions" && <WeeklyActionsAdmin />}
        {tab === "tv-display" && <DisplayConfigAdmin />}
        {tab === "audit-log" && <AuditLogView />}
      </div>
    </EnterprisePageShell>
  );
}
