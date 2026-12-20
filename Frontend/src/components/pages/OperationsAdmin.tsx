import { useState } from "react";
import { ClipboardList, Gauge, AlertTriangle, ListChecks, Tv, ScrollText } from "lucide-react";
import { EnterprisePageShell, EnterpriseHeader } from "../layout/EnterpriseLayout";
import { useLanguage } from "../../context/LanguageContext";
import QuickUpdate from "../operations/QuickUpdate";
import { OPS_SEGMENT_GROUP, opsTabClass } from "../operations/OpsUi";
import KpiConfig from "../operations/KpiConfig";
import KpiComparisonAdmin from "../operations/KpiComparisonAdmin";
import EscalationAdmin from "../operations/EscalationAdmin";
import WeeklyActionsAdmin from "../operations/WeeklyActionsAdmin";
import DisplayConfigAdmin from "../operations/DisplayConfigAdmin";
import AuditLogView from "../operations/AuditLogView";

type AdminTabId = "quick-update" | "kpi-config" | "escalations" | "weekly-actions" | "tv-display" | "audit-log";

export default function OperationsAdmin() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [tab, setTab] = useState<AdminTabId>("quick-update");

  const tabs: Array<{ id: AdminTabId; label: string; icon: typeof Gauge }> = [
    { id: "quick-update", label: isGerman ? "Quick Update" : "Quick Update", icon: Gauge },
    { id: "kpi-config", label: isGerman ? "KPI-Konfiguration" : "KPI Configuration", icon: ClipboardList },
    { id: "escalations", label: isGerman ? "Eskalationen" : "Escalations", icon: AlertTriangle },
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
          ? "KPIs, Eskalationen, Weekly Actions und TV-Anzeige zentral verwalten. Schichtübergabe und Verbesserungsideen pflegt jeder im Dashboard."
          : "Manage KPIs, escalations, weekly actions and the TV display centrally. Everyone maintains shift handover and improvement ideas in the dashboard."}
      />
      <div className={OPS_SEGMENT_GROUP} role="tablist" aria-label="Operations admin sections">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={opsTabClass(tab === id)}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>
      <div>
        {tab === "quick-update" && <QuickUpdate />}
        {tab === "kpi-config" && (
          <div className="space-y-6">
            <KpiConfig />
            <KpiComparisonAdmin />
          </div>
        )}
        {tab === "escalations" && <EscalationAdmin />}
        {tab === "weekly-actions" && <WeeklyActionsAdmin />}
        {tab === "tv-display" && <DisplayConfigAdmin />}
        {tab === "audit-log" && <AuditLogView />}
      </div>
    </EnterprisePageShell>
  );
}
