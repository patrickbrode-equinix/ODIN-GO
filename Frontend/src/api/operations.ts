/* ———————————————————————————————— */
/* ODIN OPERATIONS – API CLIENT                     */
/* Thin wrappers around the backend's /api/operations */
/* endpoints. No business logic here — the backend is */
/* the single source of truth for status/trend/history. */
/* ———————————————————————————————— */

import { api } from "./api";
import type { TvLayoutNode } from "../components/operations/tvLayout";

export type KpiCategory = "operational" | "workforce";
export type KpiUnit = "percent" | "minutes" | "seconds" | "hours" | "count" | "per_hour" | "custom";
export type KpiDataType = "integer" | "decimal";
export type KpiEvaluationDirection = "higher_better" | "lower_better" | "target_range" | "exact_target" | "none";
export type KpiReportingInterval = "daily" | "weekly" | "monthly" | "quarterly" | "custom";
export type KpiDataSource = "manual" | "import" | "external_api";
export type KpiPeriodType = "day" | "week" | "month" | "quarter" | "custom";
export type KpiStatus = "good" | "warning" | "critical" | "no_data" | "not_evaluated";
export type Priority = "normal" | "high" | "critical";

export interface KpiDefinition {
  id: number;
  key: string;
  name: string;
  shortLabel: string;
  description: string;
  category: KpiCategory;
  location: string | null;
  orgUnit: string | null;
  unit: KpiUnit;
  unitLabel: string | null;
  dataType: KpiDataType;
  decimals: number;
  minValue: number | null;
  maxValue: number | null;
  step: number;
  targetValue: number | null;
  targetRangeMin: number | null;
  targetRangeMax: number | null;
  warningThreshold: number | null;
  criticalThreshold: number | null;
  evaluationDirection: KpiEvaluationDirection;
  reportingInterval: KpiReportingInterval;
  dataSource: KpiDataSource;
  responsibleUserId: number | null;
  visibilityExtension: boolean;
  visibilityWeb: boolean;
  visibilityTv: boolean;
  sortOrder: number;
  active: boolean;
  archivedAt: string | null;
  comment: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KpiValue {
  id: number;
  kpiId: number;
  periodType: KpiPeriodType;
  periodStart: string;
  periodEnd: string;
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  comment: string | null;
  status: "draft" | "published";
  dataSource: KpiDataSource;
  supersedesId: number | null;
  supersededAt: string | null;
  enteredBy: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KpiOverviewEntry {
  kpi: KpiDefinition;
  currentPeriod: KpiValue | null;
  status: KpiStatus;
  trend: { delta: number; direction: "up" | "down" | "flat" } | null;
  stale: boolean;
  /** Up to twelve published values, oldest first. */
  history?: Array<{ periodStart: string; value: number }>;
}

export interface EscalationLevel { id: number; key: string; label: string; sortOrder: number; active: boolean }

export interface Escalation {
  id: number;
  title: string;
  problemDescription: string;
  supportNeeded: string;
  category: string | null;
  priority: Priority;
  levelId: number | null;
  responsibleUserId: number | null;
  status: "open" | "awaiting_support" | "in_progress" | "resolved" | "closed";
  nextUpdateDue: string | null;
  targetDate: string | null;
  visibilityExtension: boolean;
  visibilityWeb: boolean;
  visibilityTv: boolean;
  createdBy: string;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  overdue: boolean;
}

export interface IdeaCategory { id: number; key: string; label: string; sortOrder: number; active: boolean }

export interface ImprovementIdea {
  id: number;
  title: string;
  description: string;
  implementationSuggestion: string;
  categoryId: number | null;
  status: "new" | "under_review" | "approved" | "in_progress" | "implemented" | "rejected" | "archived";
  responsibleUserId: number | null;
  targetDate: string | null;
  comment: string | null;
  visibilityExtension: boolean;
  visibilityWeb: boolean;
  visibilityTv: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  employeeIds: number[];
}

export type HandoverCategory =
  | "customer_operations" | "cross_connects" | "smart_hands" | "trouble_tickets" | "projects"
  | "safety" | "site_operations" | "access" | "deliveries" | "general";

export interface ShiftHandoverEntry {
  id: number;
  title: string;
  description: string;
  nextAction: string;
  sourceShift: string | null;
  targetShift: string | null;
  category: HandoverCategory;
  priority: Priority;
  responsibleUserId: number | null;
  status: "open" | "in_progress" | "resolved" | "archived";
  validUntil: string | null;
  keepVisibleUntilResolved: boolean;
  visibilityExtension: boolean;
  visibilityWeb: boolean;
  visibilityTv: boolean;
  createdBy: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyAction {
  id: number;
  title: string;
  description: string;
  expectedResult: string;
  dueDate: string;
  reportingPeriod: string | null;
  priority: Priority;
  status: "open" | "in_progress" | "blocked" | "completed" | "cancelled";
  completedAt: string | null;
  completionComment: string | null;
  visibilityExtension: boolean;
  visibilityWeb: boolean;
  visibilityTv: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  employeeIds: number[];
  overdue: boolean;
}

export type ScreensaverMode = "off" | "when_empty" | "always";

export interface DisplayProfile {
  id: number;
  name: string;
  slideConfig: Array<{ category: string; enabled: boolean; order: number; durationSeconds: number }>;
  refreshIntervalSeconds: number;
  maxEntriesPerSlide: number;
  maxKpisPerSlide: number;
  maxNamesPerSlide: number;
  nameDisplayMode: "full" | "first_last_initial" | "initials" | "hidden";
  showClock: boolean;
  showLastUpdated: boolean;
  showCompletedEntries: boolean;
  showHistoricalInfo: boolean;
  emptySlideBehavior: "skip" | "show_message";
  /** Bildschirmschoner: off = aus, when_empty = nur wenn keine Slides, always = dauerhaft (Testmodus). */
  screensaverMode?: ScreensaverMode;
  /** TV-Layout (Zonen/Teilungen). null = klassische Vollbild-Rotation aus slideConfig. */
  layoutConfig?: TvLayoutNode | null;
  nightModeConfig: Record<string, unknown> | null;
  statusBarConfig: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: number;
  domain: string;
  entityId: number | null;
  action: string;
  actor: string;
  oldValue: unknown;
  newValue: unknown;
  publicationStatus: string | null;
  createdAt: string;
}

export type ShiftOverviewStatus = "active" | "upcoming" | "ended";

export interface ShiftOverviewEntry {
  employeeName: string;
  shiftCode: string;
  shiftName: string;
  shortName: string;
  colorHex: string;
  scheduledDate: string;
  startsAt: string;
  endsAt: string;
  status: ShiftOverviewStatus;
  roles: string[];
}

export interface ShiftOverview {
  asOf: string;
  date: string;
  counts: { active: number; upcoming: number; ended: number; total: number };
  active: ShiftOverviewEntry[];
  upcoming: ShiftOverviewEntry[];
  ended: ShiftOverviewEntry[];
}

const ADMIN_BASE = "/operations/admin";
const READ_BASE = "/operations";

/* ---- Admin: KPI definitions ---- */
export const adminListKpiDefinitions = (category?: KpiCategory) =>
  api.get<{ ok: boolean; definitions: KpiDefinition[] }>(`${ADMIN_BASE}/kpi-definitions`, { params: { category } }).then((r) => r.data.definitions);

export const adminCreateKpiDefinition = (input: Partial<KpiDefinition>) =>
  api.post<{ ok: boolean; definition: KpiDefinition }>(`${ADMIN_BASE}/kpi-definitions`, input).then((r) => r.data.definition);

export const adminUpdateKpiDefinition = (id: number, input: Partial<KpiDefinition>) =>
  api.put<{ ok: boolean; definition: KpiDefinition }>(`${ADMIN_BASE}/kpi-definitions/${id}`, input).then((r) => r.data.definition);

export const adminArchiveKpiDefinition = (id: number) =>
  api.delete<{ ok: boolean; definition: KpiDefinition }>(`${ADMIN_BASE}/kpi-definitions/${id}`).then((r) => r.data.definition);

/* Permanent delete. Removes the definition AND all its values (cascade).
   The server refuses (409) unless confirmValueCount equals the real value count.
   Calling without confirmValueCount deletes nothing and returns the counts in the 409 body,
   which is how the UI learns the count before asking for confirmation. */
export interface KpiPermanentDeleteResponse {
  ok: boolean;
  error?: string;
  valueCount?: number;
  liveValueCount?: number;
  deleted?: { id: number; key: string; name: string };
}

export const adminPermanentlyDeleteKpiDefinition = (id: number, confirmValueCount?: number) =>
  api
    .delete<KpiPermanentDeleteResponse>(`${ADMIN_BASE}/kpi-definitions/${id}/permanent`, {
      params: confirmValueCount === undefined ? undefined : { confirmValueCount },
    })
    .then((r) => r.data);

/* Probe: returns the value counts without deleting anything (server answers 409 without confirmation). */
export const adminProbeKpiDefinitionValueCount = (id: number) =>
  adminPermanentlyDeleteKpiDefinition(id)
    .then((data) => data)
    .catch((error: any) => {
      if (error?.response?.status === 409 && error.response.data) return error.response.data as KpiPermanentDeleteResponse;
      throw error;
    });

/* ---- Admin: KPI values ---- */
export interface DraftValueInput {
  kpiId: number; periodType: KpiPeriodType; periodStart: string; periodEnd: string;
  value?: number | null; numerator?: number | null; denominator?: number | null; comment?: string | null;
}

export const adminSaveKpiDraft = (input: DraftValueInput) =>
  api.post<{ ok: boolean; value: KpiValue }>(`${ADMIN_BASE}/kpi-values/draft`, input).then((r) => r.data.value);

export const adminBulkSaveKpiDrafts = (entries: DraftValueInput[]) =>
  api.post<{ ok: boolean; saved: KpiValue[]; errors: Array<{ kpiId: number; error: string }> }>(`${ADMIN_BASE}/kpi-values/bulk-draft`, { entries }).then((r) => r.data);

export const adminPublishKpiValue = (input: { kpiId: number; periodType: KpiPeriodType; periodStart: string }) =>
  api.post<{ ok: boolean; value: KpiValue }>(`${ADMIN_BASE}/kpi-values/publish`, input).then((r) => r.data.value);

export const adminBulkPublishKpiValues = (entries: Array<{ kpiId: number; periodType: KpiPeriodType; periodStart: string }>) =>
  api.post<{ ok: boolean; published: KpiValue[]; errors: Array<{ kpiId: number; error: string }> }>(`${ADMIN_BASE}/kpi-values/bulk-publish`, { entries }).then((r) => r.data);

export const adminCopyPreviousKpiPeriod = (input: { kpiId: number; periodType: KpiPeriodType; periodStart: string; periodEnd: string; fromPeriodStart: string }) =>
  api.post<{ ok: boolean; value: KpiValue }>(`${ADMIN_BASE}/kpi-values/copy-previous`, input).then((r) => r.data.value);

export const adminGetKpiHistory = (kpiId: number, periodType: KpiPeriodType, start: string, end: string) =>
  api.get<{ ok: boolean; history: KpiValue[] }>(`${ADMIN_BASE}/kpi-values/history`, { params: { kpiId, periodType, start, end } }).then((r) => r.data.history);

export const adminDeleteKpiValue = (id: number) =>
  api.delete<{ ok: boolean; deletedId: number; mode: "hard" | "soft" }>(`${ADMIN_BASE}/kpi-values/${id}`).then((r) => r.data);

/* ---- Alle Werte inkl. Historie, endgültiges Löschen ---- */

/** Admin history row: includes soft-deleted values (deletedAt set), which the normal read path hides. */
export interface KpiValueHistoryRow extends KpiValue {
  deletedAt?: string | null;
}

export const adminListAllKpiValues = (kpiId: number) =>
  api.get<{ ok: boolean; values: KpiValueHistoryRow[] }>(`${ADMIN_BASE}/kpi-definitions/${kpiId}/values`).then((r) => r.data.values);

export const adminPermanentlyDeleteKpiValue = (id: number) =>
  api.delete<{ ok: boolean; deletedId: number }>(`${ADMIN_BASE}/kpi-values/${id}/permanent`).then((r) => r.data);

export interface KpiAllValuesDeleteResponse {
  ok: boolean;
  error?: string;
  valueCount?: number;
}

/** Löscht alle Werte einer KPI. Ohne exakte Anzahl wird nichts gelöscht (409 mit der echten Anzahl). */
export const adminPermanentlyDeleteAllKpiValues = (kpiId: number, confirmValueCount: number) =>
  api.delete<KpiAllValuesDeleteResponse>(`${ADMIN_BASE}/kpi-definitions/${kpiId}/values/permanent`, {
    params: { confirmValueCount },
    validateStatus: (status) => status < 500,
  }).then((r) => r.data);

/* ---- KPI-Vergleiche ---- */

export interface KpiComparisonDef {
  id: number;
  name: string;
  labelA: string;
  startA: string;
  endA: string;
  labelB: string;
  startB: string;
  endB: string;
  sortOrder: number;
  active: boolean;
}

export interface KpiComparisonInput {
  name: string;
  labelA: string;
  startA: string;
  endA: string;
  labelB: string;
  startB: string;
  endB: string;
}

export interface KpiComparisonKpiRow {
  kpiId: number;
  key: string;
  name: string;
  unit: string | null;
  unitLabel: string | null;
  decimals: number | null;
  evaluationDirection: string | null;
  a: { value: number | null; count: number; method: string | null };
  b: { value: number | null; count: number; method: string | null };
  delta: number | null;
  deltaPct: number | null;
  trend: { delta: number; direction: "up" | "down" | "flat" } | null;
}

export interface KpiComparisonReport {
  id: number;
  name: string;
  a: { label: string; start: string; end: string };
  b: { label: string; start: string; end: string };
  kpis: KpiComparisonKpiRow[];
}

export const adminListKpiComparisons = () =>
  api.get<{ ok: boolean; comparisons: KpiComparisonDef[] }>(`${ADMIN_BASE}/kpi-comparisons`).then((r) => r.data.comparisons);

export const adminCreateKpiComparison = (input: KpiComparisonInput) =>
  api.post<{ ok: boolean; comparison: KpiComparisonDef }>(`${ADMIN_BASE}/kpi-comparisons`, input).then((r) => r.data.comparison);

export const adminDeleteKpiComparison = (id: number) =>
  api.delete<{ ok: boolean; deletedId: number }>(`${ADMIN_BASE}/kpi-comparisons/${id}`).then((r) => r.data);

export const getKpiComparisonReport = () =>
  api.get<{ ok: boolean; comparisons: KpiComparisonReport[] }>(`${READ_BASE}/kpi-comparisons/report`).then((r) => r.data.comparisons);

export const adminListKpiValuesForPeriod = (periodType: KpiPeriodType, start: string, end: string) =>
  api.get<{ ok: boolean; values: KpiValue[] }>(`${ADMIN_BASE}/kpi-values/period`, { params: { periodType, start, end } }).then((r) => r.data.values);

/* ---- Admin: escalation levels / escalations ---- */
export const adminListEscalationLevels = () =>
  api.get<{ ok: boolean; levels: EscalationLevel[] }>(`${ADMIN_BASE}/escalation-levels`).then((r) => r.data.levels);

export const adminCreateEscalationLevel = (input: { key: string; label: string; sortOrder?: number }) =>
  api.post<{ ok: boolean; level: EscalationLevel }>(`${ADMIN_BASE}/escalation-levels`, input).then((r) => r.data.level);

export const adminListEscalations = (status?: string) =>
  api.get<{ ok: boolean; escalations: Escalation[] }>(`${ADMIN_BASE}/escalations`, { params: { status } }).then((r) => r.data.escalations);

export const adminCreateEscalation = (input: Partial<Escalation>) =>
  api.post<{ ok: boolean; escalation: Escalation }>(`${ADMIN_BASE}/escalations`, input).then((r) => r.data.escalation);

export const adminUpdateEscalation = (id: number, input: Partial<Escalation>) =>
  api.put<{ ok: boolean; escalation: Escalation }>(`${ADMIN_BASE}/escalations/${id}`, input).then((r) => r.data.escalation);

/* ---- Admin: idea categories / ideas ---- */
export const adminListIdeaCategories = () =>
  api.get<{ ok: boolean; categories: IdeaCategory[] }>(`${ADMIN_BASE}/idea-categories`).then((r) => r.data.categories);

export const adminCreateIdeaCategory = (input: { key: string; label: string; sortOrder?: number }) =>
  api.post<{ ok: boolean; category: IdeaCategory }>(`${ADMIN_BASE}/idea-categories`, input).then((r) => r.data.category);

export const adminListIdeas = (status?: string) =>
  api.get<{ ok: boolean; ideas: ImprovementIdea[] }>(`${ADMIN_BASE}/ideas`, { params: { status } }).then((r) => r.data.ideas);

export const adminCreateIdea = (input: Partial<ImprovementIdea>) =>
  api.post<{ ok: boolean; idea: ImprovementIdea }>(`${ADMIN_BASE}/ideas`, input).then((r) => r.data.idea);

export const adminUpdateIdea = (id: number, input: Partial<ImprovementIdea>) =>
  api.put<{ ok: boolean; idea: ImprovementIdea }>(`${ADMIN_BASE}/ideas/${id}`, input).then((r) => r.data.idea);

/* ---- Admin: shift handover ---- */
export const adminListHandovers = (status?: string) =>
  api.get<{ ok: boolean; handovers: ShiftHandoverEntry[] }>(`${ADMIN_BASE}/handovers`, { params: { status } }).then((r) => r.data.handovers);

export const adminCreateHandover = (input: Partial<ShiftHandoverEntry>) =>
  api.post<{ ok: boolean; handover: ShiftHandoverEntry }>(`${ADMIN_BASE}/handovers`, input).then((r) => r.data.handover);

export const adminUpdateHandover = (id: number, input: Partial<ShiftHandoverEntry>) =>
  api.put<{ ok: boolean; handover: ShiftHandoverEntry }>(`${ADMIN_BASE}/handovers/${id}`, input).then((r) => r.data.handover);

/* ---- Admin: weekly actions ---- */
export const adminListWeeklyActions = (status?: string) =>
  api.get<{ ok: boolean; actions: WeeklyAction[] }>(`${ADMIN_BASE}/weekly-actions`, { params: { status } }).then((r) => r.data.actions);

export const adminCreateWeeklyAction = (input: Partial<WeeklyAction>) =>
  api.post<{ ok: boolean; action: WeeklyAction }>(`${ADMIN_BASE}/weekly-actions`, input).then((r) => r.data.action);

export const adminUpdateWeeklyAction = (id: number, input: Partial<WeeklyAction>) =>
  api.put<{ ok: boolean; action: WeeklyAction }>(`${ADMIN_BASE}/weekly-actions/${id}`, input).then((r) => r.data.action);

/* ---- Admin: hard delete (escalations, ideas, handovers, weekly actions) ---- */
export const adminDeleteEscalation = (id: number) =>
  api.delete<{ ok: boolean }>(`${ADMIN_BASE}/escalations/${id}`).then((r) => r.data);

export const adminDeleteIdea = (id: number) =>
  api.delete<{ ok: boolean }>(`${ADMIN_BASE}/ideas/${id}`).then((r) => r.data);

export const adminDeleteHandover = (id: number) =>
  api.delete<{ ok: boolean }>(`${ADMIN_BASE}/handovers/${id}`).then((r) => r.data);

export const adminDeleteWeeklyAction = (id: number) =>
  api.delete<{ ok: boolean }>(`${ADMIN_BASE}/weekly-actions/${id}`).then((r) => r.data);

/* ---- Admin: TV display profiles / displays ---- */
export const adminListDisplayProfiles = () =>
  api.get<{ ok: boolean; profiles: DisplayProfile[] }>(`${ADMIN_BASE}/display-profiles`).then((r) => r.data.profiles);

export const adminCreateDisplayProfile = (input: Partial<DisplayProfile>) =>
  api.post<{ ok: boolean; profile: DisplayProfile }>(`${ADMIN_BASE}/display-profiles`, input).then((r) => r.data.profile);

export const adminUpdateDisplayProfile = (id: number, input: Partial<DisplayProfile>) =>
  api.put<{ ok: boolean; profile: DisplayProfile }>(`${ADMIN_BASE}/display-profiles/${id}`, input).then((r) => r.data.profile);

/* ---- Admin: zentraler TV-Zugang (Passwort, Sitzungen, Aktivierung) ---- */
export interface TvAccessSettings {
  enabled: boolean;
  refreshIntervalSeconds: number | null;
  profileId: number | null;
  isDefaultPassword: boolean;
  passwordChangedAt: string | null;
  activeSessions: number;
}

export const adminGetTvAccess = () =>
  api.get<{ ok: boolean; tv: TvAccessSettings }>(`${ADMIN_BASE}/tv-access`).then((r) => r.data.tv);

export const adminUpdateTvAccess = (input: { enabled?: boolean; refreshIntervalSeconds?: number | null; profileId?: number | null }) =>
  api.put<{ ok: boolean; tv: Partial<TvAccessSettings> }>(`${ADMIN_BASE}/tv-access`, input).then((r) => r.data.tv);

export const adminSetTvPassword = (input: { newPassword: string; confirmPassword: string }) =>
  api.post<{ ok: boolean; sessionsRevoked: number }>(`${ADMIN_BASE}/tv-access/password`, input).then((r) => r.data);

export const adminRevokeTvSessions = () =>
  api.post<{ ok: boolean; sessionsRevoked: number }>(`${ADMIN_BASE}/tv-access/revoke-sessions`).then((r) => r.data);

/* ---- Admin: audit log ---- */
export const adminQueryAuditLog = (params: { domain?: string; entityId?: number; actor?: string; limit?: number; offset?: number }) =>
  api.get<{ ok: boolean; entries: AuditLogEntry[] }>(`${ADMIN_BASE}/audit-log`, { params }).then((r) => r.data.entries);

/* ---- Employee read-only (Extension + Web) ---- */
export const readKpis = (surface: "extension" | "web", category?: KpiCategory) =>
  api.get<{ ok: boolean; kpis: KpiOverviewEntry[] }>(`${READ_BASE}/kpis`, { params: { surface, category } }).then((r) => r.data.kpis);

export const readKpiHistory = (kpiId: number, periodType: KpiPeriodType, start: string, end: string) =>
  api.get<{ ok: boolean; history: KpiValue[] }>(`${READ_BASE}/kpis/${kpiId}/history`, { params: { periodType, start, end } }).then((r) => r.data.history);

export const readHandovers = (surface: "extension" | "web") =>
  api.get<{ ok: boolean; handovers: ShiftHandoverEntry[] }>(`${READ_BASE}/handovers`, { params: { surface } }).then((r) => r.data.handovers);

export const readEscalations = (surface: "extension" | "web") =>
  api.get<{ ok: boolean; escalations: Escalation[] }>(`${READ_BASE}/escalations`, { params: { surface } }).then((r) => r.data.escalations);

export const readIdeas = (surface: "extension" | "web") =>
  api.get<{ ok: boolean; ideas: ImprovementIdea[] }>(`${READ_BASE}/ideas`, { params: { surface } }).then((r) => r.data.ideas);

export const readWeeklyActions = (surface: "extension" | "web") =>
  api.get<{ ok: boolean; actions: WeeklyAction[] }>(`${READ_BASE}/weekly-actions`, { params: { surface } }).then((r) => r.data.actions);

/* ---- Meeting notes: everybody with access to Operations ---- */
export interface MeetingEntry {
  id: number; topicId: number; kind: "statement" | "update"; speakerUserId: number | null; speakerName: string; body: string;
  createdBy: string | null; createdAt: string; editedAt: string | null; mayChange: boolean;
}
export interface MeetingTopic {
  id: number; meetingDate: string; title: string; status: "open" | "done"; visibilityTv: boolean;
  createdBy: string | null; createdAt: string; updatedAt: string; mayChange: boolean; entries: MeetingEntry[];
}
export type MeetingEntryInput = Pick<MeetingEntry, "kind" | "speakerUserId" | "speakerName" | "body">;
type MeetingValues = Pick<MeetingTopic, "title" | "meetingDate" | "visibilityTv">;
const MEETING_BASE = `${READ_BASE}/meetings`;
export const readMeetingTopics = () =>
  api.get<{ ok: boolean; topics: MeetingTopic[] }>(MEETING_BASE).then((r) => r.data.topics);
export const createMeetingTopic = (input: MeetingValues & { entries: MeetingEntryInput[] }) =>
  api.post<{ ok: boolean; topic: MeetingTopic }>(MEETING_BASE, input).then((r) => r.data.topic);
export const updateMeetingTopic = (id: number, input: Partial<MeetingValues & Pick<MeetingTopic, "status">>) =>
  api.put<{ ok: boolean; topic: MeetingTopic }>(`${MEETING_BASE}/${id}`, input).then((r) => r.data.topic);
export const deleteMeetingTopic = (id: number) => api.delete<{ ok: boolean }>(`${MEETING_BASE}/${id}`).then((r) => r.data);
export const addMeetingEntry = (topicId: number, input: MeetingEntryInput) =>
  api.post<{ ok: boolean; topic: MeetingTopic }>(`${MEETING_BASE}/${topicId}/entries`, input).then((r) => r.data.topic);
export const updateMeetingEntry = (id: number, input: MeetingEntryInput) =>
  api.put<{ ok: boolean; topic: MeetingTopic }>(`${MEETING_BASE}/entries/${id}`, input).then((r) => r.data.topic);
export const deleteMeetingEntry = (id: number) => api.delete<{ ok: boolean }>(`${MEETING_BASE}/entries/${id}`).then((r) => r.data);

/** Open entries of the shift book (page "Übergabe") of the last seven days. */
export interface ShiftBookEntry {
  id: number; handoverAt: string; direction: string; category: string;
  ticketNumber: string | null; customerName: string | null; notes: string | null; createdByName: string | null;
}
export const readShiftBook = () =>
  api.get<{ ok: boolean; entries: ShiftBookEntry[] }>(`${READ_BASE}/shift-book`).then((r) => r.data.entries);

export const readShiftOverview = () =>
  api.get<{ ok: boolean; overview: ShiftOverview }>(`${READ_BASE}/shift-overview`).then((r) => r.data.overview);
