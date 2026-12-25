/** The three areas of the log page and who may read them. Kept apart, because the menu needs it on every page. */
export type LogArea = "settings" | "shifts" | "operations";

type CanAccess = (pageKey: string, min?: "none" | "view" | "write") => boolean;

export function visibleLogAreas(canAccess: CanAccess): LogArea[] {
  const areas: LogArea[] = [];
  if (canAccess("admin_settings", "view") || canAccess("protokoll", "view")) areas.push("settings", "shifts");
  if (canAccess("operations_admin", "write")) areas.push("operations");
  return areas;
}

/** Address parameters that belong to one page. They are dropped when another page is opened. */
const PAGE_PARAMS = ["section", "bereich", "aufgabe", "kennzahl", "monat", "ansicht", "log"];

export function searchForNextPage(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of PAGE_PARAMS) params.delete(key);
  const query = params.toString();
  return query ? `?${query}` : "";
}
