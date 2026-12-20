import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Clock3,
  FileSpreadsheet,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { api } from "../../api/api";
import { getLanguageLocale, useLanguage } from "../../context/LanguageContext";
import { EnterprisePageShell } from "../layout/EnterpriseLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { getShiftColorKind, getShiftColorStyle, getShiftKindStyle, SHIFT_COLOR_LEGEND } from "../shiftplan/shiftColors";
import { isColoEmployee } from "../../utils/colo";
import { buildShiftTimeMap, type ShiftTimeMap } from "../../utils/shiftTimes";
import { ShiftTimeLegend } from "../shiftplan/ShiftTimeLegend";
import { ColoBadge, ColoLegend } from "../shiftplan/ColoBadge";
import { DraftSettingsPanel, type DraftPlanningSettings } from "../shiftplan/DraftSettingsPanel";
import { CostControlPanel, type CostControlData } from "../shiftplan/CostControlPanel";
import { buildColoMarkLookup, getColoMark } from "../../utils/coloMarks";
import { GroupedDraftList } from "../shiftplan/GroupedDraftList";
import { ExcelExportDialog } from "../shiftplan/ExcelExportDialog";
import { excelExportParams, updateDraftMetadata, type ExcelExportInclude, type ExcelExportVariant, type PlanningDraftGroup } from "../../api/planningPeriods";
import { useAuth } from "../../context/AuthContext";
import { SearchableSelect } from "../ui/SearchableSelect";
import { DraftShiftTable } from "./ShiftplanControlCenter";
import DraftDayEditor from "../shiftplan/DraftDayEditor";
import { getPlanningMonth, usePlanningDateStore } from "../../store/planningDateStore";
import { FieldHelp } from "../ui/FieldHelp";

type DraftSummary = {
  id: number;
  month: string;
  version: number;
  status: string;
  title: string | null;
  description?: string | null;
  note: string | null;
  created_at: string;
  feedback_count: number;
  open_feedback_count: number;
  approve_votes: number;
  needs_changes_votes: number;
};
type DraftShift = { employee_name: string; day: number; shift_code: string; manual_override?: boolean };
type DraftFairness = { targetHours?: number; actualHours?: number; deltaHours?: number };
type Draft = DraftSummary & {
  shifts_json: DraftShift[];
  fairness?: Record<string, DraftFairness>;
  config_snapshot?: {
    dispatcherConfig?: { enabled?: boolean; priorities?: string[] };
    excludedEmployeeNames?: string[];
    planningConfig?: { monthly_target_hours?: number };
    planningSettings?: DraftPlanningSettings;
    coloAssignments?: unknown;
    planReport?: { lateOverflow?: Array<{ employee: string; day: number }>; colo?: { enabled?: boolean; assigned?: number; requiredAssignments?: number } };
  };
  cost_control?: CostControlData;
};
type DraftFeedback = {
  id: number;
  employee_name: string | null;
  day: number | null;
  suggestion: string;
  status: string;
  created_by_name: string;
  created_at: string;
};
type VoteSummary = { approve: number; needs_changes: number; total: number };
type ViewMode = "all" | "month" | "quarter" | "year" | "custom";

function formatMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  return month >= 1 && month <= 12
    ? new Date(year, month - 1, 1).toLocaleDateString("de-DE", { month: "long", year: "numeric" })
    : value;
}

function statusLabel(value: string) {
  if (value === "in_review") return "In Prüfung";
  if (value === "approved") return "Freigegeben";
  if (value === "activated") return "Aktiviert";
  return "Entwurf";
}

