import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, Gauge } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { PageGuard } from "../../router/PageGuard";

const AdminSettings = lazy(() => import("./AdminSettings"));
const OperationsAdmin = lazy(() => import("./OperationsAdmin"));

type SettingsSection = "dienstplan" | "operations";

function SectionLoader() {
  return <div className="flex h-40 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" /></div>;
}

export default function OdinSettings() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [params, setParams] = useSearchParams();
  const section: SettingsSection = params.get("bereich") === "operations" ? "operations" : "dienstplan";

  const sections: Array<{ id: SettingsSection; label: string; icon: typeof Gauge }> = [
    { id: "dienstplan", label: isGerman ? "Dienstplan" : "Shift plan", icon: CalendarDays },
    { id: "operations", label: "Operations", icon: Gauge },
  ];

  const selectSection = (next: SettingsSection) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set("bereich", next);
    setParams(nextParams, { replace: true });
  };

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={isGerman ? "Einstellungsbereiche" : "Settings sections"}>
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            onClick={() => selectSection(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${section === id ? "border-indigo-500/60 bg-indigo-600 text-white" : "border-border/40 bg-background/80 text-muted-foreground hover:text-foreground"}`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>
      <Suspense fallback={<SectionLoader />}>
        {section === "dienstplan" ? (
          <PageGuard pageKey="admin_settings" min="write"><AdminSettings /></PageGuard>
        ) : (
          <PageGuard pageKey="operations_admin" min="write"><OperationsAdmin /></PageGuard>
        )}
      </Suspense>
    </div>
  );
}
