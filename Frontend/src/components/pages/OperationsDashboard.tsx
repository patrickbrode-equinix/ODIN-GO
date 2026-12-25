import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import EntryBoard from "../operations/EntryBoard";
import KpiBoard from "../operations/KpiBoard";
import MeetingBoard from "../operations/MeetingBoard";
import TodayBoard, { TeamPage } from "../operations/TodayBoard";

export type DashboardTab = "overview" | "shift-overview" | "kpis" | "operational" | "workforce" | "escalations" | "ideas" | "weekly-actions" | "notes" | "meeting";

/** One Operations page per address; the menu above the page switches between them. */
export default function OperationsDashboard({ view = "overview" }: { view?: DashboardTab }) {
  const { isWebSession, canAccess, isAuthenticated, getLevel } = useAuth();
  const { language } = useLanguage();
  const isGerman = language === "de";
  const surface = isWebSession ? "web" as const : "extension" as const;
  const canWrite = isAuthenticated && canAccess("operations_admin") && getLevel("operations_admin") === "write";
  const common = { surface, isGerman, canWrite };
  return (
    <div className="ops-page">
      {view === "overview" && <TodayBoard surface={surface} isGerman={isGerman} />}
      {view === "shift-overview" && <TeamPage isGerman={isGerman} />}
      {view === "kpis" && <KpiBoard {...common} />}
      {(view === "operational" || view === "workforce") && <KpiBoard key={view} {...common} area={view} />}
      {view === "escalations" && <EntryBoard key={view} {...common} kind="problems" />}
      {view === "weekly-actions" && <EntryBoard key={view} {...common} kind="tasks" />}
      {view === "ideas" && <EntryBoard key={view} {...common} kind="ideas" />}
      {view === "meeting" && <MeetingBoard isGerman={isGerman} />}
      {view === "notes" && <EntryBoard key={view} {...common} kind="notes" />}
    </div>
  );
}