const DraftScheduleTable = memo(function DraftScheduleTable({ draft, compact = false }: { draft: Draft; compact?: boolean }) {
  const { language } = useLanguage();
  const locale = getLanguageLocale(language);
  const isGerman = language === "de";
  const { employees, days, year, month, shiftsByEmployee, dispatcherPool } = useMemo(() => {
    const employeeNames = [...new Set((draft.shifts_json || []).map((entry) => entry.employee_name))]
      .sort((left, right) => left.localeCompare(right, "de"));
    const [year, month] = draft.month.split("-").map(Number);
    const monthDays = Array.from({ length: new Date(year, month, 0).getDate() }, (_, index) => index + 1);
    const schedule = new Map<string, Map<number, string>>();
    for (const shift of draft.shifts_json || []) {
      if (!schedule.has(shift.employee_name)) schedule.set(shift.employee_name, new Map());
      schedule.get(shift.employee_name)?.set(Number(shift.day), shift.shift_code);
    }
    const dispatcherPool = draft.config_snapshot?.dispatcherConfig?.priorities || [];
    return { employees: employeeNames, days: monthDays, year, month, shiftsByEmployee: schedule, dispatcherPool };
  }, [draft]);
  const coloMarks = useMemo(() => buildColoMarkLookup(draft.config_snapshot?.coloAssignments), [draft.config_snapshot?.coloAssignments]);
  // Late shifts above the weekday maximum (admin option) and manually changed cells.
  const overflowMarks = useMemo(() => new Set((draft.config_snapshot?.planReport?.lateOverflow || []).map((entry) => `${entry.employee}|${Number(entry.day)}`)), [draft.config_snapshot?.planReport?.lateOverflow]);
  const manualMarks = useMemo(() => new Set((draft.shifts_json || []).filter((shift) => shift.manual_override === true).map((shift) => `${shift.employee_name}|${Number(shift.day)}`)), [draft.shifts_json]);
  // Click on a name highlights the row (second click removes it), the other rows fade out.
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);

  return (
    <div>
      <table className={`min-w-max border-collapse ${compact ? "text-[10px]" : "text-xs"}`}>
        <thead>
          <tr>
            <th className={`${compact ? "min-w-40 p-2" : "min-w-48 p-3"} sticky left-0 top-[var(--shiftplan-month-bar,0px)] z-30 bg-[#0a1424] text-left`}>{isGerman ? "Mitarbeiter" : "Employee"}</th>
            {days.map((value) => {
              const date = new Date(year, month - 1, value);
              const weekend = date.getDay() === 0 || date.getDay() === 6;
              const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" }).format(date).replace(/\.$/, "");
              return (
                <th
                  key={value}
                  className={`${compact ? "min-w-8 p-1.5" : "min-w-11 p-2"} sticky top-[var(--shiftplan-month-bar,0px)] z-20 border-l border-white/6 text-center ${weekend ? "bg-[#1a1810] text-amber-300/90" : "bg-[#0a1424] text-muted-foreground"}`}
                >
                  <span className="block text-[9px] font-bold uppercase tracking-wide">{weekday}</span>
                  <span className="mt-0.5 block text-[11px] font-black text-foreground">{value}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {employees.map((employee) => {
            // Not planned (do-not-plan list): no Soll/Ist chips, they would only distort the hours.
            const hoursHidden = Array.isArray(draft.config_snapshot?.excludedEmployeeNames) && draft.config_snapshot.excludedEmployeeNames.includes(employee);
            const hours = draft.fairness?.[employee];
            const targetCandidate = Number(hours?.targetHours ?? draft.config_snapshot?.planningConfig?.monthly_target_hours ?? 174);
            const actualCandidate = Number(hours?.actualHours ?? 0);
            const targetHours = Number.isFinite(targetCandidate) ? targetCandidate : 174;
            const actualHours = Number.isFinite(actualCandidate) ? actualCandidate : 0;
            const deltaCandidate = Number(hours?.deltaHours ?? actualHours - targetHours);
            const deltaHours = Number.isFinite(deltaCandidate) ? deltaCandidate : actualHours - targetHours;
            return (
            <tr key={employee} className={`border-t border-white/6 transition-colors ${selectedEmployee === employee ? "bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/50" : selectedEmployee ? "opacity-40" : "hover:bg-white/[0.04]"}`}>
              <th onClick={() => setSelectedEmployee((current) => (current === employee ? null : employee))} aria-pressed={selectedEmployee === employee} className={`${compact ? "p-2" : "p-3"} sticky left-0 z-10 cursor-pointer ${selectedEmployee === employee ? "bg-[#1b2250]" : "bg-[#081321]/95"} text-left font-semibold text-foreground`}>
                <div>{employee}{dispatcherPool.length > 0 && isColoEmployee(employee, [dispatcherPool[0]]) && Array.from(shiftsByEmployee.get(employee)?.values() || []).some((code) => String(code).startsWith("E")) ? <span className="ml-2 inline-flex rounded border border-pink-400/40 bg-pink-500/15 px-1.5 py-px text-[9px] font-black text-pink-200">DP</span> : null}</div>
                {hoursHidden ? (
                  <div className="mt-1 text-[9px] font-bold uppercase tracking-wide text-slate-400">{isGerman ? "nicht in der Stundenplanung" : "not in hours planning"}</div>
                ) : (
                <div className="mt-1 flex flex-wrap gap-1 text-[9px] font-bold uppercase tracking-wide">
                  <span className="rounded border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 text-sky-200">{isGerman ? "Soll" : "Target"} {targetHours.toFixed(1)}h</span>
                  <span className="rounded border border-slate-500/40 bg-slate-500/10 px-1.5 py-0.5 text-slate-200">{isGerman ? "Ist" : "Actual"} {actualHours.toFixed(1)}h</span>
                  <span className={`rounded border px-1.5 py-0.5 ${deltaHours >= 0 ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : "border-rose-400/30 bg-rose-500/10 text-rose-200"}`}>{deltaHours >= 0 ? "+" : ""}{deltaHours.toFixed(1)}h</span>
                </div>
                )}
              </th>
              {days.map((value) => {
                const code = shiftsByEmployee.get(employee)?.get(value) || "";
                const kind = getShiftColorKind(code);
                const coloMark = getColoMark(coloMarks, employee, `${year}-${String(month).padStart(2, "0")}-${String(value).padStart(2, "0")}`);
                return (
                  <td key={value} className="border-l border-white/6 p-1 text-center">
                    <div className="flex flex-col items-center">
                      {code ? <span style={getShiftColorStyle(code)} className={`shift-badge shift-badge-${kind} inline-flex ${compact ? "min-h-5 min-w-6 px-1" : "min-h-7 min-w-8 px-1.5"} items-center justify-center rounded-md border font-bold`}>{code}</span> : null}
                      {coloMark ? <ColoBadge mark={coloMark} isGerman={isGerman} className="mt-0.5" /> : null}
                      {overflowMarks.has(`${employee}|${value}`) ? <span title="Überbesetzung Spätschicht (Do/Fr): über der Obergrenze, vom Admin erlaubt" className="mt-0.5 rounded border border-orange-400/70 bg-orange-500/30 px-1 text-[9px] font-black leading-[13px] text-orange-100">Ü</span> : null}
                      {manualMarks.has(`${employee}|${value}`) ? <span title="Manuell geändert" className="mt-0.5 rounded border border-sky-400/60 bg-sky-500/25 px-1 text-[9px] font-black leading-[13px] text-sky-100">✎</span> : null}
                    </div>
                  </td>
                );
              })}
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

export default function ShiftplanDrafts() {
  const { user, canWrite } = useAuth();
  const { language } = useLanguage();
  const isGerman = language === "de";
  const canEditDrafts = canWrite("shiftplan_control");
  const initialParams = new URLSearchParams(window.location.search);
  // Height of the sticky shift-time bar: the sticky date row of the tables starts right below it.
  const stickyBarRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const element = stickyBarRef.current;
    const root = document.documentElement;
    if (!element) return undefined;
    const apply = () => root.style.setProperty("--shiftplan-month-bar", `${Math.ceil(element.getBoundingClientRect().height)}px`);
    apply();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    observer?.observe(element);
    return () => { observer?.disconnect(); root.style.removeProperty("--shiftplan-month-bar"); };
  }, []);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [draftGroups, setDraftGroups] = useState<PlanningDraftGroup<DraftSummary>[]>([]);
  const draftListLoaded = useRef(false);
  const [activeDraft, setActiveDraft] = useState<Draft | null>(null);
  // The month of the opened draft travels along to the other planning views.
  const setSharedPlanningMonth = usePlanningDateStore((state) => state.setMonth);
  useEffect(() => { if (activeDraft?.month) setSharedPlanningMonth(Number(activeDraft.month.slice(0, 4)), Number(activeDraft.month.slice(5))); }, [activeDraft?.month, setSharedPlanningMonth]);
  const [viewMode, setViewMode] = useState<ViewMode>(
    (["year", "quarter", "month", "custom"] as const).find((mode) => initialParams.get("view") === mode) || "all"
  );
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [metaSaving, setMetaSaving] = useState(false);
  const [selectedQuarter, setSelectedQuarter] = useState(Math.min(4, Math.max(1, Number(initialParams.get('quarter')) || 1)));
  const [selectedYear, setSelectedYear] = useState(Number(initialParams.get("year")) || getPlanningMonth().year);
  const [feedback, setFeedback] = useState<DraftFeedback[]>([]);
  const [votes, setVotes] = useState<VoteSummary>({ approve: 0, needs_changes: 0, total: 0 });
  const [currentVote, setCurrentVote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [voting, setVoting] = useState(false);
  const [exportingId, setExportingId] = useState<number | null>(null);
  const [managementExportOpen, setManagementExportOpen] = useState(false);
  const [error, setError] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [day, setDay] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [shiftTimes, setShiftTimes] = useState<ShiftTimeMap>({});

  useEffect(() => {
    api.get('/shift-config/definitions')
      .then(({ data }) => setShiftTimes(buildShiftTimeMap(data?.definitions)))
      .catch(() => setShiftTimes({}));
  }, []);

  // Manual changes of a draft (same endpoints as the generator page): set a shift, swap two cells, mark Colo.
  const applyEditedDraft = (edited: any) => { if (edited?.id) draftCache.current.delete(edited.id); setActiveDraft((current) => (current ? { ...current, ...edited } : edited)); };
  const editDraftCell = async (employeeName: string, day: number, shiftCode: string) => {
    if (!activeDraft) return;
    try {
      const response = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/shifts`, { employeeName, day, shiftCode });
      applyEditedDraft(response.data.draft);
    } catch (requestError: any) {
      setError(requestError?.response?.data?.error || requestError.message);
      throw requestError;
    }
  };
  const swapDraftCells = async (a: { employeeName: string; day: number }, b: { employeeName: string; day: number }) => {
    if (!activeDraft) return;
    try {
      const response = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/swap`, { a, b });
      applyEditedDraft(response.data.draft);
    } catch (requestError: any) {
      setError(requestError?.response?.data?.error || requestError.message);
      throw requestError;
    }
  };
  const editDraftColo = async (employeeName: string, day: number, assigned: boolean) => {
    if (!activeDraft) return;
    try {
      const response = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/colo`, { employeeName, day, assigned });
      setActiveDraft((current) => {
        const base: any = current ? { ...current, ...response.data.draft } : response.data.draft;
        const coloAssignments = Array.isArray(response.data.coloAssignments) ? response.data.coloAssignments : base.config_snapshot?.coloAssignments;
        return { ...base, config_snapshot: { ...(base.config_snapshot || {}), coloAssignments } };
      });
    } catch (requestError: any) {
      setError(requestError?.response?.data?.error || requestError.message);
    }
  };

  // Already opened drafts are shown at once (and refreshed in the background); only the latest click counts.
  const draftCache = useRef(new Map<number, Draft>());
  const latestDraftRequest = useRef(0);
  const loadDraft = async (id: number) => {
    const request = ++latestDraftRequest.current;
    setError("");
    const cached = draftCache.current.get(id);
    if (cached) { setActiveDraft(cached); setEditingMeta(false); } else setLoading(true);
    try {
      // The draft itself is shown as soon as it arrives; comments and votes follow without blocking it.
      const draftResult = await api.get(`/shiftplan-control/drafts/${id}`);
      if (request !== latestDraftRequest.current) return;
      draftCache.current.set(id, draftResult.data.draft);
      if (draftCache.current.size > 6) draftCache.current.delete(draftCache.current.keys().next().value as number);
      setActiveDraft(draftResult.data.draft);
      setEditingMeta(false);
      setLoading(false);
      const [feedbackResult, voteResult] = await Promise.all([
        api.get(`/shiftplan-control/drafts/${id}/feedback`),
        api.get(`/shiftplan-control/drafts/${id}/votes`),
      ]);
      if (request !== latestDraftRequest.current) return;
      setFeedback(feedbackResult.data.feedback || []);
      setVotes(voteResult.data.votes || { approve: 0, needs_changes: 0, total: 0 });
      setCurrentVote(voteResult.data.currentVote || null);
    } catch (requestError: any) {
      if (request === latestDraftRequest.current) setError(requestError.response?.data?.error || "Der Draft konnte nicht geladen werden.");
    } finally {
      if (request === latestDraftRequest.current) setLoading(false);
    }
  };

  const loadDrafts = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.get("/shiftplan-control/drafts?grouped=true");
      const rows = (result.data.drafts || []) as DraftSummary[];
      setDrafts(rows);
      setDraftGroups(result.data.groups || []);
      const preferredId = activeDraft && Number(activeDraft.month.slice(0, 4)) === selectedYear && rows.some(item => item.id === activeDraft.id)
        ? activeDraft.id : rows.find(item => Number(item.month.slice(0, 4)) === selectedYear)?.id
          ?? (!draftListLoaded.current && !initialParams.has('year') ? rows[0]?.id : undefined);
      draftListLoaded.current = true;
      if (preferredId) {
        if (!initialParams.get('year')) setSelectedYear(Number(rows.find(row => row.id === preferredId)?.month.slice(0, 4)));
        await loadDraft(preferredId);
      } else { setActiveDraft(null); setLoading(false); }
    } catch (requestError: any) {
      setError(requestError.response?.data?.error || "Drafts konnten nicht geladen werden.");
      setLoading(false);
    }
  };

  const refreshList = async () => {
    try {
      const result = await api.get("/shiftplan-control/drafts?grouped=true");
      setDrafts((result.data.drafts || []) as DraftSummary[]);
      setDraftGroups(result.data.groups || []);
    } catch { /* list refresh is best effort */ }
  };

  useEffect(() => { void loadDrafts(); }, []);

  const employees = useMemo(() => [...new Set((activeDraft?.shifts_json || []).map((entry) => entry.employee_name))]
    .sort((left, right) => left.localeCompare(right, "de")), [activeDraft]);
  const daysInActiveMonth = useMemo(() => {
    if (!activeDraft) return 31;
    const [year, month] = activeDraft.month.split("-").map(Number);
    return new Date(year, month, 0).getDate();
  }, [activeDraft]);
  const availableYears = useMemo(() => {
    const values = new Set(drafts.map((draft) => Number(draft.month.slice(0, 4))).filter(Number.isFinite));
    values.add(selectedYear);
    return [...values].sort((left, right) => left - right);
  }, [drafts, selectedYear]);

  const selectYear = async (year: number) => {
    setSelectedYear(year);
    if (!activeDraft || Number(activeDraft.month.slice(0, 4)) !== year) {
      const first = drafts.find(draft => Number(draft.month.slice(0, 4)) === year);
      if (first) await loadDraft(first.id); else setActiveDraft(null);
    }
  };

  const visibleGroups = draftGroups.filter(group => group.year === selectedYear
    && (viewMode === 'all' || group.type === viewMode)
    && (viewMode !== 'quarter' || group.quarter === selectedQuarter));

  const startEditMeta = () => {
    if (!activeDraft) return;
    setMetaTitle(activeDraft.title || "");
    setMetaDescription(activeDraft.description || "");
    setEditingMeta(true);
  };

  const saveMeta = async () => {
    if (!activeDraft) return;
    setMetaSaving(true);
    setError("");
    try {
      const title = metaTitle.trim();
      const description = metaDescription.trim();
      await updateDraftMetadata(activeDraft.id, { title, description });
      setActiveDraft((current) => current ? { ...current, title: title || null, description: description || null } : current);
      setEditingMeta(false);
      await refreshList();
    } catch (requestError: any) {
      setError(requestError.response?.data?.error || requestError.response?.data?.message || "Titel und Beschreibung konnten nicht gespeichert werden.");
    } finally {
      setMetaSaving(false);
    }
  };

  const submitFeedback = async () => {
    if (!activeDraft || suggestion.trim().length < 5) return;
    setSaving(true);
    setError("");
    try {
      const result = await api.post(`/shiftplan-control/drafts/${activeDraft.id}/feedback`, {
        employeeName: employeeName || null,
        day: day || null,
        suggestion: suggestion.trim(),
      });
      setSuggestion("");
      setDay("");
      setEmployeeName("");
      setFeedback((current) => [result.data.feedback, ...current]);
      setDrafts((current) => current.map((draft) => draft.id === activeDraft.id
        ? { ...draft, feedback_count: Number(draft.feedback_count || 0) + 1, open_feedback_count: Number(draft.open_feedback_count || 0) + 1 }
        : draft));
    } catch (requestError: any) {
      setError(requestError.response?.data?.error || requestError.response?.data?.message || "Der Kommentar konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  };

  const submitVote = async (vote: "approve" | "needs_changes") => {
    if (!activeDraft || voting) return;
    setVoting(true);
    setError("");
    try {
      const result = await api.put(`/shiftplan-control/drafts/${activeDraft.id}/vote`, { vote });
      setVotes(result.data.votes || votes);
      setCurrentVote(result.data.currentVote || vote);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || requestError.response?.data?.error || "Der Vote konnte nicht gespeichert werden.");
    } finally {
      setVoting(false);
    }
  };

  const exportDraft = async (draft: DraftSummary, variant: ExcelExportVariant = "team", include?: ExcelExportInclude) => {
    setExportingId(draft.id);
    setError("");
    try {
      const response = await api.get(`/shiftplan-control/drafts/${draft.id}/excel`, { responseType: "blob", params: excelExportParams(variant, include) });
      const disposition = String(response.headers?.["content-disposition"] || "");
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || `Dienstplan_${draft.month}_v${draft.version}.xlsx`;
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || "Der Excel-Export konnte nicht erstellt werden.");
    } finally {
      setExportingId(null);
    }
  };

  return (
    <EnterprisePageShell className="drafts-enterprise pb-16 overflow-visible">
      <ExcelExportDialog
        open={managementExportOpen && activeDraft !== null}
        subject={activeDraft ? `${formatMonth(activeDraft.month)} v${activeDraft.version}` : undefined}
        busy={exportingId !== null}
        onCancel={() => setManagementExportOpen(false)}
        onConfirm={(include) => {
          setManagementExportOpen(false);
          if (activeDraft) void exportDraft(activeDraft, "management", include);
        }}
      />
      <div ref={stickyBarRef} className="sticky top-0 z-[60] rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-2 backdrop-blur-md"><ShiftTimeLegend shiftTimes={shiftTimes} showTitle /></div>
      <section className="rounded-xl border border-slate-700 bg-slate-900 p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl">
            <div className="liquid-eyebrow"><Sparkles className="h-3.5 w-3.5" /> Gemeinsam planen</div>
            <h1 className="mt-4 text-3xl font-black tracking-tight text-foreground md:text-5xl">Dienstplan-Drafts</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">Monate, Quartale und Jahresplanungen ausklappen, prüfen und mit einem Excel-Reiter je Monat exportieren.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={selectedYear} onChange={(event) => void selectYear(Number(event.target.value))} className="rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm">
              {availableYears.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
            <FieldHelp text={isGerman ? "Wählt das Jahr, dessen Dienstplan-Entwürfe angezeigt werden." : "Chooses the year whose shift plan drafts are shown."} />
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter">
              {([["all", "Alle"], ["month", "Monat"], ["quarter", "Quartal"], ["year", "Jahr"], ["custom", "Monatsauswahl"]] as [ViewMode, string][]).map(([mode, label]) => (
                <button key={mode} type="button" aria-pressed={viewMode === mode} onClick={() => setViewMode(mode)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${viewMode === mode ? "border-blue-400 bg-blue-500/20 text-blue-100" : "border-slate-600 bg-slate-950 text-muted-foreground hover:text-foreground"}`}>{label}</button>
              ))}
            </div>
            <FieldHelp text={isGerman ? "Filtert die Entwürfe nach Zeitraum: alle, ein einzelner Monat, ein Quartal, das Jahr oder eine eigene Monatsauswahl." : "Filters the drafts by period: all, a single month, a quarter, the year or a custom selection of months."} />
            {viewMode === 'quarter' && <><select aria-label="Quartal" value={selectedQuarter} onChange={event => setSelectedQuarter(Number(event.target.value))} className="rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm">
              {[1, 2, 3, 4].map(quarter => <option key={quarter} value={quarter}>Q{quarter}</option>)}
            </select><FieldHelp text={isGerman ? "Wählt das Quartal aus, dessen Entwürfe angezeigt werden. Nur sichtbar, wenn der Filter „Quartal“ aktiv ist." : "Chooses the quarter whose drafts are shown. Only visible when the 'Quarter' filter is active."} /></>}
            <Button onClick={loadDrafts} disabled={loading} className="liquid-button"><RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Aktualisieren</Button>
            <FieldHelp text={isGerman ? "Lädt die Entwürfe und Pläne neu, damit du den aktuellen Stand siehst." : "Reloads the drafts and plans so you see the current status."} />
          </div>
        </div>
      </section>

      {error ? <div className="mt-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-200">{error}</div> : null}

      <div className="mt-5 grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="liquid-panel h-fit rounded-[26px] p-3">
            <div className="px-3 pb-3 pt-2 text-xs font-bold uppercase tracking-[0.2em] text-cyan-300/80">Verfügbare Drafts</div>
            <div className="space-y-2">
              <GroupedDraftList groups={visibleGroups} activeId={activeDraft?.id}
                onOpen={draft => void loadDraft(draft.id)} onExportMonth={(draft, variant, include) => void exportDraft(draft, variant, include)} onError={setError}
                onMetadataSaved={refreshList} onDeleted={async (ids) => { if (activeDraft && ids.includes(activeDraft.id)) setActiveDraft(null); await refreshList(); }} />
              {!visibleGroups.length && !loading && <p className="px-3 py-8 text-center text-sm text-muted-foreground">Für diesen Filter sind noch keine Drafts vorhanden.</p>}
            </div>
          </aside>

          <div className="min-w-0 space-y-5">
            {activeDraft ? (
              <>
                <section className="liquid-panel rounded-[26px] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 max-w-2xl flex-1">
                      <div className="liquid-eyebrow"><CalendarRange className="h-3.5 w-3.5" /> {statusLabel(activeDraft.status)} · {formatMonth(activeDraft.month)} v{activeDraft.version}</div>
                      {editingMeta ? (
                        <div className="mt-3 space-y-2">
                          <Input value={metaTitle} maxLength={200} onChange={(event) => setMetaTitle(event.target.value)} placeholder="Titel" />
                          <FieldHelp text={isGerman ? "Der Titel des Entwurfs, zum Beispiel „Plan Mai 2026 Frühschicht“. Er hilft dem Team, den Entwurf wiederzufinden." : "The title of the draft, for example 'Plan May 2026 early shift'. It helps the team find the draft."} />
                          <textarea value={metaDescription} maxLength={2000} rows={3} onChange={(event) => setMetaDescription(event.target.value)} className="w-full rounded-xl p-3 text-sm" placeholder="Beschreibung" />
                          <FieldHelp text={isGerman ? "Kurze Beschreibung des Entwurfs, etwa was geändert wurde oder worauf es ankommt." : "Short description of the draft, for example what changed or what matters most."} />
                          <div className="flex gap-2">
                            <Button type="button" onClick={() => void saveMeta()} disabled={metaSaving}>{metaSaving ? "Speichert..." : "Speichern"}</Button>
                            <FieldHelp text={isGerman ? "Übernimmt Titel und Beschreibung für diesen Entwurf." : "Applies the title and description to this draft."} />
                            <Button type="button" variant="outline" onClick={() => setEditingMeta(false)} disabled={metaSaving}>Abbrechen</Button>
                            <FieldHelp text={isGerman ? "Verwirft die Änderungen an Titel und Beschreibung." : "Discards the changes to title and description."} />
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="mt-3 flex items-start gap-2">
                            <h2 className="text-2xl font-black text-foreground break-words">{activeDraft.title || formatMonth(activeDraft.month)}</h2>
                            {activeDraft.status !== "activated" && <><Button type="button" size="icon" variant="ghost" aria-label="Titel und Beschreibung bearbeiten" onClick={startEditMeta}><Pencil className="h-4 w-4" /></Button><FieldHelp text={isGerman ? "Öffnet Titel und Beschreibung zum Bearbeiten. Nicht verfügbar, sobald der Plan aktiviert wurde." : "Opens title and description for editing. Not available once the plan has been activated."} /></>}
                          </div>
                          {activeDraft.description && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{activeDraft.description}</p>}
                          {activeDraft.note && <p className="mt-2 text-xs text-muted-foreground">{activeDraft.note}</p>}
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" onClick={() => void submitVote("approve")} disabled={voting} className={currentVote === "approve" ? "border-emerald-400 bg-emerald-500/15 text-emerald-200" : "border-slate-600"}><ThumbsUp className="mr-2 h-4 w-4" />Passt für mich ({votes.approve || 0})</Button>
                      <FieldHelp text={isGerman ? "Du bestätigst, dass der Plan für dich passt. Deine Stimme wird gezählt und zeigt die Zustimmung im Team." : "You confirm the plan works for you. Your vote is counted and shows team agreement."} />
                      <Button type="button" variant="outline" onClick={() => void submitVote("needs_changes")} disabled={voting} className={currentVote === "needs_changes" ? "border-amber-400 bg-amber-500/15 text-amber-100" : "border-slate-600"}><ThumbsDown className="mr-2 h-4 w-4" />Änderung nötig ({votes.needs_changes || 0})</Button>
                      <FieldHelp text={isGerman ? "Du meldest, dass am Plan noch etwas geändert werden sollte. Schreibe danach unten einen Kommentar, was angepasst werden soll." : "You report that the plan still needs changes. Then write a comment below describing what should be adjusted."} />
                      <Button type="button" variant="outline" onClick={() => void exportDraft(activeDraft, "team")} disabled={exportingId === activeDraft.id} className="border-slate-600 bg-slate-950/40"><FileSpreadsheet className="mr-2 h-4 w-4" />{exportingId === activeDraft.id ? "Excel wird erstellt..." : "Excel fürs Team"}</Button>
                      <FieldHelp text={isGerman ? "Erstellt eine Excel-Datei des Plans, die du für das Team herunterladen kannst." : "Creates an Excel file of the plan that you can download for the team."} />
                      {user.isAdmin ? <><Button type="button" variant="outline" onClick={() => setManagementExportOpen(true)} disabled={exportingId === activeDraft.id} className="border-slate-600 bg-slate-950/40"><BarChart3 className="mr-2 h-4 w-4" />Excel für die Leitung</Button><FieldHelp text={isGerman ? "Erstellt eine Excel-Datei mit Auswertungen für die Leitung. Diese Schaltfläche ist nur für Administratoren sichtbar." : "Creates an Excel file with evaluations for management. This button is only visible to administrators."} /></> : null}
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2" aria-label="Farblegende Schichten">{SHIFT_COLOR_LEGEND.map((item) => <span key={item.kind} style={getShiftKindStyle(item.kind)} className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-bold"><strong>{item.code}</strong>{item.label}</span>)}<ColoLegend isGerman />{activeDraft.config_snapshot?.planReport?.colo?.enabled ? <span className="inline-flex items-center gap-2 rounded-md border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-bold text-cyan-100"><strong>Colo</strong>{activeDraft.config_snapshot.planReport.colo.assigned}/{activeDraft.config_snapshot.planReport.colo.requiredAssignments} besetzt</span> : (activeDraft.config_snapshot?.planReport?.colo ? <span className="inline-flex items-center gap-2 rounded-md border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-100"><strong>Colo</strong>Colo-Planung ist in den Admin-Einstellungen ausgeschaltet, deshalb gibt es keine COLO-Markierungen</span> : null)}<span className="inline-flex items-center gap-2 rounded-md border border-orange-400/40 bg-orange-500/10 px-2.5 py-1 text-xs font-bold text-orange-100"><strong>Ü</strong>= Überbesetzung Spätschicht (Do/Fr)</span><span className="inline-flex items-center gap-2 rounded-md border border-sky-400/40 bg-sky-500/10 px-2.5 py-1 text-xs font-bold text-sky-100"><strong>✎</strong>= manuell geändert</span></div>
                  <DraftSettingsPanel settings={activeDraft.config_snapshot?.planningSettings} isGerman />
                </section>

                {canEditDrafts && activeDraft.status !== "activated" ? (
                  // Same editor as in the generator: pick a cell, swap two shifts or set a shift by hand.
                  <section className="liquid-panel rounded-[26px] p-3">
                    <DraftDayEditor draft={activeDraft as any} onCellChange={editDraftCell} isGerman={isGerman} />
                    <div className="my-5 border-t border-border/30" />
                    <DraftShiftTable
                      draft={activeDraft as any}
                      onCellChange={editDraftCell}
                      onSwap={swapDraftCells}
                      onColoChange={editDraftColo}
                    />
                  </section>
                ) : (
                  <section className="liquid-panel rounded-[26px]"><DraftScheduleTable draft={activeDraft} /></section>
                )}
                <CostControlPanel costControl={activeDraft.cost_control} isGerman />

                <section className="grid gap-5 lg:grid-cols-2">
                  <div className="liquid-panel rounded-[26px] p-5">
                    <div className="flex items-center gap-3"><MessageSquarePlus className="h-5 w-5 text-cyan-300" /><h3 className="text-lg font-bold">Kommentar oder Verbesserung</h3></div>
                    <p className="mt-2 text-xs text-muted-foreground">Dein Name wird automatisch aus dem verifizierten Jarvis-Profil übernommen.</p>
                    <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_110px]">
                      <div className="flex min-w-0 items-center gap-1.5"><div className="min-w-0 flex-1"><SearchableSelect value={employeeName} onChange={setEmployeeName} emptyLabel="Allgemeiner Kommentar" searchPlaceholder="Mitarbeiter suchen…" options={employees.map((employee) => ({ value: employee, label: `Bezug: ${employee}` }))} /></div><FieldHelp text={isGerman ? "Optional: Wähle einen Mitarbeiter, auf den sich dein Kommentar bezieht. Ohne Auswahl gilt er für den ganzen Plan." : "Optional: choose an employee your comment refers to. Without a choice it applies to the whole plan."} /></div>
                      <div className="flex min-w-0 items-center gap-1.5"><Input type="number" min="1" max={daysInActiveMonth} value={day} onChange={(event) => setDay(event.target.value)} placeholder="Tag (optional)" /><FieldHelp text={isGerman ? "Optional: der Tag im Monat, auf den sich der Kommentar bezieht, zum Beispiel 14 für den 14. des Monats." : "Optional: the day of the month the comment refers to, for example 14 for the 14th."} /></div>
                    </div>
                    <textarea value={suggestion} onChange={(event) => setSuggestion(event.target.value)} rows={4} className="mt-3 w-full rounded-xl p-3 text-sm" placeholder="Was sollte angepasst werden und warum?" />
                    <FieldHelp text={isGerman ? "Beschreibe kurz, was am Plan angepasst werden sollte und warum. Mindestens fünf Zeichen sind nötig." : "Briefly describe what should change in the plan and why. At least five characters are needed."} />
                    <Button onClick={submitFeedback} disabled={saving || suggestion.trim().length < 5} className="liquid-button mt-3 w-full">{saving ? "Wird gespeichert..." : "Kommentar senden"}</Button>
                    <FieldHelp text={isGerman ? "Sendet deinen Kommentar an die Planer. Der Button ist erst aktiv, wenn du mindestens fünf Zeichen eingegeben hast." : "Sends your comment to the planners. The button becomes active once you have entered at least five characters."} />
                  </div>

                  <div className="liquid-panel rounded-[26px] p-5">
                    <div className="flex items-center gap-3"><Clock3 className="h-5 w-5 text-violet-300" /><h3 className="text-lg font-bold">Kommentare & Verbesserungen</h3></div>
                    <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1">
                      {feedback.map((entry) => <article key={entry.id} className="rounded-2xl border border-white/8 bg-white/[0.035] p-3"><div className="flex items-center justify-between gap-3"><div className="font-semibold text-foreground">{entry.employee_name ? `Bezug: ${entry.employee_name}` : "Allgemeiner Kommentar"}{entry.day ? `, Tag ${entry.day}` : ""}</div><span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-emerald-300"><CheckCircle2 className="h-3 w-3" />{entry.status}</span></div><p className="mt-2 text-sm leading-5 text-muted-foreground">{entry.suggestion}</p><div className="mt-2 text-[10px] text-muted-foreground">{entry.created_by_name} · {new Date(entry.created_at).toLocaleString("de-DE")}</div></article>)}
                      {!feedback.length ? <div className="py-10 text-center text-sm text-muted-foreground">Noch keine Einwände oder Verbesserungen.</div> : null}
                    </div>
                  </div>
                </section>
              </>
            ) : <div className="liquid-panel rounded-[26px] p-12 text-center text-muted-foreground">{loading ? "Drafts werden geladen..." : "Noch kein Generator-Draft vorhanden."}</div>}
          </div>
        </div>
    </EnterprisePageShell>
  );
}
