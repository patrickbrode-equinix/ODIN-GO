/* ------------------------------------------------ */
/* SHIFTPLAN – PAGE                                 */
/* FINAL stabile Version (Restored Layout)          */
/* ------------------------------------------------ */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Calendar, Plus, Trash2, Users, Heart, AlertTriangle } from "lucide-react";
import { EnterprisePageShell, EnterpriseCard, EnterpriseHeader, ENT_SECTION_TITLE } from "../layout/EnterpriseLayout";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toast } from "sonner"; // [NEW]
import { ShiftplanTable } from "../shiftplan/ShiftplanTable";
import { buildShiftTimeMap, type ShiftTimeMap } from "../../utils/shiftTimes";
import { getShiftKindStyle, SHIFT_COLOR_LEGEND } from "../shiftplan/shiftColors";
import { ShiftTimeLegend } from "../shiftplan/ShiftTimeLegend";
import { ShiftplanUploadStatus } from "../shiftplan/ShiftplanUploadStatus";
import { ShiftContextMenu } from "../shiftplan/ShiftContextMenu";
import { useShiftSelection } from "../../hooks/useShiftSelection";
import { useHiddenEmployees } from "../../hooks/useHiddenEmployees";
import { ShiftImportDialog } from "../shiftplan/ShiftImportDialog"; // [NEW] Excel Import
import { HistoryDialog } from "../shiftplan/HistoryDialog"; // [NEW]
import { SickVisibilityDialog } from "../shiftplan/SickVisibilityDialog";
import { CompetencyModal } from "../shiftplan/CompetencyModal";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { isColoEmployee, parseColoPool } from "../../utils/colo";
import { buildColoMarkLookupFromRoles, coloMarkKey, isColoMarked } from "../../utils/coloMarks";
import { ColoLegend } from "../shiftplan/ColoBadge";
import { getPlanningMonth, usePlanningDateStore } from "../../store/planningDateStore";
import { useWeekplanRoleStore } from "../../store/weekplanRoleStore";

import {
  changeScheduleShifts,
  createManualShiftplanEmployee,
  deleteManualShiftplanEmployee,
  fetchSchedule,
  importSchedule,
  type ManualShiftplanEmployee,
} from "../shiftplan/shiftplan.api";
import { useShiftplanActions } from "../../hooks/useShiftplanActions";

import { useShiftStore } from "../../store/shiftStore";
import { formatMonthLabel } from "../../utils/dateFormat";
import { getHessenHolidayMap, getIslamicHolidayMap, HolidayMap } from "../../utils/deHolidays";
import { api } from "../../api/api";
import { logActivityEventSafe } from "../../api/activity";
import { fetchShiftHours, type ShiftHoursEmployee } from "../../api/shiftHours";
import { computeUnderstaffWarnings, type StaffingDefinitionLike, type StaffingDayLimitLike, type StaffingRuleLike } from "../shiftplan/shiftplan.warnings";
import {
  fetchShiftConfigStaffingLimits,
  fetchUnderstaffingSuggestions,
  type UnderstaffingSuggestionItem,
} from "../../api/shiftplanSuggestions";
import { calculateEmployeeHours, computeShiftChangeHoursDelta, formatHoursDelta, EmployeeMonthlyStats, HourLimitsConfig } from "../shiftplan/shiftplan.hours";
import { useWellbeingStore } from "../../store/wellbeingStore"; // [NEW]

import { fetchViolations, validateShiftplan, ShiftViolation } from "../../api/shiftValidation"; // [NEW]

// [NEW] Coverage Imports
import {
  EmployeeSkills,
  CoverageViolation,
  fetchSkills,
  fetchCoverageViolations,
  computeCoverage
} from "../../api/coverage";
import { usePersistentToggle } from "../../hooks/usePersistentToggle";
import { fetchStaffingResults, recomputeStaffing, StaffingResult } from "../../api/staffing";
import { fetchAbsences, fetchAbsenceConflicts, Absence, AbsenceConflict, createAbsence, deleteAbsence } from "../../api/absences";
import { buildHourAccountImpact, COMPENSATION_TRIGGER_MINUS_HOURS } from "../shiftplan/hourBalanceCompensation";
import { AbsenceQuickDialog } from "../shiftplan/AbsenceQuickDialog";
import { fetchConstraints, fetchViolations as fetchConstraintViolations, EmployeeConstraints, ConstraintViolation } from "../../api/constraints";
import { ConstraintDialog } from "../shiftplan/ConstraintDialog";
import { getShiftplanPreferences, updateShiftplanPreferences } from "../../api/userPreferences";
import { fetchAttendance, upsertAttendance, type AttendanceRecord } from "../../api/attendance";
import { FieldHelp } from "../ui/FieldHelp";

type IssuePriorityMode = "staffing_first" | "balanced" | "fairness_first";

type ShiftplanIssueInsight = {
  id: string;
  source: "understaffing" | "staffing" | "coverage" | "validation" | "absence" | "constraint";
  severity: "high" | "medium";
  title: string;
  detected: string;
  solution: string;
  meta: string;
  dateKey?: string;
  shiftType?: "night" | "late" | "early";
};

function hashString(value: string) {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
  return hash;
}

function parseIssueToggleSetting(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value === "true") return true;
    if (value === "false") return false;
  }
  return fallback;
}

function formatShiftTypeLabel(value: string, labels?: { early: string; late: string; night: string }) {
  const upper = String(value || "").toUpperCase();
  if (upper === "EARLY") return labels?.early || "Early";
  if (upper === "LATE") return labels?.late || "Late";
  if (upper === "NIGHT") return labels?.night || "Night";
  return value;
}

function formatIssuePriorityMode(mode: IssuePriorityMode, isGerman: boolean) {
  switch (mode) {
    case "staffing_first":
      return isGerman ? "Besetzung zuerst" : "Staffing first";
    case "fairness_first":
      return isGerman ? "Fairness zuerst" : "Fairness first";
    default:
      return isGerman ? "Ausgewogen" : "Balanced";
  }
}

function formatIssueSource(source: ShiftplanIssueInsight["source"], isGerman: boolean) {
  switch (source) {
    case "understaffing":
      return isGerman ? "Unterbesetzung" : "Understaffing";
    case "staffing":
      return isGerman ? "Staffing-Regel" : "Staffing rule";
    case "coverage":
      return isGerman ? "Skill-Abdeckung" : "Skill coverage";
    case "validation":
      return isGerman ? "Validierung" : "Validation";
    case "absence":
      return isGerman ? "Abwesenheit" : "Absence";
    case "constraint":
      return isGerman ? "Restriktion" : "Constraint";
    default:
      return source;
  }
}

function normalizeTargetHours(value: unknown, fallback = 174) {
  const parsed = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) && parsed >= 0 ? Number(parsed.toFixed(2)) : fallback;
}

function countWeekdays(year: number, month1: number) {
  const lastDay = new Date(year, month1, 0).getDate();
  let count = 0;
  for (let day = 1; day <= lastDay; day++) {
    const weekday = new Date(year, month1 - 1, day).getDay();
    if (weekday !== 0 && weekday !== 6) count++;
  }
  return count;
}

