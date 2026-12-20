import { useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { EnterpriseCard } from "../layout/EnterpriseLayout";
import { FieldHelp } from "./OpsUi";
import { useLanguage } from "../../context/LanguageContext";
import { adminQueryAuditLog, type AuditLogEntry } from "../../api/operations";

const DOMAINS = ["", "kpi_definition", "kpi_value", "escalation", "idea", "handover", "weekly_action", "display", "display_profile"];

export default function AuditLogView() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [domain, setDomain] = useState("");
  const [actor, setActor] = useState("");
  const [loading, setLoading] = useState(true);

  async function reload() {
    setLoading(true);
    setEntries(await adminQueryAuditLog({ domain: domain || undefined, actor: actor || undefined }));
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground" value={domain} onChange={(e) => setDomain(e.target.value)}>
          {DOMAINS.map((d) => <option key={d} value={d}>{d || (isGerman ? "Alle Bereiche" : "All domains")}</option>)}
        </select>
        <FieldHelp text={isGerman ? "Zeigt nur Protokolleinträge eines Bereichs, z. B. KPI-Werte oder Eskalationen. „Alle Bereiche“ zeigt alles." : "Shows only log entries of one area, e.g. KPI values or escalations. „All domains“ shows everything."} />
        <input className="rounded-md border border-border/40 bg-background/80 px-2 py-1.5 text-sm text-foreground" placeholder={isGerman ? "Akteur" : "Actor"} value={actor} onChange={(e) => setActor(e.target.value)} />
        <FieldHelp text={isGerman ? "Name oder Benutzerkennung der Person, deren Aktionen du sehen willst. Leer lassen, um alle Akteure anzuzeigen." : "Name or user ID of the person whose actions you want to see. Leave empty to show all actors."} />
        <button type="button" onClick={() => void reload()} className="inline-flex items-center gap-1.5 rounded-lg border border-border/40 bg-background/80 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <Search className="h-3.5 w-3.5" /> {isGerman ? "Filtern" : "Filter"}
        </button>
        <FieldHelp text={isGerman ? "Wendet Bereich und Akteur auf das Protokoll an und lädt die Liste neu. Es wird nichts verändert." : "Applies area and actor to the log and reloads the list. Nothing is changed."} />
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : (
        <EnterpriseCard noPadding>
          <div className="divide-y divide-border/30 text-xs">
            {entries.map((entry) => (
              <div key={entry.id} className="grid grid-cols-[140px_110px_90px_1fr] items-center gap-3 p-2.5">
                <span className="text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</span>
                <span className="font-semibold text-foreground">{entry.domain}</span>
                <span className="text-muted-foreground">{entry.action}</span>
                <span className="truncate text-muted-foreground">{entry.actor} · #{entry.entityId ?? "–"}</span>
              </div>
            ))}
            {entries.length === 0 && <p className="p-4 text-sm text-muted-foreground">{isGerman ? "Keine Einträge." : "No entries."}</p>}
          </div>
        </EnterpriseCard>
      )}
    </div>
  );
}
