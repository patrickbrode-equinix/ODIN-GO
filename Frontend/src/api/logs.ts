/* Reads the three change logs page by page. */
import { api, asArray } from "./api";
import type { ShiftChangeLog } from "./history";
import type { AuditLogEntry } from "./operations";
import type { SettingsAuditEntry } from "./settingsAudit";

const PAGE = 500;
export const LOG_LIMIT = 3000;

async function readAll<T>(url: string, start: string | undefined, pick: (data: any) => T[], extra: Record<string, string> = {}): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < LOG_LIMIT) {
    const { data } = await api.get(url, { params: { ...extra, start, limit: PAGE, offset: rows.length } });
    const page = pick(data);
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

export const readSettingsLog = (start?: string) => readAll<SettingsAuditEntry>("/admin/settings-audit", start, (data) => asArray(data, "readSettingsLog"));
export const readShiftLog = (start?: string) => readAll<ShiftChangeLog>("/schedules/history", start, (data) => asArray(data, "readShiftLog"), { source: "MANUAL_SHIFT_CHANGE" });
export const readOperationsLog = (start?: string) => readAll<AuditLogEntry>("/operations/admin/audit-log", start, (data) => asArray(data?.entries, "readOperationsLog"));