// Mirrors the backend: every full month has the configured monthly target (174 h from the admin menu).
function getWorkdayBasedTargetHours(_year: number, _month1: number, monthlyTarget: number, _annualTarget: number | null) {
  return monthlyTarget;
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function toIsoDate(year: number, monthIndex1: number, day: number) {
  return `${year}-${pad2(monthIndex1)}-${pad2(day)}`;
}

/* ------------------------------------------------ */
/* PAGE                                             */
/* ------------------------------------------------ */

export default function Shiftplan() {
  const shiftStore = useShiftStore();
  const { canWrite, user } = useAuth();
  const { language, t } = useLanguage();
  const wellbeingStore = useWellbeingStore(); // [NEW]
  const weekplanRoles = useWeekplanRoleStore((s) => s.roles);
  const fetchWeekplanRoles = useWeekplanRoleStore((s) => s.fetchRoles);
  const setWeekplanBulkRoles = useWeekplanRoleStore((s) => s.setBulkRoles);
  const removeWeekplanRoles = useWeekplanRoleStore((s) => s.removeRoles);
  const coloMarks = useMemo(() => buildColoMarkLookupFromRoles(weekplanRoles), [weekplanRoles]);
  const isGerman = language === "de";
  const shiftTypeLabels = {
    early: t("shiftplan.shiftEarly"),
    late: t("shiftplan.shiftLate"),
    night: t("shiftplan.shiftNight"),
  };

  const locale: "de-DE" | "en-US" = isGerman ? "de-DE" : "en-US";

  /* ------------------------------------------------ */
  /* STATE                                            */
  /* ------------------------------------------------ */

  /* monthsWithData + API mutations provided by hook */
  const { monthsWithData, refreshMonths } = useShiftplanActions();

  // The shown month travels along between the planning views (see planningDateStore).
  const [selectedYear, setSelectedYear] = useState(() => getPlanningMonth().year);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(() => getPlanningMonth().month - 1);
  // Height of the sticky month bar: the sticky date header of the table starts right below it.
  const monthBarRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const element = monthBarRef.current;
    const root = document.documentElement;
    if (!element) return undefined;
    const apply = () => root.style.setProperty("--shiftplan-month-bar", `${Math.ceil(element.getBoundingClientRect().height)}px`);
    apply();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--shiftplan-month-bar");
    };
  }, []);
  const setSharedPlanningMonth = usePlanningDateStore((state) => state.setMonth);
  useEffect(() => { setSharedPlanningMonth(selectedYear, selectedMonthIndex + 1); }, [selectedYear, selectedMonthIndex, setSharedPlanningMonth]);

  // View mode: month (default) or full-year overview
  const [viewMode, setViewMode] = useState<"month" | "year">("month");



  const [schedule, setSchedule] = useState<Record<string, any>>({});
  const [manualEmployees, setManualEmployees] = useState<ManualShiftplanEmployee[]>([]);
  const [manualEmployeeDraft, setManualEmployeeDraft] = useState("");
  const [manualEmployeesSaving, setManualEmployeesSaving] = useState(false);
  const [daysInMonth, setDaysInMonth] = useState<number>(31);
  const [loading, setLoading] = useState(false);
  const [coloPool, setColoPool] = useState<string[]>([]);
  const [dispatcherConfig, setDispatcherConfig] = useState<{ enabled: boolean; priorities: string[] }>({ enabled: true, priorities: [] });
  const [shiftTimes, setShiftTimes] = useState<ShiftTimeMap>({});
  const [shiftDefinitions, setShiftDefinitions] = useState<StaffingDefinitionLike[]>([]);
  const [staffingRuleConfig, setStaffingRuleConfig] = useState<StaffingRuleLike[]>([]);
  const [staffingDayLimits, setStaffingDayLimits] = useState<StaffingDayLimitLike[]>([]);
  // DBS pool members can have individual times; their paid hours replace the shift default.
  const [dbsOwnHours, setDbsOwnHours] = useState<Record<string, Record<string, number>>>({});
  const [suggestionsMap, setSuggestionsMap] = useState<Map<string, UnderstaffingSuggestionItem>>(new Map());
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);

  // [NEW] Shift Violations
  const [violations, setViolations] = useState<ShiftViolation[]>([]);

  // Full-year view data (loaded only in year mode)
  const [yearSchedules, setYearSchedules] = useState<Record<string, Record<string, any>>>({});
  const [yearLoading, setYearLoading] = useState(false);

  // Panels visibility
  const [warningsVisible, setWarningsVisible] = useState(false);
  const [warningDialogOpen, setWarningDialogOpen] = useState(false);
  const [hiddenPanelVisible, setHiddenPanelVisible] = useState(false);
  // [NEW] Wellbeing Panel
  const [wellbeingVisible, setWellbeingVisible] = useState(false);

  const [isEditMode, setIsEditMode] = useState(false);
  // Month without any plan: the table shows a read-only placeholder (everybody on E2, Mon-Fri) and a notice.
  const [isPlaceholderMonth, setIsPlaceholderMonth] = useState(false);
  const [sickVisibilityOpen, setSickVisibilityOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<null | { employeeName: string; day: number; current: string }>(null);
  const EMPTY = "__EMPTY__";
  const [editValue, setEditValue] = useState<string>(EMPTY);
  const [manualChangeOpen, setManualChangeOpen] = useState(false);
  const [manualChangeConfirmOpen, setManualChangeConfirmOpen] = useState(false);
  const [manualChangeSaving, setManualChangeSaving] = useState(false);
  const [manualChangeTarget, setManualChangeTarget] = useState<null | {
    employeeName: string;
    changes: Array<{ day: number; current: string | null }>;
  }>(null);
  const [manualChangeValue, setManualChangeValue] = useState("");
  // Quick absence dialog (right-click on an employee name): employee whose dialog is open.
  const [absenceDialogEmployee, setAbsenceDialogEmployee] = useState<string | null>(null);
  // Compensation day decisions in the confirm dialog: true = accepted, false = declined.
  const [compensationDecisions, setCompensationDecisions] = useState<Record<number, boolean>>({});

  // [NEW] Skills & Coverage State
  const [showSkills, setShowSkills] = usePersistentToggle("shiftplan-show-skills", false);
  const [employeeSkills, setEmployeeSkills] = useState<Map<string, EmployeeSkills>>(new Map());
  const [coverageViolations, setCoverageViolations] = useState<CoverageViolation[]>([]);

  // [NEW] Staffing Results
  const [staffingResults, setStaffingResults] = useState<StaffingResult[]>([]);

  // [NEW] Absences & Conflicts
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [absenceConflicts, setAbsenceConflicts] = useState<AbsenceConflict[]>([]);

  // New Selection Hook
  const { selection, selectCell, clearSelection, isSelected, getSelectedKeys } = useShiftSelection();

  // Context Menu State
  const [contextMenu, setContextMenu] = useState<{ anchorEl: HTMLElement; employeeName: string } | null>(null);

  // Swap Dialog State
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapFrom, setSwapFrom] = useState<null | { employeeName: string; day: number }>(null);
  const [swapToEmployee, setSwapToEmployee] = useState<string>("");
  const [swapToDay, setSwapToDay] = useState<string>("");

  // Hide employees (global hook)
  const { hiddenEmployees, hideEmployee, unhideEmployee, unhideAll, isHidden } = useHiddenEmployees();

  // Highlight Today Request
  const [highlightRequest, setHighlightRequest] = useState<number>(0);

  // [NEW] Hessen Holidays
  const [showHolidayOverlay, setShowHolidayOverlay] = useState(false);
  const [holidayListOpen, setHolidayListOpen] = useState(false);
  const [holidayMap, setHolidayMap] = useState<HolidayMap>({});

  // [NEW] History Dialog
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<string | undefined>(undefined);

  // [NEW] Constraints Dialog
  const [constraintsOpen, setConstraintsOpen] = useState(false);
  const [constraintsTarget, setConstraintsTarget] = useState<string | undefined>(undefined);

  // [NEW] Competency Modal
  const [competencyOpen, setCompetencyOpen] = useState(false);
  const [competencyTarget, setCompetencyTarget] = useState<string>("");

  // [NEW] Constraints Data
  const [constraintsMap, setConstraintsMap] = useState<Record<string, EmployeeConstraints>>({});
  const [constraintViolations, setConstraintViolations] = useState<ConstraintViolation[]>([]);

  // [NEW] Filter State
  const [searchTerm, setSearchTerm] = useState("");
  const [showNightOnly, setShowNightOnly] = useState(false);
  const [showWeekendOnly, setShowWeekendOnly] = useState(false);
  const [showWarningsOnly, setShowWarningsOnly] = useState(false);
  const [showManualOnly, setShowManualOnly] = useState(false);
  const [showUnderstaffedOnly, setShowUnderstaffedOnly] = useState(false); // Not used yet in logic but requested
  const [issuePanelEnabled, setIssuePanelEnabled] = useState(true);
  const [issueShowSolutions, setIssueShowSolutions] = useState(true);
  const [issuePriorityMode, setIssuePriorityMode] = useState<IssuePriorityMode>("balanced");
  const [skillsEnabled, setSkillsEnabled] = useState(false);
  const [hourLimits, setHourLimits] = useState<HourLimitsConfig>({ maxDailyHours: 10, maxWeeklyHours: 48, dailyMode: 'warn', weeklyMode: 'warn' });
  const [configuredMonthlyTargetHours, setDefaultTargetHours] = useState(174);
  const [annualTargetHours, setAnnualTargetHours] = useState<number | null>(null);
  const [employeeYearProgress, setEmployeeYearProgress] = useState<Map<string, ShiftHoursEmployee>>(new Map());
  const [employeeYearProgressLoading, setEmployeeYearProgressLoading] = useState(false);

  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceRecord>>({});
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [attendanceTarget, setAttendanceTarget] = useState<{ employeeName: string; day: number; date: string } | null>(null);
  const [attendanceSelectionTargets, setAttendanceSelectionTargets] = useState<Array<{ employeeName: string; day: number; date: string }>>([]);
  const [attendanceApplyToSelection, setAttendanceApplyToSelection] = useState(false);
  const [attendanceArrival, setAttendanceArrival] = useState("");
  const [attendanceDeparture, setAttendanceDeparture] = useState("");
  const [attendanceNote, setAttendanceNote] = useState("");

  // Load Preferences
  useEffect(() => {
    getShiftplanPreferences().then(prefs => {
      if (prefs.searchTerm !== undefined) setSearchTerm(prefs.searchTerm);
      if (prefs.showNightOnly !== undefined) setShowNightOnly(prefs.showNightOnly);
      if (prefs.showWeekendOnly !== undefined) setShowWeekendOnly(prefs.showWeekendOnly);
      if (prefs.showWarningsOnly !== undefined) setShowWarningsOnly(prefs.showWarningsOnly);
    });
  }, []);

  useEffect(() => {
    api.get("/app-settings")
      .then((res) => {
        const settings = res.data || {};
        setColoPool(parseColoPool(settings["shiftplan.colo_pool"]));
        let dispatcherPriorities = parseColoPool(settings["shiftplan.dispatcher_pool"]);
        let dispatcherEnabled = false;
        setDispatcherConfig({ enabled: dispatcherEnabled, priorities: dispatcherPriorities });
        setIssuePanelEnabled(parseIssueToggleSetting(settings["shiftplan.issue_panel_enabled"], true));
        setIssueShowSolutions(parseIssueToggleSetting(settings["shiftplan.issue_show_solutions"], true));
        setSkillsEnabled(parseIssueToggleSetting(settings["shiftplan.skills_enabled"], false));
        const nextMode = settings["shiftplan.issue_priority_mode"];
        if (nextMode === "staffing_first" || nextMode === "balanced" || nextMode === "fairness_first") {
          setIssuePriorityMode(nextMode);
        }
        // Hour limits
        const dh = parseFloat(settings["shiftplan.max_daily_hours"]);
        const wh = parseFloat(settings["shiftplan.max_weekly_hours"]);
        setHourLimits({
          maxDailyHours: Number.isFinite(dh) ? dh : 10,
          maxWeeklyHours: Number.isFinite(wh) ? wh : 48,
          dailyMode: (settings["shiftplan.daily_mode"] as HourLimitsConfig['dailyMode']) || 'warn',
          weeklyMode: (settings["shiftplan.weekly_mode"] as HourLimitsConfig['weeklyMode']) || 'warn',
        });
      })
      .catch(() => {
        setIssuePanelEnabled(true);
        setIssueShowSolutions(true);
        setIssuePriorityMode("balanced");
        setSkillsEnabled(false);
      });
  }, []);

  useEffect(() => {
    api.get("/shift-config/definitions")
      .then(({ data }) => {
        setShiftTimes(buildShiftTimeMap(data?.definitions));
        setShiftDefinitions(Array.isArray(data?.definitions) ? (data.definitions as StaffingDefinitionLike[]) : []);
      })
      .catch(() => {
        setShiftTimes({});
        setShiftDefinitions([]);
      });
    api.get("/shift-config/special-pools/DBS")
      .then(({ data }) => {
        const next: Record<string, Record<string, number>> = {};
        for (const entry of data?.assignments || []) {
          const hours = Number(entry?.duration_hours);
          if (entry?.employee_name && Number.isFinite(hours) && hours > 0) next[String(entry.employee_name)] = { DBS: hours };
        }
        setDbsOwnHours(next);
      })
      .catch(() => setDbsOwnHours({}));
    fetchShiftConfigStaffingLimits()
      .then(({ rules, dayLimits }) => {
        setStaffingRuleConfig(rules);
        setStaffingDayLimits(dayLimits);
      })
      .catch(() => {
        setStaffingRuleConfig([]);
        setStaffingDayLimits([]);
      });
  }, []);

  // Load Hessen Holidays per year
  useEffect(() => {
    // Use frontend calculation for instant results (no backend call needed)
    setHolidayMap(getHessenHolidayMap(selectedYear, isGerman ? "de" : "en"));
  }, [isGerman, selectedYear]);

  // Save Preferences (Debounced for search?) 
  // For simplicity, save strictly when values change.
  useEffect(() => {
    const timer = setTimeout(() => {
      updateShiftplanPreferences({
        searchTerm,
        showNightOnly,
        showWeekendOnly,
        showWarningsOnly
      }).catch(err => console.error("Failed to save prefs", err));
    }, 1000);
    return () => clearTimeout(timer);
  }, [searchTerm, showNightOnly, showWeekendOnly, showWarningsOnly]);

  const cellKey = (employeeName: string, day: number) => `${employeeName}|||${day}`;
  const attendanceKey = (employeeName: string, date: string) => `${employeeName}|||${date}`;

  const canEdit = user.isAdmin && canWrite("shiftplan");

  const loadMonthAttendance = useCallback(async (year: number, monthIndex1: number, totalDays: number) => {
    try {
      const from = toIsoDate(year, monthIndex1, 1);
      const to = toIsoDate(year, monthIndex1, totalDays);
      const records = await fetchAttendance(from, to);
      const map: Record<string, AttendanceRecord> = {};
      for (const record of records) {
        const dateValue = String(record.date || "").split("T")[0];
        map[attendanceKey(record.employee_name, dateValue)] = record;
      }
      setAttendanceMap(map);
    } catch {
      setAttendanceMap({});
    }
  }, []);

  const applyAttendance = useCallback(async () => {
    if (!attendanceTarget) return;
    try {
      const targets = attendanceApplyToSelection && attendanceSelectionTargets.length > 0
        ? attendanceSelectionTargets
        : [attendanceTarget];

      const nextRecords: Record<string, AttendanceRecord> = {};
      for (const target of targets) {
        const result = await upsertAttendance({
          employee_name: target.employeeName,
          date: target.date,
          arrival_time: attendanceArrival || null,
          departure_time: attendanceDeparture || null,
          note: attendanceNote || null,
        });
        nextRecords[attendanceKey(target.employeeName, target.date)] = result;
      }

      setAttendanceMap((prev) => ({
        ...prev,
        ...nextRecords,
      }));
      setAttendanceOpen(false);
      toast.success(
        targets.length > 1
          ? (isGerman ? `Kommen/Gehen für ${targets.length} Einträge gespeichert.` : `Arrival/departure saved for ${targets.length} entries.`)
          : (isGerman ? "Kommen/Gehen gespeichert." : "Arrival/departure saved.")
      );
    } catch {
      toast.error(isGerman ? "Speichern fehlgeschlagen." : "Save failed.");
    }
  }, [attendanceApplyToSelection, attendanceArrival, attendanceDeparture, attendanceNote, attendanceSelectionTargets, attendanceTarget, isGerman]);

  /* ------------------------------------------------ */
  /* HELPERS                                         */
  /* ------------------------------------------------ */

  const activeMonthLabel = formatMonthLabel(
    selectedYear,
    selectedMonthIndex + 1,
    locale
  );

  const monthIndex1 = selectedMonthIndex + 1;

  const holidays = useMemo(() => getHessenHolidayMap(selectedYear, isGerman ? "de" : "en"), [isGerman, selectedYear]);
  const islamicHolidays = useMemo(() => getIslamicHolidayMap(selectedYear, isGerman ? "de" : "en"), [isGerman, selectedYear]);
  const absencesByEmployee = useMemo(() => {
    const grouped = new Map<string, Absence[]>();
    for (const absence of absences) {
      const employeeName = String(absence.employee_name || "").trim();
      if (!employeeName) continue;
      if (!grouped.has(employeeName)) grouped.set(employeeName, []);
      grouped.get(employeeName)!.push(absence);
    }
    return grouped;
  }, [absences]);

  const logShiftplanEvent = (action: string, details: Record<string, unknown> = {}) => {
    logActivityEventSafe({
      action,
      module: "SHIFTPLAN",
      details: {
        year: selectedYear,
        month: monthIndex1,
        viewMode,
        ...details,
      },
    });
  };

  const handleToggleHolidayOverlay = () => {
    const nextState = !showHolidayOverlay;
    logShiftplanEvent("SHIFTPLAN_HOLIDAYS_TOGGLE", { enabled: nextState });
    setShowHolidayOverlay(nextState);
  };

  const handleToggleWarnings = () => {
    const nextState = !warningsVisible;
    logShiftplanEvent("SHIFTPLAN_WARNINGS_TOGGLE", { enabled: nextState });
    setWarningsVisible(nextState);
  };

  const handleOpenWarningsDialog = () => {
    logShiftplanEvent("SHIFTPLAN_WARNINGS_DIALOG_OPEN", {});
    setWarningDialogOpen(true);
  };

  const handleToggleWellbeing = () => {
    const nextState = !wellbeingVisible;
    logShiftplanEvent("SHIFTPLAN_WELLBEING_TOGGLE", { enabled: nextState });
    setWellbeingVisible(nextState);
  };

  const handleToggleHiddenPanel = () => {
    const nextState = !hiddenPanelVisible;
    logShiftplanEvent("SHIFTPLAN_HIDDEN_PANEL_TOGGLE", { enabled: nextState, hiddenEmployees: hiddenEmployees.size });
    setHiddenPanelVisible(nextState);
  };

  const handleShiftplanYearChange = (delta: number) => {
    const nextYear = selectedYear + delta;
    logShiftplanEvent("SHIFTPLAN_YEAR_CHANGE", { nextYear });
    setSelectedYear(nextYear);
  };

  const handleShiftplanMonthSelect = (monthIndex: number) => {
    if (monthIndex === selectedMonthIndex) return;

    logShiftplanEvent("SHIFTPLAN_MONTH_SELECT", { nextMonth: monthIndex + 1 });
    setSelectedMonthIndex(monthIndex);

    if (viewMode === "year") {
      const el = document.getElementById(`shiftplan-month-${monthIndex + 1}`);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  useEffect(() => {
    let cancelled = false;

    api.get("/shift-config/planning-config")
      .then((res) => {
        if (cancelled) return;

        setDefaultTargetHours(normalizeTargetHours(res.data?.config?.monthly_target_hours, 174));
        const annual = Number.parseFloat(String(res.data?.config?.annual_target_hours ?? ""));
        setAnnualTargetHours(Number.isFinite(annual) && annual > 0 ? annual : null);
      })
      .catch(() => {
        if (cancelled) return;
        setDefaultTargetHours(174);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setEmployeeYearProgressLoading(true);

    fetchShiftHours(selectedYear)
      .then((response) => {
        if (cancelled) return;
        const next = new Map<string, ShiftHoursEmployee>();
        for (const entry of response.employees || []) {
          const key = String(entry.employee_name || "").trim();
          if (!key) continue;
          next.set(key, entry);
        }
        setEmployeeYearProgress(next);
      })
      .catch(() => {
        if (cancelled) return;
        setEmployeeYearProgress(new Map());
      })
      .finally(() => {
        if (!cancelled) setEmployeeYearProgressLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedYear]);

  const warningsComputed = useMemo(
    () =>
      computeUnderstaffWarnings(schedule || {}, selectedYear, monthIndex1, daysInMonth, new Date(), {
        definitions: shiftDefinitions,
        staffingRules: staffingRuleConfig,
        staffingDayLimits,
        holidays,
      }),
    [schedule, selectedYear, monthIndex1, daysInMonth, shiftDefinitions, staffingRuleConfig, staffingDayLimits, holidays]
  );

  const warningsForMonthTable = warningsVisible ? warningsComputed : [];

  // Cheap fingerprint of schedule + absences so suggestions refresh when the plan changes materially.
  const suggestionsVersion = useMemo(() => {
    let acc = "";
    for (const [name, plan] of Object.entries(schedule || {})) {
      acc += `${name}:`;
      for (const [day, code] of Object.entries((plan as Record<string, unknown>) || {})) acc += `${day}=${String(code || "")},`;
      acc += ";";
    }
    for (const absence of absences) acc += `${absence.employee_name}|${absence.start_date}|${absence.end_date}|${absence.type};`;
    return hashString(acc);
  }, [schedule, absences]);

  const hasUnderstaffing = warningsComputed.length > 0;
  const suggestionsActive = viewMode === "month" && (warningsVisible || warningDialogOpen) && hasUnderstaffing;

  useEffect(() => {
    if (!suggestionsActive) {
      setSuggestionsLoading(false);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setSuggestionsLoading(true);
    const timer = setTimeout(() => {
      fetchUnderstaffingSuggestions(selectedYear, monthIndex1, controller.signal)
        .catch(() => [] as UnderstaffingSuggestionItem[])
        .then((items) => {
          if (cancelled) return;
          const next = new Map<string, UnderstaffingSuggestionItem>();
          for (const item of items) {
            if (item && item.date && item.shiftType) next.set(`${item.date}|${item.shiftType}`, item);
          }
          setSuggestionsMap(next);
          setSuggestionsLoading(false);
        });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [suggestionsActive, selectedYear, monthIndex1, suggestionsVersion]);

  const renderSuggestions = (dateKey: string, shiftType: string) => {
    if (!issueShowSolutions) return null;
    const item = suggestionsMap.get(`${dateKey}|${shiftType}`);
    if (!item) {
      return suggestionsLoading ? (
        <div className="mt-2 text-xs italic text-muted-foreground">{isGerman ? "Ersatz wird berechnet…" : "Calculating replacements…"}</div>
      ) : null;
    }
    const candidates = Array.isArray(item.candidates) ? item.candidates : [];
    return (
      <div className="mt-2 space-y-1.5">
        {suggestionsLoading ? (
          <div className="text-xs italic text-muted-foreground">{isGerman ? "Ersatz wird berechnet…" : "Calculating replacements…"}</div>
        ) : null}
        {candidates.length === 0 ? (
          <div className="text-xs text-muted-foreground">{isGerman ? "Kein konfliktfreier Ersatz verfügbar" : "No conflict-free replacement available"}</div>
        ) : (
          candidates.map((candidate) => {
            const level = candidate.wellbeing?.level || "ok";
            const note = candidate.wellbeing?.note;
            return (
              <div key={candidate.employee} className="rounded-lg border border-border bg-muted/25 px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-semibold text-foreground">{candidate.employee}</span>
                  <span className="text-xs text-muted-foreground">
                    {candidate.fromShiftCode ? `${isGerman ? "aktuell" : "current"}: ${candidate.fromShiftCode}` : isGerman ? "frei" : "off"}
                  </span>
                  {level !== "ok" ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        level === "high"
                          ? "bg-red-500/20 text-red-700 dark:text-red-200"
                          : "bg-amber-500/20 text-amber-700 dark:text-amber-200"
                      }`}
                    >
                      {level === "high" ? <AlertTriangle className="h-3 w-3" /> : <Heart className="h-3 w-3" />}
                      {isGerman ? "Wellbeing-Hinweis" : "Wellbeing note"}{note ? `: ${note}` : ""}
                    </span>
                  ) : null}
                </div>
                {Array.isArray(candidate.reasons) && candidate.reasons.length > 0 ? (
                  <div className="mt-1 text-[11px] text-muted-foreground">{candidate.reasons.join(" · ")}</div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    );
  };

  const warningsSummary = useMemo(() => {
    const night = warningsComputed.filter((w) => w.kind === "night");
    const late = warningsComputed.filter((w) => w.kind === "late");
    const early = warningsComputed.filter((w) => w.kind === "early");
    return { night, late, early, total: warningsComputed.length };
  }, [warningsComputed]);

  const issueInsights = useMemo(() => {
    const items: ShiftplanIssueInsight[] = [];

    warningsComputed.forEach((warning, index) => {
      const shiftLabel = formatShiftTypeLabel(warning.kind, shiftTypeLabels);
      items.push({
        id: `warning-${index}`,
        source: "understaffing",
        severity: warning.severity === "critical" ? "high" : "medium",
        dateKey: warning.dateKey,
        shiftType: warning.shiftType,
        title: isGerman ? "Unterbesetzung erkannt" : "Understaffing detected",
        detected: isGerman
          ? `${warning.label} am ${warning.dateKey}: ${shiftLabel} ist mit ${warning.actual}/${warning.max} besetzt (${warning.missing} fehlt).`
          : `${warning.label} on ${warning.dateKey}: ${shiftLabel} is staffed with ${warning.actual}/${warning.max} (${warning.missing} missing).`,
        solution: isGerman
          ? `Besetzung in ${shiftLabel} erhöhen, Reserve/DBS prüfen oder einen verfügbaren Mitarbeiter aus einer weniger kritischen Schicht verschieben.`
          : `Increase staffing in ${shiftLabel}, check reserve/DBS capacity, or move an available employee from a less critical shift.`,
        meta: isGerman ? `Max ${warning.max}, Ist ${warning.actual}` : `Max ${warning.max}, actual ${warning.actual}`,
      });
    });

    staffingResults.filter((entry) => entry.status !== "OK").forEach((entry, index) => {
      items.push({
        id: `staffing-${index}`,
        source: "staffing",
        severity: entry.status === "FAIL" ? "high" : "medium",
        title: t("shiftplan.minStaffingViolated"),
        detected: isGerman
          ? `${entry.date}: ${formatShiftTypeLabel(entry.shift_type, shiftTypeLabels)} hat ${entry.actual}/${entry.min} Mitarbeiter.`
          : `${entry.date}: ${formatShiftTypeLabel(entry.shift_type, shiftTypeLabels)} has ${entry.actual}/${entry.min} employees.`,
        solution: t("shiftplan.minStaffingSolution"),
        meta: isGerman ? `Status ${entry.status}` : `Status ${entry.status}`,
      });
    });

    coverageViolations.forEach((entry, index) => {
      const missing = Object.entries(entry.missing || {})
        .filter(([, count]) => Number(count || 0) > 0)
        .map(([skill, count]) => `${skill.toUpperCase()}: ${count}`)
        .join(", ");

      items.push({
        id: `coverage-${index}`,
        source: "coverage",
        severity: "high",
        title: t("shiftplan.skillGapDetected"),
        detected: isGerman
          ? `${entry.date}: ${formatShiftTypeLabel(entry.shift_type, shiftTypeLabels)} fehlt Qualifikation ${missing || "unbekannt"}.`
          : `${entry.date}: ${formatShiftTypeLabel(entry.shift_type, shiftTypeLabels)} is missing skill ${missing || "unknown"}.`,
        solution: t("shiftplan.skillGapSolution"),
        meta: missing || t("shiftplan.skillGapMeta"),
      });
    });

    violations.forEach((entry, index) => {
      items.push({
        id: `validation-${index}`,
        source: "validation",
        severity: "medium",
        title: entry.violation_type === "REST_TIME"
          ? t("shiftplan.restTimeViolated")
          : t("shiftplan.hardTransitionDetected"),
        detected: isGerman
          ? `${entry.employee_name} am ${entry.date}: ${entry.details.msg}`
          : `${entry.employee_name} on ${entry.date}: ${entry.details.msg}`,
        solution: entry.violation_type === "REST_TIME"
          ? t("shiftplan.restTimeSolution")
          : t("shiftplan.hardTransitionSolution"),
        meta: `${entry.details.prev} -> ${entry.details.curr}`,
      });
    });

    absenceConflicts.forEach((entry, index) => {
      items.push({
        id: `absence-${index}`,
        source: "absence",
        severity: "high",
        title: isGerman ? "Abwesenheitskonflikt" : "Absence conflict",
        detected: isGerman
          ? `${entry.employee_name} am ${entry.date}: ${entry.details.msg}`
          : `${entry.employee_name} on ${entry.date}: ${entry.details.msg}`,
        solution: isGerman
          ? "Entweder Abwesenheit oder Schichteintrag anpassen und anschließend Staffing erneut berechnen."
          : "Adjust either the absence entry or the scheduled shift and then recalculate staffing.",
        meta: entry.details.shift_code,
      });
    });

    constraintViolations.forEach((entry, index) => {
      items.push({
        id: `constraint-${index}`,
        source: "constraint",
        severity: "medium",
        title: isGerman ? "Persönliche Restriktion verletzt" : "Personal constraint violated",
        detected: isGerman
          ? `${entry.employee_name}: ${entry.details?.msg || entry.constraint_key}`
          : `${entry.employee_name}: ${entry.details?.msg || entry.constraint_key}`,
        solution: isGerman
          ? "Schicht an die hinterlegte Mitarbeiterrestriktion anpassen oder die Restriktion fachlich aktualisieren."
          : "Adjust the shift to the stored employee constraint or update the constraint definition.",
        meta: entry.constraint_key,
      });
    });

    const sourceWeight: Record<IssuePriorityMode, Record<ShiftplanIssueInsight['source'], number>> = {
      staffing_first: { understaffing: 60, staffing: 55, coverage: 50, absence: 42, validation: 24, constraint: 20 },
      balanced: { understaffing: 50, staffing: 48, coverage: 44, absence: 40, validation: 32, constraint: 30 },
      fairness_first: { understaffing: 40, staffing: 38, coverage: 36, absence: 34, validation: 46, constraint: 44 },
    };

    // Severity (high first) dominates, then source weight, then date for stable order.
    const sorted = items.sort((left, right) => {
      const leftScore = (left.severity === "high" ? 100 : 60) + sourceWeight[issuePriorityMode][left.source];
      const rightScore = (right.severity === "high" ? 100 : 60) + sourceWeight[issuePriorityMode][right.source];
      if (rightScore !== leftScore) return rightScore - leftScore;
      return String(left.dateKey || "").localeCompare(String(right.dateKey || ""));
    });
    // The cap must never hide critical understaffing items.
    const head = sorted.slice(0, 12);
    const hiddenCritical = sorted.slice(12).filter((entry) => entry.source === "understaffing" && entry.severity === "high");
    return [...head, ...hiddenCritical];
  }, [warningsComputed, staffingResults, coverageViolations, violations, absenceConflicts, constraintViolations, issuePriorityMode]);

  const issueCounts = useMemo(() => {
    const high = issueInsights.filter((entry) => entry.severity === "high").length;
    // High issues from other sources; critical understaffing is counted from warningsComputed to avoid double counting.
    const highOther = issueInsights.filter((entry) => entry.severity === "high" && entry.source !== "understaffing").length;
    const understaffWarning = warningsComputed.filter((entry) => entry.severity === "warning").length;
    const understaffCritical = warningsComputed.filter((entry) => entry.severity === "critical").length;
    return { high, highOther, understaffWarning, understaffCritical, total: issueInsights.length };
  }, [issueInsights, warningsComputed]);

  const manualEmployeeNameSet = useMemo(() => {
    return new Set(
      manualEmployees
        .map((entry) => String(entry.employee_name || "").trim())
        .filter(Boolean)
    );
  }, [manualEmployees]);

  const employeeBadges = useMemo(() => {
    const badges: Record<string, Array<{ label: string; tone?: "success" | "warning" | "neutral" }>> = {};
    const signedInKey = String(user.displayName || "")
      .toLocaleLowerCase("de-DE")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .sort()
      .join(" ");

    for (const entry of manualEmployees) {
      const employeeName = String(entry.employee_name || "").trim();
      if (!employeeName) continue;
      badges[employeeName] = [{ label: isGerman ? "MANUELL" : "MANUAL", tone: "warning" }];
    }

    for (const employeeName of Object.keys(schedule || {})) {
      const employeeKey = employeeName
        .toLocaleLowerCase("de-DE")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .sort()
        .join(" ");
      if (signedInKey && employeeKey === signedInKey) {
        badges[employeeName] = [
          ...(badges[employeeName] || []),
          { label: isGerman ? "DEINE SCHICHT" : "YOUR SHIFT", tone: "success" },
        ];
      }
      if (dispatcherConfig.enabled && dispatcherConfig.priorities.length > 0) {
        const priorityIndex = dispatcherConfig.priorities.findIndex((entry) => isColoEmployee(employeeName, [entry]));
        const hasEarlyShift = Object.values(schedule?.[employeeName] || {}).some((code) => String(code || "").toUpperCase().startsWith("E"));
        const hasHigherPriorityEarly = Object.entries(schedule || {}).some(([otherName, plan]) => {
          const otherIndex = dispatcherConfig.priorities.findIndex((entry) => isColoEmployee(otherName, [entry]));
          return otherIndex >= 0 && otherIndex < priorityIndex && Object.values(plan || {}).some((code) => String(code || "").toUpperCase().startsWith("E"));
        });
        if (priorityIndex >= 0 && hasEarlyShift && !hasHigherPriorityEarly) {
          badges[employeeName] = [...(badges[employeeName] || []), { label: "DP", tone: "success" }];
        }
      }
    }

    return badges;
  }, [coloPool, dispatcherConfig, isGerman, manualEmployees, schedule, user.displayName]);

  const visibleSchedule = useMemo(() => {
    const out: Record<string, any> = {};
    const importedEntries: Array<[string, any]> = [];
    const manualEntries: Array<[string, any]> = [];
    const searchLower = searchTerm.toLowerCase();

    const safeSchedule = (schedule && typeof schedule === 'object') ? schedule : {};
    for (const [name, plan] of Object.entries(safeSchedule)) {
      if (!plan || typeof plan !== 'object' || Array.isArray(plan)) continue;
      if (hiddenEmployees.has(name)) continue;

      // [NEW] SEARCH FILTER
      if (searchTerm && !name.toLowerCase().includes(searchLower)) continue;

      // [NEW] WARNINGS FILTER (Only show employees with warnings?)
      if (showWarningsOnly) {
        const hasWarning = Array.isArray(warningsComputed) && warningsComputed.some(w => w.label === name);
        if (!hasWarning) continue;
      }

      if (showManualOnly && !manualEmployeeNameSet.has(name)) continue;

      const planTyped = plan as Record<number, string>;
      const shifts = Object.values(planTyped);

      if (showNightOnly) {
        const hasNight = shifts.some(s => /^N/.test(String(s || '').toUpperCase()));
        if (!hasNight) continue;
      }

      if (showWeekendOnly) {
        let hasWeekendShift = false;
        for (const [dayKey, code] of Object.entries(planTyped)) {
          const d = Number(dayKey);
          const date = new Date(selectedYear, monthIndex1 - 1, d);
          const dow = date.getDay();
          if ((dow === 0 || dow === 6) && code && code !== 'FS' && code !== 'ABW') {
            hasWeekendShift = true;
            break;
          }
        }
        if (!hasWeekendShift) continue;
      }

      if (manualEmployeeNameSet.has(name)) manualEntries.push([name, plan]);
      else importedEntries.push([name, plan]);
    }

    importedEntries.sort((left, right) => left[0].localeCompare(right[0], locale));
    manualEntries.sort((left, right) => left[0].localeCompare(right[0], locale));

    for (const [name, plan] of [...importedEntries, ...manualEntries]) {
      out[name] = plan;
    }

    return out;
  }, [schedule, hiddenEmployees, searchTerm, showWarningsOnly, showNightOnly, showWeekendOnly, showManualOnly, warningsComputed, selectedYear, monthIndex1, manualEmployeeNameSet, locale]);

  // Employee hours calculation (always active)
  const defaultTargetHours = useMemo(
    () => getWorkdayBasedTargetHours(selectedYear, monthIndex1, configuredMonthlyTargetHours, annualTargetHours),
    [selectedYear, monthIndex1, configuredMonthlyTargetHours, annualTargetHours]
  );
  const employeeHours = useMemo(() => {
    const map = new Map<string, EmployeeMonthlyStats>();
    for (const [name, row] of Object.entries(visibleSchedule)) {
      const rowTyped = row as Record<number, string>;
      const stats = calculateEmployeeHours(
        name,
        rowTyped,
        selectedYear,
        monthIndex1,
        daysInMonth,
        holidays,
        hourLimits,
        defaultTargetHours,
        absencesByEmployee.get(name) || [],
        dbsOwnHours[name] || {}
      );
      map.set(name, stats);
    }
    return map;
  }, [visibleSchedule, selectedYear, monthIndex1, daysInMonth, holidays, hourLimits, defaultTargetHours, absencesByEmployee, dbsOwnHours]);

  // Hours effect shown in the shift change confirmation (one entry per affected employee).
  const manualChangeHoursDelta = useMemo(() => {
    if (!manualChangeTarget || !manualChangeValue) return [];
    return computeShiftChangeHoursDelta({
      schedule: schedule as Record<string, Record<number, string>>,
      changes: manualChangeTarget.changes.map((change) => ({
        employeeName: manualChangeTarget.employeeName,
        day: change.day,
        newCode: manualChangeValue,
      })),
      year: selectedYear,
      monthIndex1,
      daysInMonth,
      holidays,
      absencesByEmployee,
      sollHours: defaultTargetHours,
    });
  }, [manualChangeTarget, manualChangeValue, schedule, selectedYear, monthIndex1, daysInMonth, holidays, absencesByEmployee, defaultTargetHours]);

  // Stundenkonto after a change to free time, and the compensation days to propose.
  // Only set when the running account would be below -COMPENSATION_TRIGGER_MINUS_HOURS.
  const hourAccountImpact = useMemo(() => {
    if (!manualChangeTarget || !manualChangeValue) return null;
    return buildHourAccountImpact({
      employeeName: manualChangeTarget.employeeName,
      progress: employeeYearProgress.get(manualChangeTarget.employeeName),
      schedule: schedule as Record<string, Record<number, string>>,
      changedDays: manualChangeTarget.changes.map((change) => change.day),
      newCode: manualChangeValue === EMPTY ? "" : manualChangeValue,
      year: selectedYear,
      monthIndex1,
      daysInMonth,
      holidays,
      absences: absencesByEmployee.get(manualChangeTarget.employeeName) || [],
      sollHours: defaultTargetHours,
    });
  }, [manualChangeTarget, manualChangeValue, schedule, employeeYearProgress, selectedYear, monthIndex1, daysInMonth, holidays, absencesByEmployee, defaultTargetHours]);
  const acceptedCompensationDays = Object.entries(compensationDecisions)
    .filter(([, accepted]) => accepted)
    .map(([day]) => Number(day))
    .sort((a, b) => a - b);
  const formatHours = (value: number) => value.toFixed(1).replace(".", ",");

  // Context menu header info (selected dates and current shift code(s)).
  const contextMenuSelection = contextMenu
    ? Array.from(getSelectedKeys())
        .map((key) => {
          const [employeeName, rawDay] = key.split("|||");
          return { employeeName, day: Number(rawDay) };
        })
        .filter((entry) => entry.employeeName === contextMenu.employeeName && Number.isInteger(entry.day))
        .sort((a, b) => a.day - b.day)
    : [];
  const contextMenuDateLabel = (() => {
    if (!contextMenuSelection.length) return "";
    const mm = String(monthIndex1).padStart(2, "0");
    const days = contextMenuSelection.map((entry) => entry.day);
    const contiguous = days.every((day, index) => index === 0 || day === days[index - 1] + 1);
    const text = days.length > 1 && contiguous
      ? `${days[0]}.–${days[days.length - 1]}.`
      : days.map((day) => `${day}.`).join(", ");
    return `${text}${mm}.${selectedYear}`;
  })();
  const contextMenuCurrentLabel = Array.from(
    new Set(contextMenuSelection.map((entry) => String(schedule?.[entry.employeeName]?.[entry.day] || "—")))
  ).join(", ");
  const contextMenuColoMarked = contextMenuSelection.length > 0
    && contextMenuSelection.every((entry) => isColoMarked(coloMarks, entry.employeeName, toIsoDate(selectedYear, monthIndex1, entry.day)));

  /* ------------------------------------------------ */
  /* WELLBEING LOGIC (NEW)                            */
  /* ------------------------------------------------ */
  useEffect(() => {
    if (viewMode !== "month") return undefined;
    // Secondary data: loaded shortly after the table is shown; quick month switching cancels the pending load.
    const timer = window.setTimeout(() => {
      wellbeingStore.loadConfig();
      wellbeingStore.loadMetrics(selectedYear, monthIndex1);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [selectedYear, monthIndex1, viewMode]);

  const wellbeingMetrics = wellbeingStore.getMetricsForMonth(selectedYear, monthIndex1);
  const topCriticalEmployees = useMemo(() => {
    if (!wellbeingMetrics) return [];
    return [...wellbeingMetrics]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .filter(m => m.score > 0);
  }, [wellbeingMetrics]);

  const handleComputeWellbeing = async () => {
    await wellbeingStore.computeMetrics(selectedYear, monthIndex1);
  };

  /* ------------------------------------------------ */
  /* DATA LOADING                                     */
  /* ------------------------------------------------ */

  // [NEW] Load Staffing Results
  const loadData = async (year: number, month: number) => {
    // Main month data fetch
    try {
      const label = formatMonthLabel(year, month, locale);
      const [
        violationsData,
        coverageViolationsData,
        staffingData,
        absencesData,
        conflictsData,
        constraintsData,
        constraintViolationsData
      ] = await Promise.all([
        fetchViolations(year, month).catch(e => { console.error("Violations failed", e); return []; }),
        fetchCoverageViolations(year, month).catch(e => { console.error("Coverage failed", e); return []; }),
        fetchStaffingResults(year, month).catch(e => { console.error("Staffing failed", e); return []; }),
        fetchAbsences(year, month).catch(e => { console.error("Absences failed", e); return []; }),
        fetchAbsenceConflicts(year, month).catch(e => { console.error("Absence conflicts failed", e); return []; }),
        fetchConstraints().catch(e => { console.error("Constraints failed", e); return {}; }),
        fetchConstraintViolations(label).catch(e => { console.error("Constraint violations failed", e); return []; })
      ]);

      setViolations(Array.isArray(violationsData) ? violationsData : []);
      setCoverageViolations(Array.isArray(coverageViolationsData) ? coverageViolationsData : []);
      setStaffingResults(Array.isArray(staffingData) ? staffingData : []);
      setAbsences(Array.isArray(absencesData) ? absencesData : []);
      setAbsenceConflicts(Array.isArray(conflictsData) ? conflictsData : []);
      setConstraintsMap(constraintsData);
      setConstraintViolations(Array.isArray(constraintViolationsData) ? constraintViolationsData : []);
    } catch (err) {
      console.error("Error loading month data:", err);
    }
  };

  // Load Violations when year/month changes
  useEffect(() => {
    if (viewMode !== "month") return undefined;
    // The plan itself loads first (see loadSchedule); warnings, absences and constraints follow right after,
    // and are skipped when the user already moved on to another month.
    const timer = window.setTimeout(() => { void loadData(selectedYear, selectedMonthIndex + 1); }, 250);
    return () => window.clearTimeout(timer);
  }, [selectedYear, selectedMonthIndex, viewMode]);

  // [NEW] Load Skills if toggle is ON
  useEffect(() => {
    if (showSkills) {
      fetchSkills().then(list => {
        const map = new Map<string, EmployeeSkills>();
        for (const s of list) map.set(s.employee_name, s);
        setEmployeeSkills(map);
      });
    }
  }, [showSkills]);

  // Month list is managed by useShiftplanActions; seed it on mount.
  useEffect(() => { refreshMonths(); }, []);

  useEffect(() => {
    if (viewMode !== "month") return;
    const cached = shiftStore.schedulesByMonth?.[activeMonthLabel];
    if (cached && Object.keys(cached).length > 0) {
      setSchedule(cached);
      const days = new Date(selectedYear, selectedMonthIndex + 1, 0).getDate();
      setDaysInMonth(days);
      shiftStore.setDaysInMonth(days);
    }
    setManualEmployees([]);
    loadSchedule(activeMonthLabel);
  }, [viewMode, selectedYear, selectedMonthIndex]);

  const loadSchedule = async (monthLabel: string) => {
    try {
      setLoading(true);
      setIsEditMode(false);
      setIsDirty(false);
      clearSelection();

      const data = await fetchSchedule(monthLabel);
      let sched = (data && typeof data === 'object' && data.schedule) ? data.schedule : {};
      let placeholder = false;
      if (Object.keys(sched).length === 0) {
        // No plan yet: take the employee names from the nearest planned month and show everybody on E2 (Mon-Fri).
        const names = new Set<string>();
        const candidates = [
          ...Object.entries(shiftStore.schedulesByMonth || {}).filter(([label, value]) => label !== monthLabel && value && Object.keys(value as any).length > 0).map(([, value]) => value as Record<string, any>),
        ];
        for (const candidate of candidates) Object.keys(candidate).forEach((name) => names.add(name));
        if (names.size === 0) {
          for (const other of monthsWithData.filter((label) => label !== monthLabel).slice(0, 3)) {
            try {
              const otherData = await fetchSchedule(other);
              Object.keys(otherData?.schedule || {}).forEach((name) => names.add(name));
              if (names.size > 0) break;
            } catch { /* try the next month */ }
          }
        }
        const meta0 = (data && typeof data === 'object') ? data.meta : null;
        const year0 = meta0?.year || selectedYear;
        const month0 = meta0?.month || (selectedMonthIndex + 1);
        const total0 = new Date(year0, month0, 0).getDate();
        const filled: Record<string, Record<number, string>> = {};
        for (const name of [...names].sort((left, right) => left.localeCompare(right, 'de'))) {
          filled[name] = {};
          for (let day = 1; day <= total0; day++) {
            const weekday = new Date(year0, month0 - 1, day).getDay();
            if (weekday !== 0 && weekday !== 6) filled[name][day] = 'E2';
          }
        }
        sched = filled;
        placeholder = true;
      }
      setIsPlaceholderMonth(placeholder);
      const meta = (data && typeof data === 'object') ? data.meta : null;
      const manual = Array.isArray((data as any)?.manualEmployees)
        ? (data as any).manualEmployees as ManualShiftplanEmployee[]
        : [];

      setSchedule(sched);
      setManualEmployees(manual);
      // The placeholder is never cached or saved.
      shiftStore.setSchedule(monthLabel, placeholder ? {} : sched);
      shiftStore.setSelectedMonth(monthLabel);

      if (meta && typeof meta === 'object' && meta.year && meta.month) {
        const days = new Date(meta.year, meta.month, 0).getDate();
        setDaysInMonth(days);
        shiftStore.setDaysInMonth(days);
      } else {
        setDaysInMonth(31);
        shiftStore.setDaysInMonth(31);
      }
    } catch (err) {
      console.error("LOAD SCHEDULE ERROR:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadYear = async (yearToLoad: number) => {
    try {
      setYearLoading(true);
      const out: Record<string, Record<string, any>> = {};
      const tasks = Array.from({ length: 12 }).map(async (_, idx) => {
        const label = formatMonthLabel(yearToLoad, idx + 1, locale);
        try {
          const data = await fetchSchedule(label);
          out[label] = data?.schedule || {};
        } catch (e) {
          out[label] = {};
        }
      });
      await Promise.all(tasks);
      setYearSchedules(out);
    } finally {
      setYearLoading(false);
    }
  };

  useEffect(() => {
    if (viewMode !== "year") return;
    setIsEditMode(false);
    setIsDirty(false);
    clearSelection();
    setEditOpen(false);
    loadYear(selectedYear);
  }, [viewMode, selectedYear]);

  useEffect(() => {
    if (viewMode !== "month") return;
    const totalDays = new Date(selectedYear, selectedMonthIndex + 1, 0).getDate();
    void loadMonthAttendance(selectedYear, selectedMonthIndex + 1, totalDays);
  }, [loadMonthAttendance, selectedMonthIndex, selectedYear, viewMode]);

  // Colo marks of the displayed month live in the weekplan roles (role "colo").
  useEffect(() => {
    if (viewMode !== "month") return;
    const totalDays = new Date(selectedYear, selectedMonthIndex + 1, 0).getDate();
    void fetchWeekplanRoles(toIsoDate(selectedYear, selectedMonthIndex + 1, 1), toIsoDate(selectedYear, selectedMonthIndex + 1, totalDays));
  }, [fetchWeekplanRoles, selectedMonthIndex, selectedYear, viewMode]);

  /* ------------------------------------------------ */
  /* INTERACTIONS                                     */
  /* ------------------------------------------------ */

  const toggleEditMode = () => {
    if (!canEdit || isPlaceholderMonth) return;
    setIsEditMode((prev) => {
      const next = !prev;
      if (!next) {
        clearSelection();
        setEditOpen(false);
        setContextMenu(null);
      }
      return next;
    });
  };

  const handleCellClick = (employeeName: string, day: number, modifiers: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    if (isPlaceholderMonth) return;
    selectCell(employeeName, day, modifiers);
    setContextMenu(null);
  };

  const handleCellContextMenu = (e: React.MouseEvent, args: { employeeName: string; day: number; current: string }) => {
    e.preventDefault(); // Ensure native menu is prevented
    if (isPlaceholderMonth) return; // the template of an unplanned month is read-only
    if (!isSelected(args.employeeName, args.day)) {
      selectCell(args.employeeName, args.day, { shiftKey: false, ctrlKey: false, metaKey: false });
    }
    // Anchor the menu to the clicked cell element (position is derived from its bounding rect).
    setContextMenu({ anchorEl: e.currentTarget as HTMLElement, employeeName: args.employeeName });
  };

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  /** Marks / unmarks the selected cells of the context-menu employee as Colo (weekplan role "colo"). */
  const handleColoToggle = async () => {
    const employeeName = contextMenu?.employeeName;
    setContextMenu(null);
    if (!canEdit || !employeeName) return;
    const days = Array.from(getSelectedKeys())
      .map((key) => {
        const [name, rawDay] = key.split("|||");
        return { name, day: Number(rawDay) };
      })
      .filter((entry) => entry.name === employeeName && Number.isInteger(entry.day))
      .map((entry) => entry.day)
      .sort((a, b) => a - b);
    const daysWithShift = days.filter((day) => String(schedule?.[employeeName]?.[day] || "").trim() !== "");
    if (!daysWithShift.length) {
      toast.error(isGerman ? "Colo kann nur an Tagen mit einer Schicht markiert werden." : "Colo can only be marked on days with a shift.");
      return;
    }
    const dateOf = (day: number) => toIsoDate(selectedYear, monthIndex1, day);
    const roles = useWeekplanRoleStore.getState().roles;
    const roleOf = (day: number) => roles[coloMarkKey(employeeName, dateOf(day))]?.role_key;
    try {
      if (daysWithShift.every((day) => roleOf(day) === "colo")) {
        await removeWeekplanRoles(employeeName, daysWithShift.map(dateOf));
        toast.success(isGerman ? "Colo-Markierung entfernt." : "Colo mark removed.");
        return;
      }
      const targets = daysWithShift.filter((day) => roleOf(day) !== "colo");
      const foreign = targets.filter((day) => Boolean(roleOf(day)));
      let toSet = targets;
      if (foreign.length > 0) {
        const overwrite = window.confirm(isGerman
          ? `${employeeName} hat an ${foreign.length} Tag(en) bereits eine andere Rolle (pro Tag ist nur eine Rolle möglich). Diese Rolle durch Colo ersetzen?`
          : `${employeeName} already has another role on ${foreign.length} day(s) (only one role per day is possible). Replace it with Colo?`);
        if (!overwrite) toSet = targets.filter((day) => !roleOf(day));
      }
      if (!toSet.length) return;
      await setWeekplanBulkRoles(employeeName, toSet.map(dateOf), "colo");
      toast.success(isGerman ? "Als Colo markiert." : "Marked as Colo.");
    } catch {
      toast.error(isGerman ? "Colo-Markierung konnte nicht gespeichert werden." : "Colo mark could not be saved.");
    }
  };

  const applyShiftChange = async (rawValue: string) => {
    const keys = getSelectedKeys();
    if (!keys.size) return;

    // Menu entries arrive as SET_SHIFT:<code>; they open the confirmation directly with the code preset.
    const presetShiftCode = rawValue.startsWith("SET_SHIFT:") ? rawValue.slice("SET_SHIFT:".length) : "";
    const value = presetShiftCode ? "CHANGE_SHIFT" : rawValue;

    if (value === "CHANGE_SHIFT") {
      const selected = Array.from(keys)
        .map((key) => {
          const [employeeName, rawDay] = key.split("|||");
          const day = Number(rawDay);
          return employeeName && Number.isInteger(day) ? { employeeName, day } : null;
        })
        .filter((entry): entry is { employeeName: string; day: number } => Boolean(entry));
      const employees = Array.from(new Set(selected.map((entry) => entry.employeeName)));
      if (employees.length !== 1) {
        toast.error(isGerman
          ? "Bitte markiere nur Tage eines Mitarbeiters für eine gemeinsame Schichtänderung."
          : "Select days for one employee only to change shifts together.");
        setContextMenu(null);
        return;
      }
      const employeeName = employees[0];
      const changes = selected
        .sort((a, b) => a.day - b.day)
        .map(({ day }) => ({ day, current: String(schedule?.[employeeName]?.[day] || "") || null }));
      setManualChangeTarget({ employeeName, changes });
      setCompensationDecisions({});
      setManualChangeValue(presetShiftCode);
      if (presetShiftCode) {
        setManualChangeOpen(false);
        setManualChangeConfirmOpen(true);
      } else {
        setManualChangeOpen(true);
      }
      setContextMenu(null);
      return;
    }

    // [NEW] ABESENCE HANDLING
    if (value === "HISTORY") {
      // Pick the first employee from selection
      const keysArr = Array.from(keys);
      if (keysArr.length > 0) {
        const [emp] = keysArr[0].split("|||");
        setHistoryTarget(emp);
        setHistoryOpen(true);
      }
      setContextMenu(null);
      return;
    }

    if (value === "CONSTRAINTS") {
      const keysArr = Array.from(keys);
      if (keysArr.length > 0) {
        const [emp] = keysArr[0].split("|||");
        setConstraintsTarget(emp);
        setConstraintsOpen(true);
      }
      setContextMenu(null);
      return;
    }

    if (value === "COMPETENCIES") {
      const keysArr = Array.from(keys);
      const emp = keysArr.length > 0
        ? keysArr[0].split("|||")[0]
        : (contextMenu as any)?.employeeName ?? "";
      if (emp) {
        setCompetencyTarget(emp);
        setCompetencyOpen(true);
      }
      setContextMenu(null);
      return;
    }

    if (value.startsWith("ABSENCE:")) {
      const type = value.split(":")[1] as any; // VACATION, SICK...

      // Group by Employee
      const empMap = new Map<string, number[]>();
      for (const k of keys) {
        const [employeeName, dayRaw] = k.split("|||");
        const day = Number(dayRaw);
        if (!employeeName || !Number.isFinite(day)) continue;
        const list = empMap.get(employeeName) ?? [];
        list.push(day);
        empMap.set(employeeName, list);
      }

      if (!window.confirm(`Abwesenheit (${type}) für ${empMap.size} Mitarbeiter erstellen?`)) {
        setContextMenu(null);
        return;
      }

      setLoading(true);
      try {
        for (const [emp, days] of empMap.entries()) {
          // Find continuous ranges? For simplicity, we take min and max day and claim the whole range.
          // Or strictly creates multiple if gaps? 
          // Implementation Plan Assumption: "Create Absence ... Type and End Date (Start matches clicked cell)".
          // Use selection range.
          if (days.length === 0) continue;
          days.sort((a, b) => a - b);

          // Simple approach: One absence from Min to Max.
          // Ideally we check for gaps, but user typically selects a range.
          // One absence per contiguous run: days 3 and 10 selected must not create a block from 3 to 10.
          const runs: Array<[number, number]> = [];
          for (const day of days) {
            const last = runs[runs.length - 1];
            if (last && day === last[1] + 1) last[1] = day;
            else runs.push([day, day]);
          }
          for (const [runStart, runEnd] of runs) {
            const startDate = new Date(Date.UTC(selectedYear, selectedMonthIndex, runStart)).toISOString().split('T')[0];
            const endDate = new Date(Date.UTC(selectedYear, selectedMonthIndex, runEnd)).toISOString().split('T')[0];

            await createAbsence({
              employee_name: emp,
              start_date: startDate,
              end_date: endDate,
              type,
              note: "Via Context Menu"
            });
          }
        }

        // Reload Absences
        alert("Abwesenheit erstellt!");
        const freshAbsences = await fetchAbsences(selectedYear, selectedMonthIndex + 1);
        setAbsences(freshAbsences);
        // Reload Conflicts
        const freshConflicts = await fetchAbsenceConflicts(selectedYear, selectedMonthIndex + 1);
        setAbsenceConflicts(freshConflicts);

      } catch (err) {
        console.error(err);
        alert("Fehler beim Erstellen der Abwesenheit");
      } finally {
        setLoading(false);
        setContextMenu(null);
        clearSelection();
      }
      return;
    }

    if (value === "ATTENDANCE") {
      const keysArr = Array.from(keys);
      if (keysArr.length > 0) {
        const targets = keysArr
          .map((raw) => {
            const [employeeName, dayRaw] = raw.split("|||");
            const day = Number(dayRaw);
            if (!employeeName || !Number.isFinite(day)) return null;
            return {
              employeeName,
              day,
              date: toIsoDate(selectedYear, selectedMonthIndex + 1, day),
            };
          })
          .filter((entry): entry is { employeeName: string; day: number; date: string } => Boolean(entry));

        if (targets.length > 0) {
          const primary = targets[0];
          const existing = attendanceMap[attendanceKey(primary.employeeName, primary.date)];
          setAttendanceSelectionTargets(targets);
          setAttendanceApplyToSelection(targets.length > 1);
          setAttendanceTarget(primary);
          setAttendanceArrival(existing?.arrival_time?.substring(0, 5) || "");
          setAttendanceDeparture(existing?.departure_time?.substring(0, 5) || "");
          setAttendanceNote(existing?.note || "");
          setAttendanceOpen(true);
        }
      }
      setContextMenu(null);
      return;
    }

    setContextMenu(null);
  };

  const confirmManualShiftChange = () => {
    if (!manualChangeTarget || !manualChangeValue) return;
    setManualChangeConfirmOpen(true);
  };

  const saveManualShiftChange = async () => {
    if (!manualChangeTarget || !manualChangeValue || manualChangeSaving) return;
    setManualChangeSaving(true);
    try {
      const response = await changeScheduleShifts(activeMonthLabel, {
        employeeName: manualChangeTarget.employeeName,
        days: manualChangeTarget.changes.map((change) => change.day),
        shiftCode: manualChangeValue,
      });
      const changedDays = new Set(response.changes.map((change) => change.day));
      setSchedule((previous: any) => {
        const next = { ...(previous || {}) };
        const row = { ...(next[manualChangeTarget.employeeName] || {}) };
        changedDays.forEach((day) => { row[day] = manualChangeValue; });
        next[manualChangeTarget.employeeName] = row;
        shiftStore.setSchedule(activeMonthLabel, next);
        return next;
      });
      // Accepted compensation days: planned with the code that was replaced, in the same save.
      if (hourAccountImpact && acceptedCompensationDays.length > 0) {
        const compensation = await changeScheduleShifts(activeMonthLabel, {
          employeeName: manualChangeTarget.employeeName,
          days: acceptedCompensationDays,
          shiftCode: hourAccountImpact.compensationCode,
        });
        const compensationDaysChanged = new Set(compensation.changes.map((change) => change.day));
        setSchedule((previous: any) => {
          const next = { ...(previous || {}) };
          const row = { ...(next[manualChangeTarget.employeeName] || {}) };
          compensationDaysChanged.forEach((day) => { row[day] = hourAccountImpact.compensationCode; });
          next[manualChangeTarget.employeeName] = row;
          shiftStore.setSchedule(activeMonthLabel, next);
          return next;
        });
      }
      setManualChangeConfirmOpen(false);
      setManualChangeOpen(false);
      clearSelection();
      toast.success(isGerman
        ? `${response.changes.length} Schicht${response.changes.length === 1 ? "" : "en"} geändert und protokolliert.`
        : `${response.changes.length} shift${response.changes.length === 1 ? "" : "s"} changed and logged.`);
    } catch (error) {
      console.error("MANUAL SHIFT CHANGE ERROR:", error);
      toast.error(isGerman ? "Schichtänderung konnte nicht gespeichert werden." : "The shift change could not be saved.");
    } finally {
      setManualChangeSaving(false);
    }
  };

  const applyEdit = () => {
    if (!editTarget) return;
    const { employeeName, day } = editTarget;
    setSchedule((prev: any) => {
      const next = { ...(prev || {}) };
      const row = { ...(next[employeeName] || {}) };
      const value = String(editValue || "").trim().toUpperCase();
      if (!value || value === EMPTY) delete row[day];
      else row[day] = value;
      next[employeeName] = row;
      shiftStore.setSchedule(activeMonthLabel, next);
      return next;
    });
    setIsDirty(true);
    setEditOpen(false);
  };

  const handleCreateManualEmployee = async () => {
    if (!canEdit || manualEmployeesSaving) return;

    const employeeName = manualEmployeeDraft.trim().replace(/\s+/g, " ");
    if (!employeeName) return;

    try {
      setManualEmployeesSaving(true);
      const response = await createManualShiftplanEmployee(activeMonthLabel, employeeName);
      const createdEmployee = (response?.employee as ManualShiftplanEmployee | undefined) ?? { employee_name: employeeName };
      const normalizedName = String(createdEmployee.employee_name || employeeName).trim();

      setManualEmployees((prev) => {
        const next = [...prev.filter((entry) => entry.employee_name !== normalizedName), createdEmployee];
        next.sort((left, right) => String(left.employee_name || "").localeCompare(String(right.employee_name || ""), locale));
        return next;
      });

      setSchedule((prev) => {
        if (prev?.[normalizedName]) return prev;
        const next = { ...(prev || {}), [normalizedName]: {} };
        shiftStore.setSchedule(activeMonthLabel, next);
        return next;
      });

      setManualEmployeeDraft("");
      toast.success(isGerman ? "Manueller Mitarbeiter angelegt" : "Manual employee created");
    } catch (err) {
      console.error("MANUAL EMPLOYEE CREATE ERROR:", err);
      toast.error(isGerman ? "Manueller Mitarbeiter konnte nicht angelegt werden" : "Failed to create manual employee");
    } finally {
      setManualEmployeesSaving(false);
    }
  };

  const handleDeleteManualEmployee = async (employeeName: string) => {
    if (!canEdit || manualEmployeesSaving) return;

    const confirmed = window.confirm(
      isGerman
        ? `Manuellen Mitarbeiter "${employeeName}" wirklich löschen?`
        : `Delete manual employee "${employeeName}"?`
    );
    if (!confirmed) return;

    try {
      setManualEmployeesSaving(true);
      await deleteManualShiftplanEmployee(activeMonthLabel, employeeName);

      setManualEmployees((prev) => prev.filter((entry) => entry.employee_name !== employeeName));
      setSchedule((prev) => {
        const next = { ...(prev || {}) };
        delete next[employeeName];
        shiftStore.setSchedule(activeMonthLabel, next);
        return next;
      });

      if (hiddenEmployees.has(employeeName)) {
        unhideEmployee(employeeName);
      }

      clearSelection();
      setContextMenu(null);
      toast.success(isGerman ? "Manueller Mitarbeiter gelöscht" : "Manual employee deleted");
    } catch (err) {
      console.error("MANUAL EMPLOYEE DELETE ERROR:", err);
      toast.error(isGerman ? "Manueller Mitarbeiter konnte nicht gelöscht werden" : "Failed to delete manual employee");
    } finally {
      setManualEmployeesSaving(false);
    }
  };

  const saveChanges = async () => {
    if (!canEdit) return;
    if (!isDirty) return;
    try {
      setLoading(true);
      await importSchedule(activeMonthLabel, schedule, { preserveManualEmployees: true });

      // [NEW] Trigger Wellbeing Compute
      if (wellbeingVisible) {
        await wellbeingStore.computeMetrics(selectedYear, monthIndex1);
      }

      // [NEW] Trigger Shift Validation
      validateShiftplan(selectedYear, monthIndex1)
        .then(res => {
          if (res.success) setViolations(res.violations);
        })
        .catch(err => console.error("Validation Error:", err));

      // [NEW] Recompute Staffing
      recomputeStaffing(selectedYear, monthIndex1)
        .then(() => fetchStaffingResults(selectedYear, monthIndex1))
        .then(setStaffingResults)
        .catch(err => console.error("Staffing Recompute Error:", err));

      shiftStore.setSchedule(activeMonthLabel, schedule);
      setIsDirty(false);
      toast.success(t("shiftplan.changesSaved"));
    } catch (err) {
      console.error("SAVE ERROR:", err);
      toast.error(t("shiftplan.saveFailed"));
    } finally {
      setLoading(false);
    }
  };

  /* ------------------------------------------------ */
  /* RENDER                                           */
  /* ------------------------------------------------ */

  // REMOVED: h-[calc(100vh-20px)] overflow-hidden => allowed page scroll
  return (
    <EnterprisePageShell className="shiftplan-enterprise pb-20 overflow-visible">
      {/* HEADER */}
      <EnterpriseHeader
        title={t("shiftplan.title")}
        icon={<Calendar className="w-5 h-5 text-indigo-400" />}
        rightContent={
          <div className="flex items-center gap-2 flex-wrap">
            <ShiftplanUploadStatus />
            <div className="flex flex-wrap items-center gap-1.5" aria-label="Farblegende Schichten">
              {SHIFT_COLOR_LEGEND.map((item) => <span key={item.kind} style={getShiftKindStyle(item.kind)} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-bold"><strong>{item.code}</strong><span className="hidden 2xl:inline">{item.label}</span></span>)}
              <ColoLegend isGerman={isGerman} />
            </div>
            <div className="theme-divider mx-1 h-5 w-px" />
            {/* FEIERTAGE BUTTON: left-click toggles overlay, right-click shows list */}
            <div className="relative">
              <Button
                variant={showHolidayOverlay ? "default" : "secondary"}
                size="sm"
                className={`h-7 px-3 text-[11px] font-bold tracking-wider uppercase ${showHolidayOverlay ? 'bg-indigo-600/80 hover:bg-indigo-600 text-white border-transparent' : 'theme-toolbar-button border border-border bg-background/85 text-foreground shadow-sm hover:bg-accent'}`}
                onClick={handleToggleHolidayOverlay}
                onContextMenu={(e) => { e.preventDefault(); setHolidayListOpen(true); }}
                title={t("shiftplan.holidayTooltip")}
              >
                {showHolidayOverlay ? t("shiftplan.holidaysOn") : t("shiftplan.holidays")}
              </Button>
              <FieldHelp text={isGerman ? "Blendet die Feiertage im Plan ein oder aus. Ein Rechtsklick zeigt die Liste aller Feiertage des Monats." : "Shows or hides public holidays in the plan. A right-click shows the list of all holidays of the month."} />
            </div>

            <div className="theme-divider mx-1 h-5 w-px" />

            <Button
              variant={warningsVisible ? "default" : "secondary"}
              size="sm"
              className={`h-7 px-3 text-[11px] font-bold tracking-wider uppercase ${warningsVisible ? 'bg-red-500/80 hover:bg-red-500 text-white border-transparent' : 'theme-toolbar-button border border-border bg-background/85 text-foreground shadow-sm hover:bg-accent'}`}
              onClick={handleToggleWarnings}
              onContextMenu={(event) => {
                event.preventDefault();
                handleOpenWarningsDialog();
              }}
              title={t("shiftplan.warningsTooltip")}
            >
              {warningsVisible ? t("shiftplan.warningsOn") : t("shiftplan.warnings")}
            </Button>
            <FieldHelp text={isGerman ? "Zeigt oder versteckt die Warnungen im Plan, zum Beispiel bei Unterbesetzung. Ein Rechtsklick öffnet die Übersicht aller Warnungen." : "Shows or hides warnings in the plan, for example for understaffing. A right-click opens the overview of all warnings."} />

            <Button
              variant={hiddenPanelVisible ? "default" : "secondary"}
              size="sm"
              className={`h-7 px-3 text-[11px] font-bold tracking-wider uppercase ${hiddenPanelVisible ? 'bg-sky-600/80 hover:bg-sky-600 text-white border-transparent' : 'theme-toolbar-button border border-border bg-background/85 text-foreground shadow-sm hover:bg-accent'}`}
              onClick={handleToggleHiddenPanel}
            >
              {hiddenPanelVisible ? `${t("shiftplan.hiddenOn")}: ${hiddenEmployees.size}` : `${t("shiftplan.hidden")} (${hiddenEmployees.size})`}
            </Button>
            <FieldHelp text={isGerman ? "Zeigt alle ausgeblendeten Mitarbeiter an, damit du sie wieder einblenden kannst." : "Shows all hidden employees so you can show them again."} />

            {user.isAdmin && (<>
              <Button
                variant="secondary"
                size="sm"
                className="h-7 px-3 text-[11px] font-bold tracking-wider uppercase"
                onClick={() => setSickVisibilityOpen(true)}
                title={isGerman ? "Wer Krankmeldungen sehen darf und Mitteilungen erhält" : "Who can see sick leave and receives notifications"}
              >
                {isGerman ? "Krank-Sicht" : "Sick access"}
              </Button>
              <FieldHelp text={isGerman ? "Legt fest, wer Krankmeldungen sehen darf und wer dazu Mitteilungen erhält." : "Sets who can see sick leave and who receives notifications about it."} />
            </>)}

            {canEdit && (
              <>
                <div className="theme-divider mx-1 h-5 w-px" />
                <Button
                  size="sm"
                  className="h-7 px-3 text-[11px] font-bold tracking-wider uppercase bg-green-600/80 hover:bg-green-600 text-white disabled:opacity-50"
                  onClick={saveChanges}
                  disabled={!isDirty || loading}
                >
                  {t("common.save")}
                </Button>
                <FieldHelp text={isGerman ? "Speichert alle Änderungen am Dienstplan dieses Monats. Der Button ist nur aktiv, wenn es ungespeicherte Änderungen gibt." : "Saves all changes to this month's shift plan. The button is only active when there are unsaved changes."} />
              </>
            )}

            <div className="theme-divider mx-1 h-5 w-px" />

            {user.isAdmin && (
              <ShiftImportDialog
                onImportSuccess={() => {
                  if (viewMode === "year") loadYear(selectedYear);
                  else loadSchedule(activeMonthLabel);
                  refreshMonths();
                }}
              />
            )}
          </div>
        }
      />

      <div className="shiftplan-command-center overflow-hidden rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="relative overflow-hidden rounded-lg border border-border bg-card px-5 py-5">
          <div className="relative grid gap-5 lg:grid-cols-[1.35fr_0.95fr] lg:items-end">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.24em] theme-text-soft">
                {isGerman ? "Planungszentrale" : "Planning Deck"}
              </div>
              <h2 className="mt-3 text-[32px] font-bold tracking-tight theme-text-strong">
                {activeMonthLabel}
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-7 theme-text-muted">
                {isGerman
                  ? "Monatsplanung, Warnlagen und operative Eingriffe liegen in einer kompakten Steuerbuehne vor dir."
                  : "Monthly planning, warning pressure and operational interventions are unified in one control stage."}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-muted/45 px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.24em] theme-text-soft">{isGerman ? "Mitarbeiter" : "Crew"}</div>
                <div className="mt-2 text-sm font-black theme-text-strong">{Object.keys(visibleSchedule).length}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/45 px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.24em] theme-text-soft">{isGerman ? "Risiken" : "Risks"}</div>
                <div className="mt-2 text-sm font-black theme-text-strong">{issueCounts.total}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/45 px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.24em] theme-text-soft">{isGerman ? "Manuell" : "Manual"}</div>
                <div className="mt-2 text-sm font-black theme-text-strong">{manualEmployees.length}</div>
              </div>
            </div>
          </div>
          <div className="mt-5 grid gap-3">
            <div className="rounded-lg border border-border bg-background/75 px-4 py-4">
              <div className="text-[10px] font-bold uppercase tracking-[0.24em] theme-text-soft">{isGerman ? "Signalstatus" : "Signal state"}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="inline-flex items-center rounded-full border border-amber-400/22 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-100">{issueCounts.understaffWarning} {isGerman ? "Warnungen" : "warnings"}</span>
                <span className="inline-flex items-center rounded-full border border-rose-400/22 bg-rose-500/10 px-3 py-1 text-[11px] font-semibold text-rose-100">{issueCounts.understaffCritical + issueCounts.highOther} {isGerman ? "kritisch" : "critical"}</span>
                <span className="inline-flex items-center rounded-full border border-cyan-400/22 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold text-cyan-100">{hiddenEmployees.size} {isGerman ? "ausgeblendet" : "hidden"}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── PLAN VIEW ── */}
      {(<>

      {/* MONTH NAVIGATION: sticks to the top while scrolling (the date header sticks right below it) */}
      <div ref={monthBarRef} className="sticky top-0 z-[60] rounded-2xl bg-background/90 backdrop-blur-md">
      <EnterpriseCard className="theme-glass-panel relative flex items-center justify-center px-4! py-2!" noPadding={false}>
        <div className="theme-glass-inset absolute left-4 flex items-center gap-2 rounded-md border p-1">
          <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => handleShiftplanYearChange(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-12 text-center text-sm font-bold text-foreground">{selectedYear}</span>
          <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => handleShiftplanYearChange(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar mask-gradient-x">
          {Array.from({ length: 12 }).map((_, idx) => {
            const label = formatMonthLabel(selectedYear, idx + 1, locale);
            const active = idx === selectedMonthIndex;
            const labelVariants = new Set([
              label,
              formatMonthLabel(selectedYear, idx + 1, "de-DE"),
              formatMonthLabel(selectedYear, idx + 1, "en-US"),
            ].map((value) => value.replace(/\u00a0/g, " ").trim().toLocaleLowerCase()));
            const hasData = monthsWithData.some((month) => labelVariants.has(String(month || "").replace(/\u00a0/g, " ").trim().toLocaleLowerCase()));

            return (
              <button
                key={idx}
                data-plan={hasData ? "yes" : "no"}
                onClick={() => handleShiftplanMonthSelect(idx)}
                className={`
                            liquid-tab inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap rounded-md border
                            ${hasData
                              ? `border-emerald-500/50 bg-emerald-500/10 text-emerald-300 ${active ? "bg-emerald-500/25 ring-1 ring-emerald-400/60" : ""}`
                              : `border-red-500/50 bg-red-500/10 text-red-300 ${active ? "bg-red-500/25 ring-1 ring-red-400/60" : ""}`}
                            ${active ? "is-active" : ""}
                          `}
                title={hasData ? undefined : (isGerman ? "Noch kein Plan für diesen Monat" : "No plan for this month yet")}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${hasData ? "bg-emerald-500" : "bg-red-500"}`} />
                {label.split(" ")[0]}
              </button>
            );
          })}
        </div>
      </EnterpriseCard>
      <ShiftTimeLegend shiftTimes={shiftTimes} showTitle className="px-4 pb-2 pt-1.5" />
      </div>

      {false && viewMode === "month" && (
        <EnterpriseCard className="theme-glass-panel relative overflow-hidden">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.24em] text-amber-300/80">
                <Users className="h-4 w-4" />
                {isGerman ? "Manuelle Mitarbeiter" : "Manual employees"}
              </div>
              <h3 className="text-base font-semibold text-foreground">
                {isGerman ? "Azubis, Praktikanten und Zusatzkräfte separat vom Excel pflegen" : "Manage trainees, interns, and extra staff separately from Excel"}
              </h3>
              <p className="max-w-3xl text-sm text-muted-foreground">
                {isGerman
                  ? "Diese Mitarbeiter bleiben als eigene Quelle im Dienstplan bestehen und werden beim Excel-Import nicht überschrieben."
                  : "These employees stay as a separate source inside the shiftplan and are not overwritten by Excel imports."}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  variant={showManualOnly ? "default" : "secondary"}
                  className={`h-8 px-3 text-[11px] font-bold uppercase tracking-[0.22em] ${showManualOnly ? "bg-amber-500/85 text-slate-950 hover:bg-amber-400" : "border border-amber-400/20 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20"}`}
                  onClick={() => setShowManualOnly((current) => !current)}
                >
                  {showManualOnly
                    ? (isGerman ? "Nur manuelle Mitarbeiter aktiv" : "Manual-only filter active")
                    : (isGerman ? "Nur manuelle Mitarbeiter" : "Manual employees only")}
                </Button>
                <FieldHelp text={isGerman ? "Blendet alle anderen Mitarbeiter aus und zeigt nur die manuell angelegten. Ein erneuter Klick zeigt wieder alle." : "Hides all other employees and shows only the manually added ones. Click again to show everyone."} />
              </div>
            </div>

            {canEdit && (
              <div className="flex w-full max-w-xl flex-col gap-2 sm:flex-row">
                <Input
                  value={manualEmployeeDraft}
                  onChange={(event) => setManualEmployeeDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handleCreateManualEmployee();
                    }
                  }}
                  placeholder={isGerman ? "Name für manuellen Mitarbeiter eingeben" : "Enter a manual employee name"}
                  className="h-9 bg-background/75 text-sm"
                  disabled={manualEmployeesSaving}
                />
                <FieldHelp text={isGerman ? "Name eines Mitarbeiters, der nicht aus dem Excel-Import stammt. Mit Enter oder „Manuell anlegen“ wird er übernommen." : "Name of an employee who does not come from the Excel import. Press Enter or 'Add manual employee' to save them."} />
                <Button
                  type="button"
                  className="h-9 shrink-0 bg-amber-500/85 font-bold text-slate-950 hover:bg-amber-400"
                  onClick={() => void handleCreateManualEmployee()}
                  disabled={manualEmployeesSaving || !manualEmployeeDraft.trim()}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  {isGerman ? "Manuell anlegen" : "Add manual employee"}
                </Button>
                <FieldHelp text={isGerman ? "Legt den eingegebenen Namen als manuellen Mitarbeiter an. Der Button ist erst aktiv, wenn ein Name eingegeben wurde." : "Adds the entered name as a manual employee. The button is active once a name has been entered."} />
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2.5">
            {manualEmployees.length > 0 ? (
              manualEmployees.map((entry) => {
                const employeeName = String(entry.employee_name || "").trim();
                return (
                  <div
                    key={employeeName}
                    className="flex items-center gap-2 rounded-2xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-sm shadow-[0_18px_38px_rgba(245,158,11,0.08)]"
                  >
                    <span className="font-semibold text-foreground">{employeeName}</span>
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-amber-200">
                      {isGerman ? "MANUELL" : "MANUAL"}
                    </span>
                    {canEdit && (<>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 rounded-full text-muted-foreground hover:bg-red-500/10 hover:text-red-300"
                        onClick={() => void handleDeleteManualEmployee(employeeName)}
                        disabled={manualEmployeesSaving}
                        title={isGerman ? "Manuellen Mitarbeiter löschen" : "Delete manual employee"}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                      <FieldHelp text={isGerman ? "Entfernt diesen manuellen Mitarbeiter aus dem Dienstplan." : "Removes this manual employee from the shift plan."} />
                    </>)}
                  </div>
                );
              })
            ) : (
              <div className="rounded-2xl border border-dashed border-white/12 bg-white/3 px-4 py-3 text-sm text-muted-foreground">
                {isGerman
                  ? "Noch keine manuellen Mitarbeiter für diesen Monat angelegt."
                  : "No manual employees have been created for this month yet."}
              </div>
            )}
          </div>
        </EnterpriseCard>
      )}

      {/* PANELS */}
      {
        hiddenPanelVisible && (
          <div className="flex flex-col gap-4">
            {/* WELLBEING / FAIRNESS PANEL */}
            {false && wellbeingVisible && (
              <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-blue-400">Wellbeing</h3>
                    <Button size="sm" variant="outline" className="h-6 text-xs" onClick={handleComputeWellbeing} disabled={wellbeingStore.loading}>
                      {wellbeingStore.loading ? <RefreshCw className="animate-spin w-3 h-3" /> : <RefreshCw className="w-3 h-3" />}
                      <span className="ml-1">Aktualisieren</span>
                    </Button>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Grenzwerte: Nacht {wellbeingStore.config?.night_threshold || 4},
                    WE {wellbeingStore.config?.weekend_threshold || 2},
                    Streak {wellbeingStore.config?.streak_threshold || 7}
                  </div>
                </div>

                {/* TOP CRITICAL EMPLOYEES */}
                {topCriticalEmployees.length > 0 ? (
                  <div className="space-y-1">
                    {topCriticalEmployees.map((emp) => (
                      <div key={emp.employee_name} className="flex items-center justify-between bg-background/50 p-2 rounded text-sm">
                        <span className="font-medium">{emp.employee_name}</span>
                        <div className="flex items-center gap-2 text-xs">
                          {emp.night_count > (wellbeingStore.config?.night_threshold || 4) && (
                            <span className="bg-red-500/20 text-red-500 px-1 rounded">{emp.night_count} Nacht</span>
                          )}
                          {emp.weekend_count > (wellbeingStore.config?.weekend_threshold || 2) && (
                            <span className="bg-orange-500/20 text-orange-500 px-1 rounded">{emp.weekend_count} WE</span>
                          )}
                          {emp.max_streak > (wellbeingStore.config?.streak_threshold || 7) && (
                            <span className="bg-yellow-500/20 text-yellow-500 px-1 rounded">{emp.max_streak} Streak</span>
                          )}
                          <span className="font-bold text-blue-300">Score: {emp.score}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-green-400">Alles im grünen Bereich!</div>
                )}
              </div>
            )}

            {hiddenPanelVisible && (
              <div className="bg-secondary/20 border rounded-xl p-3 flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm">Ausgeblendet:</span>
                {Array.from(hiddenEmployees).map(name => (
                  <span key={name} className="px-2 py-0.5 bg-background rounded border text-xs flex items-center gap-1">
                    {name}
                    <button className="hover:text-red-400" onClick={() => unhideEmployee(name)}>×</button>
                    <FieldHelp text={isGerman ? "Blendet diesen Mitarbeiter wieder im Plan ein." : "Shows this employee in the plan again."} />
                  </span>
                ))}
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={unhideAll}>Alle zeigen</Button>
                <FieldHelp text={isGerman ? "Blendet alle ausgeblendeten Mitarbeiter wieder ein." : "Shows all hidden employees again."} />
              </div>
            )}
          </div>
        )
      }

      <SickVisibilityDialog open={sickVisibilityOpen} onClose={() => setSickVisibilityOpen(false)} isGerman={isGerman} />

      {/* MAIN CONTENT */}
      <EnterpriseCard noPadding className="flex-1 min-h-0 relative flex flex-col overflow-visible">
        {viewMode === "month" && (
          <>
            {isPlaceholderMonth ? (
              <div role="status" className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-200">
                {isGerman ? "Noch keine Planung vorhanden. Die Ansicht zeigt nur eine Vorlage (alle Mitarbeiter auf E2, Montag bis Freitag) und wird nicht gespeichert." : "No plan yet. The view only shows a template (everybody on E2, Monday to Friday) and is not saved."}
              </div>
            ) : null}
            <div className="flex-1 min-h-0 relative">
              <ShiftplanTable
                schedule={visibleSchedule}
                daysInMonth={daysInMonth}
                loading={loading}
                year={selectedYear}
                monthIndex1={selectedMonthIndex + 1}
                holidays={showHolidayOverlay ? holidays as any : {}}
                warnings={warningsForMonthTable}
                isEditMode={isEditMode}
                onCellClick={handleCellClick}
                selectedCells={getSelectedKeys()}
                onCellContextMenu={handleCellContextMenu}
                onEmployeeAbsenceRequest={(employeeName) => setAbsenceDialogEmployee(employeeName)}
                onHideEmployee={hideEmployee}
                employeeBadges={employeeBadges}
                employeeHours={employeeHours}
                employeeYearProgress={employeeYearProgress}
                employeeYearProgressLoading={employeeYearProgressLoading}
                highlightRequest={highlightRequest}
                // [NEW] Pass metrics
                // [NEW] Coverage Props
                showSkillsOverlay={showSkills && skillsEnabled}
                employeeSkills={employeeSkills}
                coverageViolations={coverageViolations}
                // [NEW] Staffing
                staffingResults={staffingResults}
                // [NEW] Absences
                absences={absences}
                absenceConflicts={absenceConflicts}
                constraintsMap={constraintsMap}
                constraintViolations={constraintViolations}
                attendanceMap={attendanceMap}
                coloMarks={coloMarks}
              />
              {contextMenu && (
                <ShiftContextMenu
                  anchorEl={contextMenu.anchorEl}
                  employeeName={contextMenu.employeeName || ""}
                  selectedCount={getSelectedKeys().size}
                  dateLabel={contextMenuDateLabel}
                  currentLabel={contextMenuCurrentLabel}
                  onClose={closeContextMenu}
                  onSelect={(code) => void applyShiftChange(`SET_SHIFT:${code}`)}
                  onColoToggle={canEdit ? () => void handleColoToggle() : undefined}
                  coloMarked={contextMenuColoMarked}
                />
              )}
            </div>
          </>
        )}
        {viewMode === "year" && (
          <div className="flex-1 overflow-auto p-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {/* Placeholder for Year View */}
              <div className="col-span-full text-center text-muted-foreground py-20">
                Jahresübersicht Implementierung folgt...
              </div>
            </div>
          </div>
        )}
      </EnterpriseCard>

      </>)}

      <Dialog open={holidayListOpen} onOpenChange={setHolidayListOpen}>
        <DialogContent className="theme-modal-surface max-w-2xl border border-indigo-500/30 text-foreground shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
          <DialogHeader>
            <DialogTitle>{isGerman ? `Feiertage Hessen und islamische Feiertage ${selectedYear}` : `Public and Islamic holidays Hesse ${selectedYear}`}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[70vh] space-y-2 overflow-auto pr-1">
            {Object.entries(holidayMap).length > 0 ? (
              Object.entries(holidayMap)
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([date, name]) => (
                  <div key={date} className="theme-glass-inset flex items-center justify-between gap-3 rounded-xl border border-indigo-500/20 px-3 py-2 text-sm">
                    <span className="font-mono text-indigo-700 dark:text-indigo-300">{date.slice(5).split('-').reverse().join('.')}</span>
                    <span className="font-medium text-foreground">{name}</span>
                  </div>
                ))
            ) : (
              <div className="theme-glass-inset rounded-xl border px-4 py-6 text-sm text-muted-foreground">
                {t("shiftplan.noHolidays")}
              </div>
            )}
            <div className="mt-5 border-t border-border pt-4">
              <div className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">
                {isGerman ? "Islamische Feiertage und Ramadan (ungefähre Termine)" : "Islamic holidays and Ramadan (approximate dates)"}
              </div>
              {Object.entries(islamicHolidays).length > 0 ? Object.entries(islamicHolidays)
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([date, name]) => (
                  <div key={`islamic-${date}`} className="theme-glass-inset flex items-center justify-between gap-3 rounded-xl border border-emerald-500/20 px-3 py-2 text-sm">
                    <span className="font-mono text-emerald-700 dark:text-emerald-300">{date.slice(5).split('-').reverse().join('.')}</span>
                    <span className="font-medium text-foreground">{name}</span>
                  </div>
                )) : <div className="theme-glass-inset rounded-xl border px-4 py-3 text-sm text-muted-foreground">{isGerman ? "Für dieses Jahr sind keine Termine hinterlegt." : "No dates are available for this year."}</div>}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={warningDialogOpen} onOpenChange={setWarningDialogOpen}>
        <DialogContent className="theme-modal-surface max-w-4xl border border-red-500/30 text-foreground shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
          <DialogHeader>
            <DialogTitle>{isGerman ? "Warnungsdetails für " : "Warning details for "}{formatMonthLabel(selectedYear, selectedMonthIndex + 1, locale)}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 md:grid-cols-4">
            <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-red-700/80 dark:text-red-200/70">{t("common.total")}</div>
              <div className="mt-2 text-2xl font-semibold text-red-700 dark:text-red-100">{warningsSummary.total}</div>
            </div>
            <div className="rounded-2xl border border-blue-500/20 bg-blue-500/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-blue-700/80 dark:text-blue-200/70">{shiftTypeLabels.early}</div>
              <div className="mt-2 text-2xl font-semibold text-blue-700 dark:text-blue-100">{warningsSummary.early.length}</div>
            </div>
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-amber-700/80 dark:text-amber-200/70">{shiftTypeLabels.late}</div>
              <div className="mt-2 text-2xl font-semibold text-amber-700 dark:text-amber-100">{warningsSummary.late.length}</div>
            </div>
            <div className="rounded-2xl border border-violet-500/20 bg-violet-500/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-violet-700/80 dark:text-violet-200/70">{shiftTypeLabels.night}</div>
              <div className="mt-2 text-2xl font-semibold text-violet-700 dark:text-violet-100">{warningsSummary.night.length}</div>
            </div>
          </div>
          <div className="max-h-[60vh] space-y-2 overflow-auto pr-1">
            {warningsComputed.length > 0 ? (
              warningsComputed.map((warning, index) => (
                <div key={`${warning.dateKey}-${warning.kind}-${index}`} className={`rounded-2xl border px-4 py-3 ${warning.severity === "critical" ? "border-red-500/30 bg-red-500/10" : "border-amber-500/30 bg-amber-500/10"}`}>
                  <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${warning.severity === "critical" ? "bg-red-500/20 text-red-700 dark:text-red-200" : "bg-amber-500/20 text-amber-700 dark:text-amber-200"}`}>
                        {warning.severity === "critical" ? (isGerman ? "Kritisch" : "Critical") : (isGerman ? "Unterbesetzung" : "Understaffing")}
                      </span>
                      <span className="text-sm font-semibold text-foreground">{warning.label}</span>
                    </div>
                    <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{formatShiftTypeLabel(warning.kind, shiftTypeLabels)}</div>
                  </div>
                  <div className="mt-2 text-sm text-foreground">{warning.dateKey}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {isGerman ? "Ist" : "Actual"} {warning.actual} / Max {warning.max} ({isGerman ? "fehlt" : "missing"} {warning.missing})
                  </div>
                  {renderSuggestions(warning.dateKey, warning.shiftType)}
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-6 text-sm text-emerald-700 dark:text-emerald-200">
                {isGerman
                  ? "Für den aktuellen Monat wurden keine Unterbesetzungen erkannt."
                  : "No understaffing gaps were detected for the current month."}
              </div>
            )}
          </div>
          {issuePanelEnabled ? (
            <div className="space-y-3">
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="text-sm font-semibold text-foreground">{isGerman ? "Problem- und Lösungsansicht" : "Issue and resolution view"}</div>
                  <div className="text-xs text-muted-foreground">
                    {issueInsights.length > 0
                      ? isGerman
                        ? `${issueCounts.total} Hinweise erkannt, davon ${issueCounts.high} kritisch priorisiert.`
                        : `${issueCounts.total} insights detected, ${issueCounts.high} prioritised as critical.`
                      : isGerman
                        ? "Keine weiteren Probleme in den geladenen Prüfdaten erkannt."
                        : "No further issues were detected in the loaded validation data."}
                  </div>
                </div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{isGerman ? "Priorisierung" : "Priority"}: {formatIssuePriorityMode(issuePriorityMode, isGerman)}</div>
              </div>

              <div className="max-h-[34vh] space-y-2 overflow-auto pr-1">
                {issueInsights.length > 0 ? (
                  issueInsights.map((issue) => (
                    <div key={issue.id} className={`rounded-2xl border px-4 py-3 ${issue.severity === 'high' ? 'border-red-400/20 bg-red-500/10' : 'border-amber-400/20 bg-amber-500/10'}`}>
                      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                        <div className="text-sm font-semibold text-foreground">{issue.title}</div>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${issue.severity === 'high' ? 'bg-red-500/20 text-red-700 dark:text-red-200' : 'bg-amber-500/20 text-amber-700 dark:text-amber-200'}`}>
                          {issue.severity === 'high' ? (isGerman ? 'Kritisch' : 'Critical') : issue.source === 'understaffing' ? (isGerman ? 'Unterbesetzung' : 'Understaffing') : (isGerman ? 'Hinweis' : 'Notice')}
                        </span>
                      </div>
                      <div className="mt-2 text-sm text-muted-foreground">{issue.detected}</div>
                      {issueShowSolutions ? <div className="mt-2 text-sm text-muted-foreground"><span className="font-semibold text-sky-700 dark:text-sky-200">{isGerman ? 'Lösung' : 'Solution'}:</span> {issue.solution}</div> : null}
                      {issue.source === 'understaffing' && issue.dateKey && issue.shiftType ? renderSuggestions(issue.dateKey, issue.shiftType) : null}
                      <div className="mt-2 text-xs text-muted-foreground">{isGerman ? 'Quelle' : 'Source'}: {formatIssueSource(issue.source, isGerman)} | {issue.meta}</div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-4 text-sm text-emerald-700 dark:text-emerald-200">
                    {isGerman
                      ? "Die kombinierte Warnungsanalyse meldet für diesen Monat aktuell keine akuten Probleme."
                      : "The combined warning analysis currently reports no acute issues for this month."}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={manualChangeOpen} onOpenChange={(open) => {
        setManualChangeOpen(open);
        if (!open) setManualChangeConfirmOpen(false);
      }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{isGerman ? "Schichten ändern" : "Change shifts"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 text-sm">
            <div className="rounded-lg border border-border bg-muted/25 p-3">
              <div className="text-xs text-muted-foreground">{isGerman ? "Mitarbeiter" : "Employee"}</div>
              <div className="mt-1 font-semibold">{manualChangeTarget?.employeeName}</div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">{isGerman ? "Ausgewählte Tage" : "Selected days"}</label>
              <div className="mt-1 max-h-28 space-y-1 overflow-y-auto rounded-lg border border-border bg-muted/20 p-2">
                {manualChangeTarget?.changes.map((change) => (
                  <div key={change.day} className="flex items-center justify-between gap-3 text-xs">
                    <span>{change.day}. {activeMonthLabel}</span>
                    <span className="font-semibold">{change.current || "—"} <span className="text-muted-foreground">→</span> {manualChangeValue || "?"}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">{isGerman ? "Neue Schicht" : "New shift"}</label>
              <FieldHelp text={isGerman ? "Die Schicht, die an den markierten Tagen eingetragen werden soll." : "The shift to be entered on the selected days."} />
              <Select value={manualChangeValue} onValueChange={setManualChangeValue}>
                <SelectTrigger className="mt-1"><SelectValue placeholder={isGerman ? "Schicht auswählen" : "Select a shift"} /></SelectTrigger>
                <SelectContent>
                  {Object.entries(shiftTimes).length > 0
                    ? Object.entries(shiftTimes).map(([code, time]) => <SelectItem key={code} value={code}>{code} ({time})</SelectItem>)
                    : ["E1", "E2", "L1", "L2", "N"].map((code) => <SelectItem key={code} value={code}>{code}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">
              {isGerman
                ? "Die Änderung wird sofort gespeichert und im Änderungsprotokoll dokumentiert."
                : "The change is saved immediately and recorded in the change log."}
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setManualChangeOpen(false)}>{t("common.cancel")}</Button>
            <FieldHelp text={isGerman ? "Schließt das Fenster, ohne die Änderung zu übernehmen." : "Closes the window without applying the change."} />
            <Button onClick={confirmManualShiftChange} disabled={!manualChangeValue}>{isGerman ? "Änderung prüfen" : "Review change"}</Button>
            <FieldHelp text={isGerman ? "Öffnet eine letzte Prüfung der Änderung, bevor sie gespeichert wird." : "Opens a final check of the change before it is saved."} />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={manualChangeConfirmOpen} onOpenChange={setManualChangeConfirmOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{isGerman ? "Schichtänderung bestätigen" : "Confirm shift change"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <p>
              {isGerman ? "Bitte prüfe die Änderung sorgfältig. Sie wird sofort im Dienstplan gespeichert." : "Please review this change carefully. It will be saved to the live schedule immediately."}
            </p>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
              <div><span className="text-muted-foreground">{isGerman ? "Mitarbeiter:" : "Employee:"}</span> <strong>{manualChangeTarget?.employeeName}</strong></div>
              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
                {manualChangeTarget?.changes.map((change) => (
                  <div key={change.day}>{change.day}. {activeMonthLabel}: <strong>{change.current || "—"}</strong> → <strong>{manualChangeValue}</strong></div>
                ))}
              </div>
            </div>
            {manualChangeHoursDelta.length > 0 && (
              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="text-xs font-medium text-muted-foreground">
                  {isGerman ? "Auswirkung auf die Monatsstunden" : "Effect on monthly hours"}
                </div>
                <div className="mt-2 space-y-1">
                  {manualChangeHoursDelta.map((entry) => {
                    const fmt = (value: number) => value.toFixed(1).replace(".", ",");
                    const rounded = Math.round(entry.delta * 10) / 10;
                    const tone = rounded > 0 ? "text-emerald-500" : rounded < 0 ? "text-red-500" : "text-muted-foreground";
                    return (
                      <div key={entry.employeeName} className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
                        <span className="font-medium">{entry.employeeName}</span>
                        <span>
                          <span className={`font-bold ${tone}`}>{formatHoursDelta(entry.delta)}</span>
                          <span className="ml-2 text-muted-foreground">
                            {fmt(entry.oldHours)} → {fmt(entry.newHours)} h ({isGerman ? "Soll" : "target"} {fmt(entry.soll)} h)
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {hourAccountImpact && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
                <div className="text-xs font-semibold text-rose-300">
                  {isGerman ? "Stundenkonto unter Schwelle – Ausgleich möglich" : "Hour account below threshold – compensation possible"}
                </div>
                <div className="text-xs">
                  {isGerman ? "Stundenkonto bisher" : "Account so far"}: <strong>{formatHours(hourAccountImpact.balanceBefore)} h</strong>
                  {" → "}
                  {isGerman ? "nach der Änderung" : "after the change"}: <strong className="text-red-400">{formatHours(hourAccountImpact.balanceAfter)} h</strong>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {isGerman
                    ? `Ab ${COMPENSATION_TRIGGER_MINUS_HOURS} h Minus wird ein Ausgleich vorgeschlagen. Zum Ausgleich auf 0 h fehlen ${formatHours(hourAccountImpact.neededHours)} h. Vorgeschlagen werden Tage, an denen der Mitarbeiter ohnehin frei hat (kein Urlaub, kein Seminar, kein Feiertag).`
                    : `Compensation is proposed from ${COMPENSATION_TRIGGER_MINUS_HOURS} h minus. ${formatHours(hourAccountImpact.neededHours)} h are needed to get back to 0 h. Only days the employee is off anyway are suggested (no vacation, seminar or holiday).`}
                </p>
                {hourAccountImpact.candidates.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{isGerman ? "Keine freien Tage im Monat für einen Ausgleich gefunden." : "No free days in this month to compensate."}</p>
                ) : (
                  <div className="space-y-1">
                    {hourAccountImpact.candidates.map((candidate) => {
                      const decision = compensationDecisions[candidate.day];
                      return (
                        <div key={candidate.day} className="flex items-center justify-between gap-2 text-xs">
                          <span>
                            {candidate.day}. {activeMonthLabel} · {isGerman ? "Ausgleichsschicht" : "compensation shift"} {hourAccountImpact.compensationCode} · <strong className="text-emerald-400">+{formatHours(candidate.hours)} h</strong>
                          </span>
                          <span className="flex gap-1">
                            <button type="button"
                              onClick={() => setCompensationDecisions((prev) => ({ ...prev, [candidate.day]: true }))}
                              className={`rounded border px-2 py-0.5 ${decision === true ? "border-emerald-400 bg-emerald-500/30 text-emerald-100" : "border-border text-muted-foreground hover:text-foreground"}`}>
                              {isGerman ? "Übernehmen" : "Accept"}
                            </button>
                            <FieldHelp text={isGerman ? "Übernimmt die vorgeschlagene Ausgleichsschicht für diesen Tag." : "Accepts the suggested compensation shift for this day."} />
                            <button type="button"
                              onClick={() => setCompensationDecisions((prev) => ({ ...prev, [candidate.day]: false }))}
                              className={`rounded border px-2 py-0.5 ${decision === false ? "border-red-400 bg-red-500/20 text-red-100" : "border-border text-muted-foreground hover:text-foreground"}`}>
                              {isGerman ? "Ablehnen" : "Decline"}
                            </button>
                            <FieldHelp text={isGerman ? "Lehnt die vorgeschlagene Ausgleichsschicht für diesen Tag ab." : "Declines the suggested compensation shift for this day."} />
                          </span>
                        </div>
                      );
                    })}
                    <div className="pt-1 text-xs">
                      {isGerman ? "Gewählter Ausgleich" : "Chosen compensation"}: <strong className="text-emerald-400">
                        +{formatHours(hourAccountImpact.candidates.filter((c) => acceptedCompensationDays.includes(c.day)).reduce((sum, c) => sum + c.hours, 0))} h
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setManualChangeConfirmOpen(false)} disabled={manualChangeSaving}>{t("common.cancel")}</Button>
            <FieldHelp text={isGerman ? "Bricht ab, ohne die Schicht zu ändern." : "Cancels without changing the shift."} />
            <Button onClick={() => void saveManualShiftChange()} disabled={manualChangeSaving}>
              {manualChangeSaving ? (isGerman ? "Wird gespeichert…" : "Saving…") : (isGerman ? "Jetzt verbindlich ändern" : "Apply change")}
            </Button>
            <FieldHelp text={isGerman ? "Speichert die Schichtänderung verbindlich. Sie wird im Änderungsprotokoll festgehalten." : "Saves the shift change permanently. It is recorded in the change log."} />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AbsenceQuickDialog
        employeeName={absenceDialogEmployee}
        year={selectedYear}
        monthIndex1={selectedMonthIndex + 1}
        isGerman={isGerman}
        onClose={() => setAbsenceDialogEmployee(null)}
        onSaved={async () => {
          const [freshAbsences, freshConflicts] = await Promise.all([
            fetchAbsences(selectedYear, selectedMonthIndex + 1),
            fetchAbsenceConflicts(selectedYear, selectedMonthIndex + 1),
          ]);
          setAbsences(freshAbsences);
          setAbsenceConflicts(freshConflicts);
        }}
      />

      {/* EDIT DIALOG */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("shiftplan.changeShift")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-muted-foreground">{t("ticketAudit.employee")}</label>
                <div className="font-medium">{editTarget?.employeeName}</div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground">{t("common.date")}</label>
                <div className="font-medium">{editTarget?.day}. {activeMonthLabel}</div>
              </div>
            </div>
            <Select value={editValue} onValueChange={setEditValue}>
              <SelectTrigger>
                <SelectValue placeholder={t("shiftplan.selectShift")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EMPTY}>{t("shiftplan.emptyShift")}</SelectItem>
                <SelectItem value="E1">E1 ({t("shiftplan.early1")})</SelectItem>
                <SelectItem value="E2">E2 ({t("shiftplan.early2")})</SelectItem>
                <SelectItem value="L1">L1 ({t("shiftplan.late1")})</SelectItem>
                <SelectItem value="L2">L2 ({t("shiftplan.late2")})</SelectItem>
                <SelectItem value="N">N ({t("shiftplan.shiftNight")})</SelectItem>
                <SelectItem value="FS">FS ({t("shiftplan.offWeekend")})</SelectItem>
                <SelectItem value="ABW">ABW ({t("shiftplan.absent")})</SelectItem>
              </SelectContent>
            </Select>
            <FieldHelp text={isGerman ? "Wählt die neue Schicht für diesen Tag. „Leer“ entfernt die Schicht." : "Chooses the new shift for this day. 'Empty' removes the shift."} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>{t("common.cancel")}</Button>
            <FieldHelp text={isGerman ? "Schließt das Fenster, ohne die Schicht zu ändern." : "Closes the window without changing the shift."} />
            <Button onClick={applyEdit}>{t("common.apply")}</Button>
            <FieldHelp text={isGerman ? "Übernimmt die gewählte Schicht für diesen Tag." : "Applies the chosen shift to this day."} />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={attendanceOpen} onOpenChange={setAttendanceOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isGerman ? "Kommen/Gehen erfassen" : "Track arrival/departure"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <label className="text-xs text-muted-foreground">{isGerman ? "Mitarbeiter" : "Employee"}</label>
                <div className="font-medium">{attendanceTarget?.employeeName}</div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground">{t("common.date")}</label>
                <div className="font-medium">{attendanceTarget?.day}. {activeMonthLabel}</div>
              </div>
            </div>
            {attendanceSelectionTargets.length > 1 ? (
              <label className="flex items-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={attendanceApplyToSelection}
                  onChange={(event) => setAttendanceApplyToSelection(event.target.checked)}
                />
                <span>
                  {isGerman
                    ? `Auf alle ${attendanceSelectionTargets.length} ausgewählten Zellen anwenden`
                    : `Apply to all ${attendanceSelectionTargets.length} selected cells`}
                </span>
                <FieldHelp text={isGerman ? "Wendet die Anwesenheit auf alle markierten Zellen an, nicht nur auf diese eine." : "Applies the attendance to all selected cells, not just this one."} />
              </label>
            ) : null}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-muted-foreground">{isGerman ? "Kommen (HH:MM)" : "Arrival (HH:MM)"}</label>
                <FieldHelp text={isGerman ? "Uhrzeit, zu der die Person gekommen ist, im Format Stunden:Minuten, zum Beispiel 06:00." : "Time the person arrived, in hours:minutes, for example 06:00."} />
                <input
                  type="time"
                  value={attendanceArrival}
                  onChange={(event) => setAttendanceArrival(event.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">{isGerman ? "Gehen (HH:MM)" : "Departure (HH:MM)"}</label>
                <FieldHelp text={isGerman ? "Uhrzeit, zu der die Person gegangen ist, im Format Stunden:Minuten, zum Beispiel 14:30." : "Time the person left, in hours:minutes, for example 14:30."} />
                <input
                  type="time"
                  value={attendanceDeparture}
                  onChange={(event) => setAttendanceDeparture(event.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-muted-foreground">{isGerman ? "Notiz" : "Note"}</label>
              <FieldHelp text={isGerman ? "Optionale Notiz zur Anwesenheit, etwa der Grund für eine Abweichung." : "Optional note about the attendance, for example the reason for a deviation."} />
              <textarea
                value={attendanceNote}
                onChange={(event) => setAttendanceNote(event.target.value)}
                rows={3}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAttendanceOpen(false)}>{t("common.cancel")}</Button>
            <FieldHelp text={isGerman ? "Schließt das Fenster, ohne die Anwesenheit zu speichern." : "Closes the window without saving the attendance."} />
            <Button onClick={() => void applyAttendance()}>{isGerman ? "Speichern" : "Save"}</Button>
            <FieldHelp text={isGerman ? "Speichert Kommen, Gehen und Notiz für diesen Tag." : "Saves arrival, departure and note for this day."} />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <HistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        year={selectedYear}
        month={selectedMonthIndex + 1}
        employeeName={historyTarget}
      />

      <ConstraintDialog
        open={constraintsOpen}
        onOpenChange={setConstraintsOpen}
        employeeName={constraintsTarget}
        onSave={() => loadData(selectedYear, selectedMonthIndex + 1)}
      />

      <CompetencyModal
        employeeName={competencyTarget}
        isOpen={competencyOpen}
        onClose={() => setCompetencyOpen(false)}
      />
    </EnterprisePageShell>
  );
}
