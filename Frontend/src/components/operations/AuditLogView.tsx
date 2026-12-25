import { useMemo, useState } from "react";
import { ScrollText } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { adminQueryAuditLog, type AuditLogEntry } from "../../api/operations";
import { say, type Words } from "./opsModel";
import { OpsEmpty, OpsIntro, OpsSkeleton } from "./OpsKit";
import { LoadFailed } from "./TodayBoard";
import { useOpsData } from "./useOpsData";

const DOMAIN: Record<string, Words> = {
  kpi_value: { de: "Wert", en: "Value" }, kpi_definition: { de: "Kennzahl", en: "Key figure" }, kpi_comparison: { de: "Vergleich", en: "Comparison" },
  escalation: { de: "Problem", en: "Problem" }, weekly_action: { de: "Aufgabe", en: "Task" }, idea: { de: "Idee", en: "Idea" }, handover: { de: "Hinweis", en: "Note" }, meeting: { de: "Meeting", en: "Meeting" },
  display_profile: { de: "TV-Ansicht", en: "TV view" }, tv_access: { de: "TV-Zugang", en: "TV access" },
};
const ACTION: Record<string, Words> = {
  create: { de: "angelegt", en: "created" }, update: { de: "geändert", en: "changed" }, delete: { de: "gelöscht", en: "deleted" }, hard_delete: { de: "endgültig gelöscht", en: "deleted for good" },
  publish: { de: "für alle sichtbar gemacht", en: "made visible to everybody" }, status_change: { de: "Stand geändert", en: "status changed" }, archive: { de: "abgelegt", en: "archived" },
};

const nameIn = (value: unknown): string => {
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  return String(record.title || record.name || "");
};

export default function AuditLogView() {
  const { language } = useLanguage();
  const isGerman = language === "de";
  const [domain, setDomain] = useState("");
  const [person, setPerson] = useState("");
  const { data, failed, reload } = useOpsData(() => adminQueryAuditLog({ domain: domain || undefined, limit: 200 }), domain);
  const rows = useMemo(() => (data || []).filter((entry: AuditLogEntry) => entry.actor.toLowerCase().includes(person.trim().toLowerCase())), [data, person]);
  return (
    <>
      <OpsIntro title={isGerman ? "Wer hat was geändert?" : "Who changed what?"} text={isGerman ? "Die letzten 200 Änderungen in Operations, neueste zuerst." : "The last 200 changes in Operations, newest first."} />
      <div className="ops-bar is-start">
        <select className="ops-input is-small" aria-label={isGerman ? "Bereich" : "Area"} value={domain} onChange={(event) => setDomain(event.target.value)}>
          <option value="">{isGerman ? "Alles anzeigen" : "Show everything"}</option>
          {Object.entries(DOMAIN).map(([id, words]) => <option key={id} value={id}>{say(isGerman, words)}</option>)}
        </select>
        <label className="plan-search"><input type="search" placeholder={isGerman ? "Name suchen …" : "Search name …"} value={person} onChange={(event) => setPerson(event.target.value)} /></label>
      </div>
      {failed ? <LoadFailed isGerman={isGerman} onRetry={reload} /> : null}
      {!data ? (failed ? null : <OpsSkeleton rows={4} />) : rows.length === 0 ? <OpsEmpty icon={ScrollText} title={isGerman ? "Keine Änderungen gefunden" : "No changes found"} /> : (
        <div className="ops-card ops-scroll ops-table-pad"><table className="ops-table">
          <thead><tr><th>{isGerman ? "Wann" : "When"}</th><th>{isGerman ? "Wer" : "Who"}</th><th>{isGerman ? "Was" : "What"}</th></tr></thead>
          <tbody>{rows.map((entry) => {
            const name = nameIn(entry.newValue) || nameIn(entry.oldValue);
            return <tr key={entry.id}>
              <td className="is-nowrap">{new Date(entry.createdAt).toLocaleString(isGerman ? "de-DE" : "en-US", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
              <td>{entry.actor}</td>
              <td><b>{DOMAIN[entry.domain] ? say(isGerman, DOMAIN[entry.domain]) : entry.domain}</b>{name ? ` „${name}“` : ""} {ACTION[entry.action] ? say(isGerman, ACTION[entry.action]) : entry.action}</td>
            </tr>;
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
