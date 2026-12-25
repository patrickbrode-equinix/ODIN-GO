import { api } from "../../api/api";
import { excelExportParams, type ExcelExportInclude, type ExcelExportVariant } from "../../api/planningPeriods";
import type { DraftIssue } from "./draftCells";
import type { Hints } from "./draftHintText";
import type { StatsMonth } from "./draftStats";

const BASE = "/shiftplan-control/drafts";
export interface CellChange { employeeName: string; day: number; shiftCode: string; previous: string }
export interface SavedChange { employeeName: string; day: number; before: string; after: string }
export interface SaveResult { draft: any; changes: SavedChange[]; issues: DraftIssue[]; newIssues: DraftIssue[] }
export interface LoggedChange { id: number; change_group: string; employee_name: string; day: number; previous_code: string; new_code: string; changed_by_name: string; created_at: string }

export interface PlanExplanation {
  steps: Array<{ title: string; text: string; facts: string[] }>;
  settings: Array<{ label: string; value: string }>;
  origins: Array<{ key: string; label: string; text: string; count: number }>;
  cells: Array<{ employee: string; day: number; code: string; origin: string; reasons: string[] }>;
  total: number;
}

export const saveCells = async (draftId: number, changes: CellChange[]): Promise<SaveResult> => (await api.patch(`${BASE}/${draftId}/cells`, { changes })).data;
export const readIssues = async (draftId: number): Promise<DraftIssue[]> => (await api.get(`${BASE}/${draftId}/check`)).data.issues || [];
export const readHints = async (draftId: number): Promise<Hints> => (await api.get(`${BASE}/${draftId}/hints`)).data.hints;
export const readExplanation = async (draftId: number): Promise<PlanExplanation> => (await api.get(`${BASE}/${draftId}/explanation`)).data.explanation;
export const readChanges = async (draftId: number): Promise<{ total: number; changes: LoggedChange[] }> => (await api.get(`${BASE}/${draftId}/changes`)).data;
export const readStatistics = async (draftId: number): Promise<StatsMonth[]> => (await api.get(`${BASE}/${draftId}/statistics`)).data.months || [];
export const setColo = async (draftId: number, employeeName: string, day: number, assigned: boolean) => (await api.patch(`${BASE}/${draftId}/colo`, { employeeName, day, assigned })).data;
/** Loads the Excel file of a draft and hands it to the browser. */
export async function downloadExcel(draft: { id: number; month: string; version: number }, variant: ExcelExportVariant, include?: ExcelExportInclude): Promise<void> {
  const response = await api.get(`${BASE}/${draft.id}/excel`, { responseType: "blob", params: excelExportParams(variant, include) });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = /filename="?([^";]+)"?/i.exec(String(response.headers?.["content-disposition"] || ""))?.[1] || `Dienstplan_${draft.month}_v${draft.version}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** What went wrong, in words: the sentence of the server when it is meant for people, otherwise ours plus the technical reason. */
export function reasonOf(error: any, fallback: string, isGerman: boolean): string {
  const response = error?.response;
  if (!response) return `${fallback} ${isGerman ? "Der Server antwortet gerade nicht. Bitte versuche es gleich noch einmal." : "The server does not answer right now. Please try again in a moment."}`;
  const said = String(response.data?.error || response.data?.message || "").trim();
  if (said && response.status < 500) return said;
  return said ? `${fallback} ${isGerman ? "Meldung des Servers" : "Message from the server"}: ${said}` : fallback;
}
/** An Excel request expects a file, so the reason of a failure arrives as a file as well and has to be read first. */
export async function excelReasonOf(error: any, fallback: string, isGerman: boolean): Promise<string> {
  const data = error?.response?.data;
  if (!(data instanceof Blob)) return reasonOf(error, fallback, isGerman);
  try { return reasonOf({ response: { status: error.response.status, data: JSON.parse(await data.text()) } }, fallback, isGerman); } catch { return fallback; }
}
export const errorOf = (error: any, fallback: string): string => error?.response?.data?.error || error?.response?.data?.message || fallback;
