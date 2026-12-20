/* ================================================ */
/* Shiftplan Control Center – Schichtplaner          */
/* Draft generation, review, activation             */
/* ================================================ */

import { useEffect, useState, useCallback, useMemo } from 'react';
import { api } from '../../api/api';
import { EnterprisePageShell, EnterpriseFeatureHero, EnterpriseHeader, EnterpriseCard } from '../layout/EnterpriseLayout';
import { Input } from '../ui/input';
import { useLanguage, getLanguageLocale } from '../../context/LanguageContext';
import { ShiftplanTable } from '../shiftplan/ShiftplanTable';
import type { EmployeeMonthlyStats } from '../shiftplan/shiftplan.hours';
import type { Absence } from '../../api/absences';
import { useLocation, useNavigate } from 'react-router-dom';
import { ColoLegend } from '../shiftplan/ColoBadge';
import { buildColoMarkLookup, getColoMark } from '../../utils/coloMarks';
import { excelExportParams, type ExcelExportInclude, type ExcelExportVariant, type PlanningDraftGroup } from '../../api/planningPeriods';
import {
  CalendarClock, Play, ChevronDown, ChevronUp,
  AlertTriangle, CheckCircle2, FileSpreadsheet, Eye, Trash2,
  ArrowRight, Users, Calendar, ShieldAlert, BarChart3, List, Info, ArrowLeftRight, Undo2
} from 'lucide-react';
import { describeCellIssues, type DraftIssueContext } from '../shiftplan/draftCellIssues';
import { PLANNING_YEARS } from '../../api/planningPeriods';
import { getPlanningMonth, usePlanningDateStore } from '../../store/planningDateStore';
import { CostControlPanel, type CostControlData } from '../shiftplan/CostControlPanel';
import { getHessenHolidayMap } from '../../utils/deHolidays';
import { FieldHelp } from "../ui/FieldHelp";

/* ------------------------------------------------ */
/* TYPES                                            */
/* ------------------------------------------------ */

interface Draft {
  id: number;
  month: string;
  version: number;
  status: string;
  shifts_json: any[];
  explanations: Record<string, any>;
  conflicts: any[];
  fairness: Record<string, any>;
  config_snapshot: any;
  title: string | null;
  description?: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
  activated_by: string | null;
  activated_at: string | null;
  wish_status?: Array<{ employee_name: string; submitted: boolean; updated_at: string | null }>;
  wish_summary?: { submitted: number; missing: number };
  absences?: Absence[];
  manual_employees?: ManualShiftplanEmployee[];
  cost_control?: CostControlData;
}

interface ManualShiftplanEmployee {
  employee_name: string;
  created_at?: string | null;
  created_by?: string | null;
}

interface ManualEmployeeMonthSummary {
  month: string;
  count: number;
  employee_names: string[];
}

interface DraftSummary {
  id: number;
  month: string;
  version: number;
  status: string;
  title: string | null;
  description?: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
  approved_by: string | null;
  approved_at: string | null;
  activated_by: string | null;
  activated_at: string | null;
}

/* ------------------------------------------------ */
/* CONSTANTS                                        */
/* ------------------------------------------------ */

function getStatusLabels(t: (key: any) => string): Record<string, { label: string; color: string; bg: string }> {
  return {
    draft: { label: t('sc.statusDraft'), color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/30' },
    in_review: { label: t('sc.statusInReview'), color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/30' },
    approved: { label: t('sc.statusApproved'), color: 'text-green-400', bg: 'bg-green-500/10 border-green-500/30' },
    activated: { label: t('sc.statusActivated'), color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/30' },
    failed: { label: t('sc.statusFailed'), color: 'text-red-400', bg: 'bg-red-500/10 border-red-500/30' },
  };
}

type TabKey = 'overview' | 'draft' | 'conflicts' | 'explanations' | 'fairness' | 'basis';

/* ------------------------------------------------ */
/* HELPERS                                          */
/* ------------------------------------------------ */

function formatDT(iso: string | null, locale: string) {
  if (!iso) return '–';
  return new Date(iso).toLocaleString(locale, { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function isWeekend(year: number, month: number, day: number) {
  const d = new Date(year, month - 1, day);
  return d.getDay() === 0 || d.getDay() === 6;
}

function monthLabel(month: string, locale: string) {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}

function getSeverityLabel(severity: string, t: (key: any) => string) {
  switch (severity) {
    case 'critical':
      return t('sc.severityCritical');
    case 'relevant':
      return t('sc.severityRelevant');
    case 'hint':
      return t('sc.severityHint');
    default:
      return severity;
  }
}

/* ------------------------------------------------ */
/* COMPONENT                                        */
/* ------------------------------------------------ */

export default function ShiftplanControlCenter() {
  const navigate = useNavigate();
  const location = useLocation();
  const { language, t } = useLanguage();
  const locale = getLanguageLocale(language);
  const isGerman = language === 'de';
  const statusLabels = getStatusLabels(t);
  const [tab, setTab] = useState<TabKey>('overview');
  // The month travels along from the other planning views; the generator only offers the open planning years.
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const shared = getPlanningMonth();
    return PLANNING_YEARS.includes(shared.year) ? `${shared.year}-${String(shared.month).padStart(2, '0')}` : `${PLANNING_YEARS[0]}-01`;
  });
  const setSharedPlanningMonth = usePlanningDateStore((state) => state.setMonth);
  useEffect(() => { setSharedPlanningMonth(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5))); }, [selectedMonth, setSharedPlanningMonth]);
  const [draftGroups, setDraftGroups] = useState<PlanningDraftGroup<DraftSummary>[]>([]);
  const [activeDraft, setActiveDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [planningMode, setPlanningMode] = useState<'month' | 'quarter' | 'year' | 'custom'>('month');
  const [selectedQuarter, setSelectedQuarter] = useState(1);
  const [selectedPlanningYear, setSelectedPlanningYear] = useState<number>(PLANNING_YEARS[0]);
  const [selectedCustomMonths, setSelectedCustomMonths] = useState<number[]>([]);
  const [genTitle, setGenTitle] = useState('');
  const [genDescription, setGenDescription] = useState('');
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  const [genResult, setGenResult] = useState<{ scope: 'month' | 'quarter' | 'year' | 'custom'; year: number; quarter?: number | null; count: number; expected: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [planningBasis, setPlanningBasis] = useState<any>(null);
  const [basisLoading, setBasisLoading] = useState(false);
  const [manualEmployees, setManualEmployees] = useState<ManualShiftplanEmployee[]>([]);
  const [manualEmployeeSummaryByMonth, setManualEmployeeSummaryByMonth] = useState<Record<string, ManualEmployeeMonthSummary>>({});
  const [manualEmployeeDraft, setManualEmployeeDraft] = useState('');
  const [manualEmployeesSaving, setManualEmployeesSaving] = useState(false);
  const [showManualEmployeesOnly, setShowManualEmployeesOnly] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftMetadataSaving, setDraftMetadataSaving] = useState(false);

  // Year derived from selected month
  const selectedMonthYear = parseInt(selectedMonth.split('-')[0]);
  const draftListYear = planningMode === 'quarter' || planningMode === 'year' || planningMode === 'custom' ? selectedPlanningYear : selectedMonthYear;
  const toggleCustomMonth = (month: number) => setSelectedCustomMonths((current) => (
    current.includes(month) ? current.filter((value) => value !== month) : [...current, month].sort((a, b) => a - b)
  ));

  // Only the open planning years can be generated (2026 is already planned; matches the backend, PLANNING_YEARS).
  const monthOptions = PLANNING_YEARS.flatMap((year) => Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`));
  const yearOptions: number[] = [...PLANNING_YEARS];

  const loadDrafts = useCallback(async () => {
    try {
      const grouped = await api.get(`/shiftplan-control/drafts?grouped=true&year=${draftListYear}`);
      setDraftGroups(grouped.data.groups || []);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    }
  }, [draftListYear]);

  const loadDraft = useCallback(async (id: number) => {
    setLoading(true);
    try {
      const res = await api.get(`/shiftplan-control/drafts/${id}`);
      setActiveDraft(res.data.draft);
      setDraftTitle(res.data.draft?.title || '');
      setDraftDescription(res.data.draft?.description || '');
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBasis = useCallback(async () => {
    setBasisLoading(true);
    try {
      const res = await api.get(`/shiftplan-control/planning-basis?month=${selectedMonth}`);
      setPlanningBasis(res.data.basis);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setBasisLoading(false);
    }
  }, [selectedMonth]);

  const loadManualEmployees = useCallback(async () => {
    try {
      const res = await api.get(`/shiftplan-control/manual-employees?month=${selectedMonth}`);
      setManualEmployees(Array.isArray(res.data?.employees) ? res.data.employees : []);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    }
  }, [selectedMonth]);

  const loadManualEmployeeSummary = useCallback(async () => {
    try {
      const res = await api.get(`/shiftplan-control/manual-employees/summary?year=${selectedMonthYear}`);
      const months = Array.isArray(res.data?.months) ? res.data.months : [];
      setManualEmployeeSummaryByMonth(
        Object.fromEntries(
          months
            .filter((entry: any) => typeof entry?.month === 'string')
            .map((entry: any) => [entry.month, entry as ManualEmployeeMonthSummary])
        )
      );
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    }
  }, [selectedMonthYear]);

  useEffect(() => { loadDrafts(); }, [loadDrafts]);
  useEffect(() => {
    setManualEmployeeDraft('');
    setPlanningBasis(null);
    loadManualEmployees();
  }, [loadManualEmployees, selectedMonth]);
  useEffect(() => {
    loadManualEmployeeSummary();
  }, [loadManualEmployeeSummary]);

  const selectedMonthManualSummary = manualEmployeeSummaryByMonth[selectedMonth] || null;

  const runGenerate = async () => {
    const quarter = planningMode === 'quarter' ? selectedQuarter : null;
    setConfirmGenerate(false);
    setGenerating(true);
    setError(null);
    setGenResult(null);
    const meta = {
      ...(genTitle.trim() ? { title: genTitle.trim() } : {}),
      ...(genDescription.trim() ? { description: genDescription.trim() } : {}),
    };
    try {
      if (planningMode === 'month') {
        const res = await api.post('/shiftplan-control/drafts/generate', { month: selectedMonth, ...meta });
        await loadDrafts();
        if (res.data.draft?.id) await loadDraft(res.data.draft.id);
        setGenResult({ scope: 'month', year: selectedMonthYear, count: 1, expected: 1 });
        setTab('draft');
      } else if (planningMode === 'custom') {
        const res = await api.post('/shiftplan-control/drafts/generate-months', { year: selectedPlanningYear, months: selectedCustomMonths, ...meta });
        const generated: any[] = Array.isArray(res.data?.generated) ? res.data.generated : [];
        if (generated[0]?.month) setSelectedMonth(generated[0].month);
        setGenResult({ scope: 'custom', year: Number(res.data?.year) || selectedPlanningYear, count: generated.length, expected: selectedCustomMonths.length });
        await loadDrafts();
        setTab('overview');
      } else {
        const res = await api.post(`/shiftplan-control/drafts/generate-${quarter ? 'quarter' : 'year'}`, { year: selectedPlanningYear, ...(quarter ? { quarter } : {}), ...meta });
        const generated: any[] = Array.isArray(res.data?.generated) ? res.data.generated : [];
        if (generated[0]?.month) setSelectedMonth(generated[0].month);
        setGenResult({ scope: planningMode, year: Number(res.data?.year) || selectedPlanningYear, quarter: res.data?.quarter ?? quarter, count: generated.length, expected: quarter ? 3 : 12 });
        await loadDrafts();
        setTab('overview');
      }
      setGenTitle('');
      setGenDescription('');
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerate = () => {
    if (planningMode === 'month') { void runGenerate(); return; }
    setConfirmGenerate(true);
  };

  const handleStatusChange = async (id: number, status: string) => {
    try {
      await api.patch(`/shiftplan-control/drafts/${id}/status`, { status });
      await loadDrafts();
      if (activeDraft?.id === id) await loadDraft(id);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    }
  };

  const handleSaveDraftMetadata = async () => {
    if (!activeDraft) return;
    setDraftMetadataSaving(true);
    setError(null);
    try {
      const res = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/metadata`, {
        title: draftTitle,
        description: draftDescription,
      });
      setActiveDraft((prev) => (prev ? { ...prev, ...res.data.draft } : res.data.draft));
      await loadDrafts();
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setDraftMetadataSaving(false);
    }
  };

  const handleDraftCellChange = async (employeeName: string, day: number, shiftCode: string) => {
    if (!activeDraft) return;
    try {
      const res = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/shifts`, {
        employeeName,
        day,
        shiftCode,
      });
      setActiveDraft((prev) => (prev ? { ...prev, ...res.data.draft } : res.data.draft));
      await loadDrafts();
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
      throw e;
    }
  };

  const handleDraftSwap = async (a: { employeeName: string; day: number }, b: { employeeName: string; day: number }) => {
    if (!activeDraft) return;
    try {
      const res = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/swap`, { a, b });
      setActiveDraft((prev) => (prev ? { ...prev, ...res.data.draft } : res.data.draft));
      await loadDrafts();
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
      throw e;
    }
  };

  const handleDraftColoChange = async (employeeName: string, day: number, assigned: boolean) => {
    if (!activeDraft) return;
    try {
      const res = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/colo`, {
        employeeName,
        day,
        assigned,
      });
      setActiveDraft((prev) => {
        const base: Draft = prev ? { ...prev, ...res.data.draft } : res.data.draft;
        const coloAssignments = Array.isArray(res.data.coloAssignments)
          ? res.data.coloAssignments
          : base.config_snapshot?.coloAssignments;
        return { ...base, config_snapshot: { ...(base.config_snapshot || {}), coloAssignments } };
      });
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    }
  };

  const handleActivate = async () => {
    if (!activeDraft) return;
    try {
      await api.post(`/shiftplan-control/drafts/${activeDraft.id}/activate`);
      setConfirmActivate(false);
      await loadDrafts();
      await loadDraft(activeDraft.id);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    }
  };

  const handleCreateManualEmployee = async () => {
    const employeeName = manualEmployeeDraft.trim().replace(/\s+/g, ' ');
    if (!employeeName || manualEmployeesSaving) return;

    try {
      setManualEmployeesSaving(true);
      const res = await api.post('/shiftplan-control/manual-employees', { month: selectedMonth, employeeName });
      const createdEmployee = res.data?.employee || { employee_name: employeeName };
      setManualEmployees((prev) => {
        const next = [...prev.filter((entry) => entry.employee_name !== createdEmployee.employee_name), createdEmployee];
        return next.sort((left, right) => String(left.employee_name || '').localeCompare(String(right.employee_name || ''), 'de'));
      });
      setManualEmployeeDraft('');
      loadManualEmployeeSummary();
      if (planningBasis) loadBasis();
      if (activeDraft?.month === selectedMonth) loadDraft(activeDraft.id);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setManualEmployeesSaving(false);
    }
  };

  const handleDeleteManualEmployee = async (employeeName: string) => {
    if (manualEmployeesSaving) return;
    if (!confirm(isGerman ? `Manuellen Mitarbeiter "${employeeName}" löschen?` : `Delete manual employee "${employeeName}"?`)) return;

    try {
      setManualEmployeesSaving(true);
      await api.delete(`/shiftplan-control/manual-employees?month=${encodeURIComponent(selectedMonth)}&employeeName=${encodeURIComponent(employeeName)}`);
      setManualEmployees((prev) => prev.filter((entry) => entry.employee_name !== employeeName));
      loadManualEmployeeSummary();
      if (planningBasis) loadBasis();
      if (activeDraft?.month === selectedMonth) loadDraft(activeDraft.id);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setManualEmployeesSaving(false);
    }
  };

  const handleExport = async (id: number, variant: ExcelExportVariant = 'team', include?: ExcelExportInclude) => {
    try {
      const res = await api.get(`/shiftplan-control/drafts/${id}/excel`, { responseType: 'blob', params: excelExportParams(variant, include) });
      const blob = res.data;
      const cd = String(res.headers?.['content-disposition'] || '');
      const match = cd.match(/filename="?([^"]+)"?/);
      const filename = match ? match[1] : `Dienstplan_Draft_${id}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setError(e?.message || t('sc.exportFailed'));
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm(t('sc.confirmDeleteDraft'))) return;
    try {
      await api.delete(`/shiftplan-control/drafts/${id}`);
      if (activeDraft?.id === id) setActiveDraft(null);
      await loadDrafts();
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message);
    }
  };

  const tabs: { key: TabKey; label: string; icon: any }[] = [
    { key: 'overview', label: t('sc.tabOverview'), icon: CalendarClock },
    { key: 'draft', label: t('sc.tabDraftView'), icon: Eye },
    { key: 'conflicts', label: t('sc.tabConflictCenter'), icon: AlertTriangle },
    { key: 'explanations', label: t('sc.tabExplanations'), icon: Info },
    { key: 'fairness', label: 'Fairness', icon: BarChart3 },
    { key: 'basis', label: t('sc.tabPlanningBasis'), icon: List },
  ];

  return (
    <EnterprisePageShell className="overflow-visible" style={{ maxWidth: 'none' }}>
      {/* Header */}
      <EnterpriseHeader
        icon={<CalendarClock className="w-6 h-6 text-blue-400" />}
        title={t('sc.title')}
        subtitle={t('sc.subtitle')}
      />

      {/* Scope selector + generation */}
      <EnterpriseCard>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg border border-indigo-500/30 bg-background/80 p-0.5" role="group" aria-label={isGerman ? 'Planungszeitraum' : 'Planning period'}>
              {([['month', isGerman ? 'Monat' : 'Month'], ['quarter', isGerman ? 'Quartal' : 'Quarter'], ['year', isGerman ? 'Jahr' : 'Year'], ['custom', isGerman ? 'Monate auswählen' : 'Select months']] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={planningMode === mode}
                  disabled={generating}
                  onClick={() => { setPlanningMode(mode); setConfirmGenerate(false); }}
                  className={`rounded-md px-4 py-1.5 text-sm font-medium transition disabled:opacity-50 ${planningMode === mode ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <FieldHelp text={isGerman ? "Wählt, für welchen Zeitraum ein Plan erstellt wird: ein Monat, ein Quartal, ein ganzes Jahr oder einzelne Monate." : "Chooses the period for the plan: one month, a quarter, a whole year or selected months."} />

            {planningMode === 'month' && (<>
              <select
                value={selectedMonth}
                disabled={generating}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label={isGerman ? 'Monat' : 'Month'}
                className="px-3 py-2 text-sm rounded-lg border border-blue-500/30 bg-background/80 text-foreground focus:outline-none focus:border-blue-500/50"
              >
                {monthOptions.map(m => (
                  <option key={m} value={m}>{monthLabel(m, locale)}</option>
                ))}
              </select>
              <FieldHelp text={isGerman ? "Wählt den Monat, für den ein Plan erstellt wird." : "Chooses the month for which a plan is created."} />
            </>)}

            {planningMode !== 'month' && (<>
              <select
                value={selectedPlanningYear}
                disabled={generating}
                onChange={(event) => setSelectedPlanningYear(Number.parseInt(event.target.value, 10))}
                aria-label={isGerman ? 'Jahr' : 'Year'}
                className="px-3 py-2 text-sm rounded-lg border border-emerald-500/30 bg-background/80 text-foreground focus:outline-none focus:border-emerald-500/50"
              >
                {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
              <FieldHelp text={isGerman ? "Wählt das Jahr, für das die Planung erstellt wird." : "Chooses the year for which the plan is created."} />
            </>)}
            {planningMode === 'quarter' && (<>
              <select
                value={selectedQuarter}
                disabled={generating}
                onChange={event => setSelectedQuarter(Number(event.target.value))}
                aria-label={isGerman ? 'Quartal' : 'Quarter'}
                className="rounded-lg border border-emerald-500/30 bg-background/80 px-3 py-2 text-sm"
              >
                {[1, 2, 3, 4].map(quarter => <option key={quarter} value={quarter}>Q{quarter}</option>)}
              </select>
              <FieldHelp text={isGerman ? "Wählt das Quartal aus, also drei aufeinanderfolgende Monate, für die Planung." : "Chooses the quarter, meaning three consecutive months, for the plan."} />
            </>)}
          </div>

          {planningMode === 'custom' && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={isGerman ? 'Monate auswählen' : 'Select months'}>
                {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => {
                  const selected = selectedCustomMonths.includes(month);
                  const label = new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(selectedPlanningYear, month - 1, 1));
                  return (
                    <button
                      key={month}
                      type="button"
                      aria-pressed={selected}
                      disabled={generating}
                      onClick={() => toggleCustomMonth(month)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize transition disabled:opacity-50 ${selected ? 'border-emerald-500/60 bg-emerald-600 text-white' : 'border-border/40 bg-background/80 text-muted-foreground hover:text-foreground'}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <FieldHelp text={isGerman ? "Klicke auf die Monate, die in die Planung aufgenommen werden sollen. Ein erneuter Klick entfernt einen Monat wieder." : "Click the months that should be included in the plan. Clicking again removes a month."} />
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <button type="button" disabled={generating} onClick={() => setSelectedCustomMonths(Array.from({ length: 12 }, (_, index) => index + 1))} className="underline hover:text-foreground disabled:opacity-50">
                  {isGerman ? 'Alle auswählen' : 'Select all'}
                </button>
                <FieldHelp text={isGerman ? "Wählt alle zwölf Monate des Jahres für die Planung aus." : "Selects all twelve months of the year for the plan."} />
                <button type="button" disabled={generating || selectedCustomMonths.length === 0} onClick={() => setSelectedCustomMonths([])} className="underline hover:text-foreground disabled:opacity-50">
                  {isGerman ? 'Auswahl aufheben' : 'Clear'}
                </button>
                <FieldHelp text={isGerman ? "Entfernt alle markierten Monate wieder aus der Auswahl." : "Removes all selected months from the selection."} />
                <span>{selectedCustomMonths.length} {isGerman ? 'Monate ausgewählt' : 'months selected'}</span>
              </div>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold text-muted-foreground">
              {isGerman ? 'Titel' : 'Title'}
              <Input
                value={genTitle}
                maxLength={200}
                disabled={generating}
                onChange={(event) => setGenTitle(event.target.value)}
                placeholder={isGerman ? 'Optionaler Titel für diese Planung' : 'Optional title for this plan'}
              />
              <FieldHelp text={isGerman ? "Optionaler Name für diese Planung, damit sie später leichter zu finden ist." : "Optional name for this plan so it is easier to find later."} />
            </label>
            <label className="space-y-1 text-xs font-semibold text-muted-foreground md:row-span-1">
              {isGerman ? 'Beschreibung' : 'Description'}
              <textarea
                value={genDescription}
                maxLength={2000}
                rows={2}
                disabled={generating}
                onChange={(event) => setGenDescription(event.target.value)}
                placeholder={isGerman ? 'z. B. Kurze Nachtschichten, andere Arbeitszeiten …' : 'e.g. short night shifts, different working hours …'}
                className="w-full rounded-md border border-border/40 bg-background/75 px-3 py-2 text-sm font-normal text-foreground"
              />
              <FieldHelp text={isGerman ? "Optionale Notiz zur Planung, etwa welche Besonderheiten gelten. Sie wird zusammen mit dem Entwurf angezeigt." : "Optional note about the plan, for example special conditions. It is shown together with the draft."} />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleGenerate}
              disabled={generating || confirmGenerate || (planningMode === 'custom' && selectedCustomMonths.length === 0)}
              className={`flex items-center gap-1.5 text-xs px-4 py-2 rounded-lg text-white transition disabled:opacity-50 font-medium ${planningMode === 'month' ? 'bg-blue-600 hover:bg-blue-500' : 'bg-emerald-600 hover:bg-emerald-500'}`}
            >
              {planningMode === 'month' ? <Play className="w-3.5 h-3.5" /> : <Calendar className="w-3.5 h-3.5" />}
              {generating
                ? (isGerman ? 'Planung wird generiert…' : 'Generating plan…')
                : planningMode === 'month'
                  ? (isGerman ? `Monatsplan ${monthLabel(selectedMonth, locale)} erstellen` : `Generate plan ${monthLabel(selectedMonth, locale)}`)
                  : planningMode === 'quarter'
                    ? (isGerman ? `Quartalsplanung Q${selectedQuarter} ${selectedPlanningYear} erstellen` : `Generate quarter plan Q${selectedQuarter} ${selectedPlanningYear}`)
                    : planningMode === 'custom'
                      ? (isGerman ? `${selectedCustomMonths.length} Monate ${selectedPlanningYear} erstellen` : `Generate ${selectedCustomMonths.length} months ${selectedPlanningYear}`)
                      : (isGerman ? `Jahresplanung ${selectedPlanningYear} erstellen` : `Generate year plan ${selectedPlanningYear}`)}
            </button>
            <FieldHelp text={isGerman ? "Erstellt den gewählten Zeitraum als Planungsentwurf. Vorher wird um eine Bestätigung gebeten." : "Creates the chosen period as a planning draft. You are asked to confirm first."} />
            {confirmGenerate && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100">
                <span>
                  {isGerman
                    ? `${planningMode === 'quarter' ? `Q${selectedQuarter} ${selectedPlanningYear} (3 Monate)` : planningMode === 'custom' ? `${selectedPlanningYear} (${selectedCustomMonths.length} ausgewählte Monate)` : `${selectedPlanningYear} (12 Monate)`} als zusammenhängende Planung generieren?`
                    : `Generate a connected plan for ${planningMode === 'quarter' ? `Q${selectedQuarter} ${selectedPlanningYear}` : planningMode === 'custom' ? `${selectedCustomMonths.length} selected months in ${selectedPlanningYear}` : selectedPlanningYear}?`}
                </span>
                <button type="button" disabled={planningMode === 'custom' && selectedCustomMonths.length === 0} onClick={() => void runGenerate()} className="rounded-md bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-500 disabled:opacity-50">{isGerman ? 'Ja, generieren' : 'Yes, generate'}</button>
                <FieldHelp text={isGerman ? "Bestätigt die Erstellung und startet die Planung für den angezeigten Zeitraum." : "Confirms the creation and starts the planning for the period shown."} />
                <button type="button" onClick={() => setConfirmGenerate(false)} className="rounded-md border border-border/40 px-3 py-1 text-muted-foreground hover:text-foreground">{t('common.cancel')}</button>
                <FieldHelp text={isGerman ? "Bricht die Planung ab. Es wird nichts erstellt." : "Cancels the planning. Nothing is created."} />
              </div>
            )}
          </div>

          {genResult && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-100">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="flex-1">
                {genResult.scope === 'month'
                  ? (isGerman ? 'Monatsplan erstellt.' : 'Monthly plan generated.')
                  : `${genResult.quarter ? `Q${genResult.quarter} ${genResult.year}` : genResult.scope === 'custom' ? `${isGerman ? 'Monatsauswahl' : 'Month selection'} ${genResult.year}` : `${isGerman ? 'Jahresplanung' : 'Year plan'} ${genResult.year}`}: ${genResult.count}/${genResult.expected} ${isGerman ? 'Monate erstellt.' : 'months generated.'}`}
              </span>
              <a className="underline hover:text-white" href={`/odin-go/drafts?view=${genResult.scope}&year=${genResult.year}${genResult.quarter ? `&quarter=${genResult.quarter}` : ''}`}>
                {isGerman ? 'Zu den Entwürfen' : 'Go to drafts'}
              </a>
              <button type="button" onClick={() => setGenResult(null)} className="text-xs underline hover:text-white">{isGerman ? 'Schließen' : 'Close'}</button>
              <FieldHelp text={isGerman ? "Blendet diese Erfolgsmeldung aus." : "Hides this success message."} />
            </div>
          )}
        </div>
      </EnterpriseCard>

      <EnterpriseFeatureHero
        tone="indigo"
        eyebrow={t('sc.subtitle')}
        title={planningMode === 'month' ? monthLabel(selectedMonth, locale)
          : planningMode === 'quarter' ? `Q${selectedQuarter} ${selectedPlanningYear}`
          : planningMode === 'custom' ? `${isGerman ? 'Monatsauswahl' : 'Month selection'} ${selectedPlanningYear}`
          : `${isGerman ? 'Jahresplanung' : 'Year plan'} ${selectedPlanningYear}`}
        description={planningMode === 'month'
          ? (isGerman ? 'Erstellt einen Monats-Draft mit vollständiger Stunden- und Serienprüfung.' : 'Creates one monthly draft with complete hours and series validation.')
          : planningMode === 'quarter'
          ? (isGerman ? 'Erstellt drei zusammenhängende Monats-Drafts in einer ausklappbaren Quartalsgruppe.' : 'Creates three connected monthly drafts in a collapsible quarter group.')
          : planningMode === 'custom'
          ? (isGerman ? 'Erstellt Drafts nur für die ausgewählten Monate. Lücken in der Auswahl werden erkannt: ein nicht ausgewählter Monat wird nicht übersprungen, sondern der nächste ausgewählte Monat schließt an den tatsächlich zuletzt gespeicherten Plan an.' : 'Creates drafts only for the selected months. Gaps in the selection are detected: a skipped month is not pretended away, the next selected month continues from the actual last saved plan.')
          : (isGerman ? 'Erstellt zwölf zusammenhängende Monats-Drafts in einer ausklappbaren Jahresgruppe.' : 'Creates twelve connected monthly drafts in a collapsible year group.')}
        metrics={[
          { label: isGerman ? 'Zeitraum' : 'Period', value: planningMode === 'month' ? monthLabel(selectedMonth, locale) : planningMode === 'quarter' ? `Q${selectedQuarter} ${selectedPlanningYear}` : planningMode === 'custom' ? `${selectedCustomMonths.length}/${12} ${selectedPlanningYear}` : selectedPlanningYear },
          { label: isGerman ? 'Modus' : 'Mode', value: planningMode === 'month' ? (isGerman ? 'Monatlich' : 'Monthly') : planningMode === 'quarter' ? (isGerman ? 'Quartalsweise' : 'Quarterly') : planningMode === 'custom' ? (isGerman ? 'Monatsauswahl' : 'Custom selection') : (isGerman ? 'Jährlich' : 'Yearly') },
          { label: 'Status', value: generating ? (isGerman ? 'Wird erstellt' : 'Generating') : (isGerman ? 'Bereit' : 'Ready') },
        ]}
      />

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-xs underline hover:text-red-300">{isGerman ? 'Schließen' : 'Close'}</button>
          <FieldHelp text={isGerman ? "Blendet diese Fehlermeldung aus." : "Hides this error message."} />
        </div>
      )}
      <EnterpriseCard>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.24em] text-amber-300/80">
              <Users className="w-4 h-4" />
              {isGerman ? 'Manuelle Mitarbeiter im Planer' : 'Manual employees in planner'}
            </div>
            <div className="text-sm font-semibold text-foreground">
              {isGerman ? `Separat für ${monthLabel(selectedMonth, locale)} gepflegt` : `Maintained separately for ${monthLabel(selectedMonth, locale)}`}
            </div>
            <p className="max-w-3xl text-sm text-muted-foreground">
              {isGerman
                ? 'Diese Mitarbeiter fließen in die Planungsbasis und in neue Drafts ein, bleiben aber von Excel-Importen getrennt.'
                : 'These employees are included in the planning basis and new drafts while staying separate from Excel imports.'}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={() => setShowManualEmployeesOnly((current) => !current)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.22em] transition ${showManualEmployeesOnly ? 'bg-amber-500/90 text-slate-950 hover:bg-amber-400' : 'border border-amber-400/20 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20'}`}
              >
                {showManualEmployeesOnly
                  ? (isGerman ? 'Nur manuelle Mitarbeiter aktiv' : 'Manual-only filter active')
                  : (isGerman ? 'Nur manuelle Mitarbeiter' : 'Manual employees only')}
              </button>
              <FieldHelp text={isGerman ? "Zeigt nur die manuell angelegten Mitarbeiter an. Ein erneuter Klick zeigt wieder alle." : "Shows only the manually added employees. Click again to show everyone."} />
              {selectedMonthManualSummary?.count ? (
                <span className="inline-flex items-center rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.2em] text-amber-200">
                  {selectedMonthManualSummary.count} {isGerman ? 'manuelle Quelle(n)' : 'manual source(s)'}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex w-full max-w-xl flex-col gap-2 sm:flex-row">
            <Input
              value={manualEmployeeDraft}
              onChange={(event) => setManualEmployeeDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void handleCreateManualEmployee();
                }
              }}
              placeholder={isGerman ? 'Name für manuellen Mitarbeiter eingeben' : 'Enter a manual employee name'}
              className="h-9 bg-background/75 text-sm"
              disabled={manualEmployeesSaving}
            />
            <FieldHelp text={isGerman ? "Name eines Mitarbeiters, der nicht aus dem Excel-Import stammt. Mit Enter oder „Manuell anlegen“ wird er übernommen." : "Name of an employee who does not come from the Excel import. Press Enter or 'Add manual employee' to save them."} />
            <button
              onClick={handleCreateManualEmployee}
              disabled={manualEmployeesSaving || !manualEmployeeDraft.trim()}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500/90 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              <Users className="w-3.5 h-3.5" />
              {isGerman ? 'Manuell anlegen' : 'Add manual employee'}
            </button>
            <FieldHelp text={isGerman ? "Legt den eingegebenen Namen als manuellen Mitarbeiter für diesen Monat an. Der Button ist erst aktiv, wenn ein Name eingegeben ist." : "Adds the entered name as a manual employee for this month. The button is active once a name has been entered."} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {manualEmployees.length > 0 ? manualEmployees.map((entry) => {
            const employeeName = String(entry.employee_name || '').trim();
            return (
              <div key={employeeName} className="flex items-center gap-2 rounded-2xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-sm shadow-[0_18px_38px_rgba(245,158,11,0.08)]">
                <span className="font-semibold text-foreground">{employeeName}</span>
                <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-amber-200">
                  {isGerman ? 'MANUELL' : 'MANUAL'}
                </span>
                <button
                  onClick={() => handleDeleteManualEmployee(employeeName)}
                  disabled={manualEmployeesSaving}
                  className="rounded-full p-1 text-muted-foreground transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                  title={isGerman ? 'Manuellen Mitarbeiter löschen' : 'Delete manual employee'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <FieldHelp text={isGerman ? "Entfernt diesen manuellen Mitarbeiter aus der Planung dieses Monats." : "Removes this manual employee from this month's plan."} />
              </div>
            );
          }) : (
            <div className="rounded-2xl border border-dashed border-white/12 bg-white/3 px-4 py-3 text-sm text-muted-foreground">
              {isGerman ? 'Noch keine manuellen Mitarbeiter für diesen Planungsmonat angelegt.' : 'No manual employees have been created for this planning month yet.'}
            </div>
          )}
        </div>
      </EnterpriseCard>

      {/* Active Draft Status Bar */}
      {activeDraft && (
        <EnterpriseCard>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-400" />
                <span className="text-sm font-bold text-foreground">{monthLabel(activeDraft.month, locale)}</span>
              </div>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusLabels[activeDraft.status]?.bg || ''} ${statusLabels[activeDraft.status]?.color || ''}`}>
                {statusLabels[activeDraft.status]?.label || activeDraft.status}
              </span>
              <span className="text-xs text-muted-foreground">{t('sc.version')} {activeDraft.version}</span>
              <span className="text-xs text-muted-foreground">{t('sc.created')}: {formatDT(activeDraft.created_at, locale)} {t('sc.by')} {activeDraft.created_by}</span>
            </div>
            <div className="flex items-center gap-2">
              {activeDraft.status === 'draft' && (<>
                <button onClick={() => handleStatusChange(activeDraft.id, 'in_review')} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-amber-600/20 border border-amber-500/30 text-amber-400 hover:bg-amber-600/30 transition">
                  <Eye className="w-3.5 h-3.5" /> {t('sc.markInReview')}
                </button>
                <FieldHelp text={isGerman ? "Setzt den Entwurf auf „In Prüfung“, damit andere Personen ihn kontrollieren können." : "Sets the draft to 'In review' so others can check it."} />
              </>)}
              {(activeDraft.status === 'draft' || activeDraft.status === 'in_review') && (<>
                <button onClick={() => handleStatusChange(activeDraft.id, 'approved')} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-green-600/20 border border-green-500/30 text-green-400 hover:bg-green-600/30 transition">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {t('sc.approve')}
                </button>
                <FieldHelp text={isGerman ? "Markiert den Entwurf als freigegeben. Danach kann der Plan aktiviert werden." : "Marks the draft as approved. The plan can then be activated."} />
              </>)}
              {activeDraft.status === 'approved' && (<>
                <button onClick={() => setConfirmActivate(true)} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-500 transition font-medium">
                  <ArrowRight className="w-3.5 h-3.5" /> {t('sc.activatePlan')}
                </button>
                <FieldHelp text={isGerman ? "Aktiviert den freigegebenen Plan, damit er als gültiger Dienstplan gilt. Vorher wird um eine Bestätigung gebeten." : "Activates the approved plan so it counts as the valid shift plan. You are asked to confirm first."} />
              </>)}
              <button onClick={() => handleExport(activeDraft.id)} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md border border-border/40 bg-background/60 text-muted-foreground hover:text-foreground hover:bg-background/80 transition">
                <FileSpreadsheet className="w-3.5 h-3.5" /> {t('sc.excelExport')}
              </button>
              <FieldHelp text={isGerman ? "Lädt diesen Entwurf als Excel-Datei herunter." : "Downloads this draft as an Excel file."} />
              {activeDraft.status !== 'activated' && (<>
                <button onClick={() => handleDelete(activeDraft.id)} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition">
                  <Trash2 className="w-3.5 h-3.5" /> {t('sc.discard')}
                </button>
                <FieldHelp text={isGerman ? "Verwirft diesen Entwurf. Das lässt sich nicht rückgängig machen." : "Discards this draft. This cannot be undone."} />
              </>)}
            </div>
          </div>
        </EnterpriseCard>
      )}

      {/* Activation Confirmation */}
      {confirmActivate && activeDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="max-w-md w-full mx-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 shadow-2xl" style={{ background: 'rgba(8,12,28,0.95)' }}>
            <div className="flex items-start gap-3 mb-4">
              <ShieldAlert className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-foreground">{t('sc.activateModalTitle')}</h3>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                  {isGerman ? <>Der Draft für <strong>{monthLabel(activeDraft.month, locale)}</strong> (Version {activeDraft.version}) wird als aktiver Schichtplan übernommen. Ein eventuell bestehender aktiver Plan für diesen Monat wird ersetzt.</> : <>The draft for <strong>{monthLabel(activeDraft.month, locale)}</strong> (version {activeDraft.version}) will be activated as the live shift plan. Any existing active plan for this month will be replaced.</>}
                </p>
                <p className="text-sm text-amber-400 mt-2">{t('sc.cannotBeUndone')}</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setConfirmActivate(false)} className="px-4 py-2 text-sm rounded-md border border-border/40 bg-background/60 hover:bg-background/80 text-muted-foreground transition">
                {t('common.cancel')}
              </button>
              <FieldHelp text={isGerman ? "Schließt den Dialog, ohne den Plan zu aktivieren." : "Closes the dialog without activating the plan."} />
              <button onClick={handleActivate} className="px-4 py-2 text-sm rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition font-medium">
                {t('sc.confirmActivate')}
              </button>
              <FieldHelp text={isGerman ? "Aktiviert den Plan. Dieser Schritt lässt sich nicht rückgängig machen." : "Activates the plan. This step cannot be undone."} />
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-0 overflow-x-auto border-b border-blue-500/20 px-1 pb-1">
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => {
              setTab(t.key);
              if (t.key === 'basis' && !planningBasis) loadBasis();
            }}
            className={`-mb-px shrink-0 flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition border-b-2 ${
              tab === t.key
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-blue-500/30'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <EnterpriseCard noPadding className="overflow-clip">
        <div className="p-6">
          {/* Overview Tab */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex items-center gap-3 mb-4">
                <CalendarClock className="w-5 h-5 text-blue-400" />
                <h3 className="text-sm font-bold text-foreground">{t('sc.shiftPlanning')} — {draftListYear}</h3>
              </div>

              {/* The draft list lives on the Drafts page only (select, delete, export, quarter / year groups). */}
              <div className="rounded-xl border border-border/30 bg-background/40 p-4 text-sm">
                <p className="text-muted-foreground">{isGerman ? `Für ${draftListYear} gibt es ${draftGroups.reduce((sum, group) => sum + group.drafts.length, 0)} Drafts. Die Liste mit Auswahl, Löschen und Export steht jetzt nur noch unter „Entwürfe".` : `There are ${draftGroups.reduce((sum, group) => sum + group.drafts.length, 0)} drafts for ${draftListYear}. The list with selection, delete and export is now on the Drafts page only.`}</p>
                <button type="button" className="mt-3 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-xs font-bold text-blue-200 hover:bg-blue-500/20" onClick={() => navigate(`/odin-go/drafts${location.search}`)}>{isGerman ? 'Zu den Entwürfen' : 'Open drafts'}</button>
              </div>
            </div>
          )}

          {/* Draft View Tab */}
          {tab === 'draft' && (
            <div className="space-y-4">
              {!activeDraft ? (
                <div className="text-center py-12 text-muted-foreground">
                  <p className="text-sm">{t('sc.selectOrGenerateDraft')}</p>
                </div>
              ) : loading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="w-5 h-5 rounded-full border-2 border-blue-400 border-t-transparent animate-spin" />
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-border/30 bg-card/70 p-4">
                    <div className="grid gap-3 md:grid-cols-[1fr_2fr_auto] md:items-end">
                      <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                        {isGerman ? 'Titel' : 'Title'}
                        <FieldHelp text={isGerman ? "Der Name dieses Entwurfs, damit er in der Liste leicht zu finden ist. Gesperrt, sobald der Plan aktiviert ist." : "The name of this draft so it is easy to find in the list. Locked once the plan is activated."} />
                        <Input
                          value={draftTitle}
                          maxLength={200}
                          onChange={(event) => setDraftTitle(event.target.value)}
                          placeholder={isGerman ? `Schichtplan ${monthLabel(activeDraft.month, locale)} v${activeDraft.version}` : `Shift plan ${monthLabel(activeDraft.month, locale)} v${activeDraft.version}`}
                          disabled={activeDraft.status === 'activated'}
                        />
                      </label>
                      <label className="space-y-1 text-xs font-semibold text-muted-foreground">
                        {isGerman ? 'Beschreibung' : 'Description'}
                        <FieldHelp text={isGerman ? "Eine kurze Beschreibung des Entwurfs. Auch sie ist gesperrt, sobald der Plan aktiviert ist." : "A short description of the draft. Also locked once the plan is activated."} />
                        <Input
                          value={draftDescription}
                          maxLength={2000}
                          onChange={(event) => setDraftDescription(event.target.value)}
                          placeholder={isGerman ? 'Beschreibung zu diesem Draft' : 'Description for this draft'}
                          disabled={activeDraft.status === 'activated'}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleSaveDraftMetadata}
                        disabled={draftMetadataSaving || activeDraft.status === 'activated'}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-blue-500 disabled:opacity-50"
                      >
                        {draftMetadataSaving ? (isGerman ? 'Speichert...' : 'Saving...') : (isGerman ? 'Draft speichern' : 'Save draft')}
                      </button>
                      <FieldHelp text={isGerman ? "Speichert Titel und Beschreibung dieses Entwurfs." : "Saves the title and description of this draft."} />
                    </div>
                  </div>
                  <CostControlPanel costControl={activeDraft.cost_control} isGerman={isGerman} />
                  <DraftShiftTable
                    draft={activeDraft}
                    manualOnly={showManualEmployeesOnly}
                    onCellChange={handleDraftCellChange}
                    onSwap={handleDraftSwap}
                    onColoChange={handleDraftColoChange}
                  />
                </>
              )}
            </div>
          )}

          {/* Conflicts Tab */}
          {tab === 'conflicts' && (
            <ConflictsView conflicts={activeDraft?.conflicts || []} />
          )}

          {/* Explanations Tab */}
          {tab === 'explanations' && (
            <ExplanationsView explanations={activeDraft?.explanations || {}} />
          )}

          {/* Fairness Tab */}
          {tab === 'fairness' && (
            <FairnessView fairness={activeDraft?.fairness || {}} />
          )}

          {/* Planning Basis Tab */}
          {tab === 'basis' && (
            <PlanningBasisView basis={planningBasis} loading={basisLoading} onReload={loadBasis} manualOnly={showManualEmployeesOnly} />
          )}

        </div>
      </EnterpriseCard>
    </EnterprisePageShell>
  );
}

/* ================================================ */
/* SUB-COMPONENTS                                   */
/* ================================================ */

type DraftCell = { employeeName: string; day: number };
type DraftEditAction =
  | { kind: 'swap'; a: DraftCell; b: DraftCell }
  | { kind: 'set'; cell: DraftCell; previous: string };

export function DraftShiftTable({ draft, manualOnly = false, onCellChange, onSwap, onColoChange }: { draft: Draft; manualOnly?: boolean; onCellChange?: (employeeName: string, day: number, shiftCode: string) => Promise<void>; onSwap?: (a: DraftCell, b: DraftCell) => Promise<void>; onColoChange?: (employeeName: string, day: number, assigned: boolean) => Promise<void> }) {
  const { language, t } = useLanguage();
  const locale = getLanguageLocale(language);
  const isGerman = language === 'de';
  const [year, mon] = draft.month.split('-').map(Number);
  const numDays = daysInMonth(year, mon);
  const [editMode, setEditMode] = useState(false);
  // Holidays in the date bar (with their name); switchable like on the shift plan page.
  const [showHolidays, setShowHolidays] = useState(true);
  const holidayMap = useMemo(() => (showHolidays ? getHessenHolidayMap(year, isGerman ? 'de' : 'en') : {}), [isGerman, showHolidays, year]);
  const [savingCell, setSavingCell] = useState<string | null>(null);
  const shiftOptions = useMemo(() => {
    const fromConfig = Array.isArray(draft.config_snapshot?.shiftDefinitions)
      ? draft.config_snapshot.shiftDefinitions.map((definition: any) => String(definition.code || '').trim()).filter(Boolean)
      : [];
    return Array.from(new Set(['', ...fromConfig, 'E1', 'E1SA', 'E1WE', 'E2SA', 'E2WE', 'L1', 'L1WE', 'N', 'DBS', 'FS', 'ABW', 'S']));
  }, [draft.config_snapshot?.shiftDefinitions]);
  const coloMarks = useMemo(() => buildColoMarkLookup(draft.config_snapshot?.coloAssignments), [draft.config_snapshot?.coloAssignments]);
  // Late shifts above the weekday maximum (admin option) and cells changed by hand.
  const overflowMarks = useMemo(() => new Set<string>(
    (Array.isArray(draft.config_snapshot?.planReport?.lateOverflow) ? draft.config_snapshot.planReport.lateOverflow : [])
      .map((entry: any) => `${entry.employee}|${Number(entry.day)}`)
  ), [draft.config_snapshot?.planReport?.lateOverflow]);
  const manualMarks = useMemo(() => new Set<string>(
    (draft.shifts_json || []).filter((shift: any) => shift?.manual_override === true).map((shift: any) => `${shift.employee_name}|${Number(shift.day)}`)
  ), [draft.shifts_json]);
  const manualEmployeeNameSet = useMemo(
    () => new Set((Array.isArray(draft.manual_employees) ? draft.manual_employees : []).map((entry) => String(entry.employee_name || '').trim()).filter(Boolean)),
    [draft.manual_employees]
  );
  const schedule = useMemo(() => {
    const nextSchedule: Record<string, Record<number, string>> = {};
    for (const shift of draft.shifts_json || []) {
      if (!nextSchedule[shift.employee_name]) nextSchedule[shift.employee_name] = {};
      nextSchedule[shift.employee_name][shift.day] = shift.shift_code;
    }

    const employees = new Set<string>([
      ...Object.keys(draft.fairness || {}),
      ...Object.keys(nextSchedule),
      ...(Array.isArray(draft.absences) ? draft.absences.map((absence) => absence.employee_name) : []),
    ]);

    for (const employee of employees) {
      if (!nextSchedule[employee]) nextSchedule[employee] = {};
    }

    return Object.fromEntries(
      Object.entries(nextSchedule).sort(([left], [right]) => left.localeCompare(right, 'de'))
    );
  }, [draft.absences, draft.fairness, draft.shifts_json]);

  const filteredSchedule = useMemo(() => {
    if (!manualOnly) return schedule;

    return Object.fromEntries(
      Object.entries(schedule).filter(([employee]) => manualEmployeeNameSet.has(employee))
    );
  }, [manualEmployeeNameSet, manualOnly, schedule]);

  const employees = useMemo(() => Object.keys(filteredSchedule), [filteredSchedule]);

  const wishStatusByEmployee = useMemo(
    () => new Map((Array.isArray(draft.wish_status) ? draft.wish_status : []).map((entry) => [entry.employee_name, entry])),
    [draft.wish_status]
  );

  const employeeBadges = useMemo<Record<string, Array<{ label: string; tone?: 'success' | 'warning' | 'neutral'; emphasis?: boolean }>>>(() => {
    return Object.fromEntries(
      employees.map((employee) => {
        const submitted = wishStatusByEmployee.get(employee)?.submitted;
        const badges: Array<{ label: string; tone?: 'success' | 'warning' | 'neutral'; emphasis?: boolean }> = [];
        if (manualEmployeeNameSet.has(employee)) {
          badges.push({ label: isGerman ? 'MANUELL' : 'MANUAL', tone: 'warning' });
        }
        badges.push({ label: submitted ? (isGerman ? 'Wunsch da' : 'Submitted') : (isGerman ? 'Keine Wünsche' : 'No wishes'), tone: submitted ? 'success' : 'warning', emphasis: !submitted });
        return [employee, badges];
      })
    );
  }, [employees, isGerman, manualEmployeeNameSet, wishStatusByEmployee]);

  const employeeHours = useMemo(() => {
    const map = new Map<string, EmployeeMonthlyStats>();
    // Employees who are not planned (do-not-plan list): no Soll/Ist, they would only distort the hour lists.
    const notPlanned = new Set<string>(Array.isArray(draft.config_snapshot?.excludedEmployeeNames) ? draft.config_snapshot.excludedEmployeeNames : []);
    for (const employee of employees) {
      if (notPlanned.has(employee)) continue;
      const fairness = draft.fairness?.[employee] || {};
      const soll = Number(fairness.targetHours ?? draft.config_snapshot?.planningConfig?.monthly_target_hours ?? 174);
      const ist = Number(fairness.actualHours ?? 0);
      const diff = Number(fairness.deltaHours ?? (ist - soll));
      map.set(employee, {
        name: employee,
        soll,
        ist,
        diff,
        warnings: [],
        dayHours: {},
        weekHours: {},
      });
    }
    return map;
  }, [draft.config_snapshot?.excludedEmployeeNames, draft.config_snapshot?.planningConfig?.monthly_target_hours, draft.fairness, employees]);

  /* ── manual editing: select, set, swap, undo ── */
  const [selA, setSelA] = useState<DraftCell | null>(null);
  const [selB, setSelB] = useState<DraftCell | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<DraftEditAction[]>([]);
  const [touched, setTouched] = useState<DraftCell[]>([]);
  const [editError, setEditError] = useState('');

  useEffect(() => {
    setSelA(null); setSelB(null); setHistory([]); setTouched([]); setEditError('');
  }, [draft.id]);

  const codeOf = (cell: DraftCell | null) => (cell ? (schedule[cell.employeeName]?.[cell.day] || '') : '');
  const cellLabel = (cell: DraftCell) => `${cell.employeeName} · ${String(cell.day).padStart(2, '0')}.${String(mon).padStart(2, '0')}.`;
  const selectedKeys = useMemo(() => new Set([selA, selB].filter(Boolean).map((cell) => `${cell!.employeeName}|||${cell!.day}`)), [selA, selB]);

  const issueContext = useMemo<DraftIssueContext>(() => {
    const definitions = Array.isArray(draft.config_snapshot?.shiftDefinitions) ? draft.config_snapshot.shiftDefinitions : [];
    const typeByCode: Record<string, string> = {};
    for (const definition of definitions) typeByCode[String(definition.code || '').trim().toUpperCase()] = String(definition.type || '');
    const rules = draft.config_snapshot?.rotationRules || {};
    return {
      schedule,
      typeByCode,
      absences: (draft.absences || []) as DraftIssueContext['absences'],
      month: draft.month,
      lateToEarlyForbidden: rules.late_to_early_forbidden !== false,
      nightToEarlyForbidden: rules.night_to_early_forbidden !== false,
      maxConsecutiveWorkdays: Number(rules.max_consecutive_workdays) || 6,
    };
  }, [draft.absences, draft.config_snapshot, draft.month, schedule]);
  const issues = useMemo(
    () => touched.flatMap((cell) => describeCellIssues(issueContext, cell.employeeName, cell.day, isGerman).map((text) => ({ cell, text }))),
    [isGerman, issueContext, touched]
  );

  const runEdit = async (action: () => Promise<void>) => {
    setBusy(true);
    setEditError('');
    try { await action(); }
    catch (error: any) { setEditError(error?.response?.data?.error || error?.message || (isGerman ? 'Änderung fehlgeschlagen' : 'Change failed')); }
    finally { setBusy(false); }
  };
  const resetSelection = () => { setSelA(null); setSelB(null); };
  const handleEditClick = (employeeName: string, day: number) => {
    if (busy || draft.status === 'activated') return;
    const cell = { employeeName, day };
    setEditError('');
    if (!selA) { setSelA(cell); return; }
    if (selA.employeeName === employeeName && selA.day === day) { resetSelection(); return; }
    setSelB(cell);
  };
  const doSwap = () => {
    if (!selA || !selB || !onSwap) return;
    const a = selA; const b = selB;
    void runEdit(async () => {
      await onSwap(a, b);
      setHistory((current) => [...current.slice(-19), { kind: 'swap', a, b }]);
      setTouched([a, b]);
      resetSelection();
    });
  };
  const doSet = (code: string) => {
    if (!selA || !onCellChange) return;
    const cell = selA; const previous = codeOf(cell);
    if (previous === code) { resetSelection(); return; }
    void runEdit(async () => {
      await onCellChange(cell.employeeName, cell.day, code);
      setHistory((current) => [...current.slice(-19), { kind: 'set', cell, previous }]);
      setTouched([cell]);
      resetSelection();
    });
  };
  const doUndo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    void runEdit(async () => {
      if (last.kind === 'swap') {
        await onSwap?.(last.a, last.b);
        setTouched([last.a, last.b]);
      } else {
        await onCellChange?.(last.cell.employeeName, last.cell.day, last.previous);
        setTouched([last.cell]);
      }
      setHistory((current) => current.slice(0, -1));
      resetSelection();
    });
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-bold text-foreground">{t('sc.draftShiftPlan')}: {monthLabel(draft.month, locale)}</span>
        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 font-bold">
          {t('sc.draftLabel')} v{draft.version}
        </span>
        {manualOnly && (
          <span className="text-xs px-2 py-0.5 rounded-full border border-amber-400/30 bg-amber-500/15 text-amber-200 font-black uppercase tracking-[0.2em]">
            {isGerman ? 'Nur manuelle Mitarbeiter' : 'Manual employees only'}
          </span>
        )}
        <ColoLegend isGerman={isGerman} />
        {draft.config_snapshot?.planReport?.colo?.enabled && (
          <span className="inline-flex items-center gap-2 rounded-md border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-bold text-cyan-100" title={isGerman ? 'Colo-Aufgaben, die mit Pool-Mitarbeitenden besetzt wurden (Admin: Colo-Kompetenz)' : 'Colo duties covered by pool employees (admin: Colo competence)'}>
            <strong>Colo</strong>{draft.config_snapshot.planReport.colo.assigned}/{draft.config_snapshot.planReport.colo.requiredAssignments} {isGerman ? 'besetzt' : 'covered'}
          </span>
        )}
        {overflowMarks.size > 0 && (
          <span className="inline-flex items-center gap-2 rounded-md border border-orange-400/40 bg-orange-500/10 px-2.5 py-1 text-xs font-bold text-orange-100" title={isGerman ? 'Spätschicht Do/Fr über der Obergrenze, vom Admin für Nacht-/Spät-Wünsche erlaubt' : 'Thu/Fri late shift above the maximum, allowed by the admin for night/late wishers'}>
            <strong>Ü</strong>{isGerman ? '= Überbesetzung Spätschicht' : '= late overstaffing'}
          </span>
        )}
        {manualMarks.size > 0 && (
          <span className="inline-flex items-center gap-2 rounded-md border border-sky-400/40 bg-sky-500/10 px-2.5 py-1 text-xs font-bold text-sky-100">
            <strong>✎</strong>{isGerman ? '= manuell geändert' : '= changed manually'}
          </span>
        )}
        <button
          type="button"
          onClick={() => setShowHolidays((current) => !current)}
          aria-pressed={showHolidays}
          title={isGerman ? 'Feiertage mit Bezeichnung im Datumskopf ein- oder ausblenden' : 'Show or hide holidays with their name in the date bar'}
          className={`ml-auto rounded-lg border px-3 py-1.5 text-xs font-bold transition ${showHolidays ? 'border-red-400/40 bg-red-500/15 text-red-200' : 'border-white/15 text-slate-300 hover:bg-white/10'}`}
        >
          {isGerman ? (showHolidays ? 'Feiertage an' : 'Feiertage aus') : (showHolidays ? 'Holidays on' : 'Holidays off')}
        </button>
        <FieldHelp text={isGerman ? "Blendet die Feiertage mit ihrem Namen in der Datumsleiste ein oder aus." : "Shows or hides public holidays with their name in the date bar."} />
        <button
          type="button"
          onClick={() => setEditMode((current) => !current)}
          disabled={draft.status === 'activated' || !onCellChange}
          className="rounded-lg border border-blue-500/30 px-3 py-1.5 text-xs font-bold text-blue-300 transition hover:bg-blue-500/10 disabled:opacity-50"
        >
          {editMode ? (isGerman ? 'Bearbeitung beenden' : 'Stop editing') : (isGerman ? 'Draft manuell bearbeiten' : 'Edit draft manually')}
        </button>
        <FieldHelp text={isGerman ? "Schaltet den manuellen Bearbeitungsmodus ein oder aus. In diesem Modus kannst du Schichten in den Zellen tauschen oder setzen." : "Turns manual edit mode on or off. In this mode you can swap or set shifts in the cells."} />
      </div>
      {manualOnly && employees.length === 0 && (
        <div className="rounded-lg border border-dashed border-amber-400/20 bg-amber-500/5 px-4 py-3 text-sm text-muted-foreground">
          {isGerman ? 'Für diesen Draft gibt es keine manuellen Mitarbeiterzeilen.' : 'There are no manual employee rows for this draft.'}
        </div>
      )}
      {editMode && onCellChange ? (
        <div className="space-y-2">
          <div className="space-y-2 rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-blue-200">{isGerman ? 'Bearbeitungsmodus' : 'Edit mode'}</span>
              <span className="text-muted-foreground">
                {!selA
                  ? (isGerman ? 'Zelle anklicken. Danach eine zweite Zelle anklicken, um beide Schichten zu tauschen, oder unten eine Schicht setzen.' : 'Click a cell. Then click a second cell to swap both shifts, or set a shift below.')
                  : selB
                    ? (isGerman ? 'Tausch bestätigen oder abbrechen.' : 'Confirm or cancel the swap.')
                    : (isGerman ? 'Zweite Zelle zum Tauschen anklicken oder Schicht setzen.' : 'Click a second cell to swap, or set a shift.')}
              </span>
              <button type="button" onClick={doUndo} disabled={!history.length || busy}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border/40 px-2.5 py-1 font-bold text-foreground transition hover:bg-muted/40 disabled:opacity-40">
                <Undo2 className="h-3.5 w-3.5" />{isGerman ? 'Rückgängig' : 'Undo'}{history.length ? ` (${history.length})` : ''}
              </button>
              <FieldHelp text={isGerman ? "Macht die letzte Änderung an der Planung rückgängig. Die Zahl zeigt, wie viele Schritte möglich sind." : "Undoes the last change to the plan. The number shows how many steps are possible."} />
            </div>
            {selA && !selB ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">{cellLabel(selA)} · {codeOf(selA) || (isGerman ? 'frei' : 'free')}</span>
                <select value="" disabled={busy} onChange={(event) => { if (event.target.value !== '') doSet(event.target.value === '__clear__' ? '' : event.target.value); }}
                  className="rounded border border-border/40 bg-background px-2 py-1 text-xs text-foreground disabled:opacity-50">
                  <option value="">{isGerman ? 'Schicht setzen …' : 'Set shift …'}</option>
                  {shiftOptions.filter((code) => code).map((code) => <option key={code} value={code}>{code}</option>)}
                  <option value="__clear__">{isGerman ? '– (Schicht entfernen)' : '– (remove shift)'}</option>
                </select>
                <FieldHelp text={isGerman ? "Setzt die gewählte Schicht in die markierte Zelle. „Schicht entfernen“ leert die Zelle wieder." : "Sets the chosen shift in the selected cell. 'Remove shift' empties the cell again."} />
                {onColoChange && (codeOf(selA) || getColoMark(coloMarks, selA.employeeName, `${draft.month}-${String(selA.day).padStart(2, '0')}`)) ? (
                  <><button type="button" disabled={busy}
                    onClick={() => { const cell = selA; const marked = Boolean(getColoMark(coloMarks, cell.employeeName, `${draft.month}-${String(cell.day).padStart(2, '0')}`)); void runEdit(async () => { await onColoChange(cell.employeeName, cell.day, !marked); resetSelection(); }); }}
                    className="rounded border border-cyan-400/40 px-2 py-1 font-bold text-cyan-200 hover:bg-cyan-500/10 disabled:opacity-50">
                    {isGerman ? 'Colo umschalten' : 'Toggle Colo'}
                  </button><FieldHelp text={isGerman ? "Schaltet die Colo-Markierung für diese Zelle ein oder aus." : "Turns the Colo mark for this cell on or off."} /></>
                ) : null}
                <button type="button" onClick={resetSelection} className="rounded border border-border/40 px-2 py-1 text-muted-foreground hover:bg-muted/40">{isGerman ? 'Abbrechen' : 'Cancel'}</button>
                <FieldHelp text={isGerman ? "Bricht die Auswahl ab, ohne etwas zu ändern." : "Cancels the selection without changing anything."} />
              </div>
            ) : null}
            {selA && selB ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">{cellLabel(selA)} · {codeOf(selA) || '–'}</span>
                <ArrowLeftRight className="h-4 w-4 text-blue-300" />
                <span className="font-semibold text-foreground">{cellLabel(selB)} · {codeOf(selB) || '–'}</span>
                <button type="button" onClick={doSwap} disabled={busy || !onSwap}
                  className="rounded bg-blue-600 px-3 py-1 font-bold text-white hover:bg-blue-500 disabled:opacity-50">{busy ? '…' : (isGerman ? 'Tauschen' : 'Swap')}</button>
                <FieldHelp text={isGerman ? "Tauscht die Schichten der beiden markierten Zellen. Die Änderung wird gespeichert." : "Swaps the shifts of the two selected cells. The change is saved."} />
                <button type="button" onClick={resetSelection} className="rounded border border-border/40 px-2 py-1 text-muted-foreground hover:bg-muted/40">{isGerman ? 'Abbrechen' : 'Cancel'}</button>
                <FieldHelp text={isGerman ? "Bricht die Auswahl ab, ohne etwas zu ändern." : "Cancels the selection without changing anything."} />
              </div>
            ) : null}
            {editError ? <div className="rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-red-300">{editError}</div> : null}
            {issues.length > 0 ? (
              <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-amber-200">
                <div className="mb-1 flex items-center gap-2 font-bold">
                  <AlertTriangle className="h-3.5 w-3.5" />{isGerman ? 'Hinweise zur letzten Änderung (nur Warnung, Änderung ist gespeichert)' : 'Hints for the last change (warning only, the change is saved)'}
                  <button type="button" onClick={() => setTouched([])} className="ml-auto text-[10px] font-normal underline">{isGerman ? 'ausblenden' : 'hide'}</button>
                  <FieldHelp text={isGerman ? "Blendet die Hinweise zur letzten Änderung aus." : "Hides the hints about the last change."} />
                </div>
                <ul className="list-disc space-y-0.5 pl-5">
                  {issues.map((entry, index) => <li key={`${entry.cell.employeeName}-${entry.cell.day}-${index}`}>{cellLabel(entry.cell)}: {entry.text}</li>)}
                </ul>
              </div>
            ) : null}
          </div>
          <ShiftplanTable
            schedule={filteredSchedule}
            daysInMonth={numDays}
            year={year}
            monthIndex1={mon}
            holidays={holidayMap}
            warnings={[]}
            isEditMode
            selectedCells={selectedKeys}
            onCellClick={(employeeName, day) => handleEditClick(employeeName, day)}
            employeeHours={employeeHours}
            absences={draft.absences || []}
            employeeBadges={employeeBadges}
            coloMarks={coloMarks}
            overflowMarks={overflowMarks}
            manualMarks={manualMarks}
          />
        </div>      ) : (
        <ShiftplanTable
          schedule={filteredSchedule}
          daysInMonth={numDays}
          year={year}
          monthIndex1={mon}
          holidays={holidayMap}
          warnings={[]}
          selectedCells={new Set<string>()}
          employeeHours={employeeHours}
          absences={draft.absences || []}
          employeeBadges={employeeBadges}
          coloMarks={coloMarks}
          overflowMarks={overflowMarks}
          manualMarks={manualMarks}
        />
      )}

    </div>
  );
}

function ConflictsView({ conflicts }: { conflicts: any[] }) {
  const { language, t } = useLanguage();
  const isGerman = language === 'de';
  const severityColor: Record<string, string> = {
    critical: 'border-red-500/30 bg-red-500/10 text-red-400',
    warning: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    relevant: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
    hint: 'border-blue-500/30 bg-blue-500/10 text-blue-400',
  };

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-400" />
        {t('sc.conflictCenter')}
      </h3>
      {conflicts.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-green-400 bg-green-500/10 border border-green-500/20 rounded-lg px-4 py-3">
          <CheckCircle2 className="w-4 h-4" />
          {t('sc.noConflicts')}
        </div>
      ) : (
        <div className="space-y-2">
          {conflicts.map((c, i) => (
            <div key={i} className={`rounded-lg border px-4 py-3 text-xs ${severityColor[c.severity] || severityColor.hint}`}>
              <div className="flex items-center gap-3">
                <span className="font-bold uppercase text-[10px] tracking-wider">{getSeverityLabel(c.severity, t)}</span>
                <span className="font-medium">{c.message}</span>
              </div>
              {Array.isArray(c.suggestions) && c.suggestions.length > 0 && (
                <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {c.suggestions.map((suggestion: any) => (
                    <div key={`${c.date}-${c.shift}-${suggestion.employee}`} className="rounded-lg border border-white/10 bg-background/45 px-3 py-2 text-foreground">
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span>{suggestion.employee}</span>
                        {suggestion.weekendException && (
                          <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[9px] uppercase tracking-wider text-amber-300">
                            {isGerman ? 'Wochenend-Ausnahme' : 'Weekend exception'}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        {isGerman ? 'Vorschlag für' : 'Suggested for'} {suggestion.shiftCode || c.shift}
                        {Array.isArray(suggestion.coverageDays) ? ` · ${isGerman ? 'Tage' : 'days'} ${suggestion.coverageDays.join(', ')}` : ''}
                      </div>
                      <div className="mt-1 text-[10px] text-muted-foreground">{(suggestion.reasons || []).join(' · ')}</div>
                    </div>
                  ))}
                </div>
              )}
              {c.type === 'understaffed' && (!Array.isArray(c.suggestions) || c.suggestions.length === 0) && (
                <div className="mt-2 text-[10px] font-medium opacity-80">
                  {isGerman ? 'Kein konfliktfreier Ersatz verfügbar. Der Plan wurde trotzdem erstellt.' : 'No conflict-free replacement is available. The draft was still created.'}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ExplanationsView({ explanations }: { explanations: Record<string, any> }) {
  const { language, t } = useLanguage();
  const isGerman = language === 'de';
  const entries = Object.values(explanations);
  const [expanded, setExpanded] = useState<string | null>(null);

  // Group by employee
  const byEmployee: Record<string, any[]> = {};
  for (const e of entries) {
    if (!byEmployee[e.employee]) byEmployee[e.employee] = [];
    byEmployee[e.employee].push(e);
  }
  const empNames = Object.keys(byEmployee).sort();

  // Categorize a reason string
  const categorizeReason = (reason: string): 'positive' | 'negative' | 'neutral' | 'info' => {
    if (/Regelverstoß|verboten|Limit erreicht|nicht im.*Pool|Feste Schichtvorgabe: nur|fachlich besser|unerwünscht|gesperrt|vermeid|Über Sollzeit|Mehr Stunden/i.test(reason)) return 'negative';
    if (/bevorzugt|Fairness: Weniger|Sollzeit offen|Skill-Match|Pool \(|Schichtvorgabe erfüllt/i.test(reason)) return 'positive';
    if (/Planungsbewertung|Rang \d/i.test(reason)) return 'info';
    return 'neutral';
  };

  const reasonStyle: Record<string, string> = {
    positive: 'bg-green-500/10 border-green-500/20 text-green-300',
    negative: 'bg-red-500/10 border-red-500/20 text-red-300',
    neutral: 'bg-blue-500/10 border-blue-500/15 text-blue-300',
    info: 'bg-purple-500/10 border-purple-500/20 text-purple-300',
  };

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
        <Info className="w-4 h-4 text-blue-400" />
        {t('sc.explanationsPerAssignment')}
      </h3>

      {/* Legend explaining the scoring system */}
      <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3 text-xs text-muted-foreground space-y-1.5">
        <p className="font-semibold text-cyan-300 text-[11px]">
          {isGerman ? '📊 So liest du die Begründungen:' : '📊 How to read the explanations:'}
        </p>
        <p>
          {isGerman
            ? 'Jeder Mitarbeiter startet mit einem Basiswert von 1000 Punkten. Positive Faktoren (z. B. Skills, Wünsche, Fairness) erhöhen den Wert, negative Faktoren (z. B. Überlast, Regelverstöße) senken ihn. Der Mitarbeiter mit dem höchsten Endwert erhält die Schicht.'
            : 'Each employee starts with a base score of 1000 points. Positive factors (e.g. skills, wishes, fairness) increase it, negative factors (e.g. overload, rule violations) decrease it. The employee with the highest final score gets the shift.'}
        </p>
        <div className="flex flex-wrap gap-2 mt-1.5">
          <span className={`px-2 py-0.5 rounded border text-[10px] ${reasonStyle.positive}`}>{isGerman ? '✓ Positiver Faktor' : '✓ Positive factor'}</span>
          <span className={`px-2 py-0.5 rounded border text-[10px] ${reasonStyle.negative}`}>{isGerman ? '✗ Negativer Faktor' : '✗ Negative factor'}</span>
          <span className={`px-2 py-0.5 rounded border text-[10px] ${reasonStyle.neutral}`}>{isGerman ? '○ Neutraler Kontext' : '○ Neutral context'}</span>
          <span className={`px-2 py-0.5 rounded border text-[10px] ${reasonStyle.info}`}>{isGerman ? '★ Gesamtergebnis' : '★ Final result'}</span>
        </div>
      </div>

      {empNames.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-6">{t('sc.noExplanations')}</p>
      ) : (
        <div className="space-y-2">
          {empNames.map(emp => {
            const empEntries = byEmployee[emp];
            const assignedCount = empEntries.filter(e => e.code).length;
            const totalScore = empEntries.reduce((sum, e) => sum + (e.score || 0), 0);
            return (
              <div key={emp} className="rounded-lg border border-border/20 overflow-hidden">
                <button
                  onClick={() => setExpanded(expanded === emp ? null : emp)}
                  className="flex items-center justify-between w-full px-4 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground hover:bg-blue-500/5 transition"
                >
                  <span className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-blue-400" />
                    {emp}
                    <span className="text-xs text-muted-foreground">({assignedCount} {t('sc.shifts')})</span>
                  </span>
                  <div className="flex items-center gap-3">
                    {totalScore > 0 && (
                      <span className="text-[10px] font-mono text-purple-300 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded">
                        Σ {totalScore.toLocaleString()} {isGerman ? 'Punkte' : 'pts'}
                      </span>
                    )}
                    {expanded === emp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>
                {expanded === emp && (
                  <div className="px-4 pb-3 space-y-1.5">
                    {empEntries.sort((a: any, b: any) => a.day - b.day).map((e: any) => (
                      <div key={e.day} className="py-2 border-t border-border/10">
                        <div className="flex items-center gap-3 text-xs mb-1.5">
                          <span className="font-medium text-muted-foreground min-w-12.5">{t('sc.day')} {e.day}</span>
                          <span className={`font-bold min-w-7.5 ${e.code ? 'text-blue-400' : 'text-zinc-500'}`}>
                            {e.code || '–'}
                          </span>
                          {e.score != null && e.code && (
                            <span className="text-[10px] font-mono text-purple-300 bg-purple-500/10 border border-purple-500/20 px-1.5 py-0.5 rounded">
                              {e.score.toLocaleString()} {isGerman ? 'Pkt' : 'pts'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1 ml-12.5 pl-3">
                          {(e.reasons || []).map((r: string, ri: number) => {
                            const cat = categorizeReason(r);
                            return (
                              <span key={ri} className={`px-2 py-0.5 rounded border text-[11px] ${reasonStyle[cat]}`}>
                                {r}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FairnessView({ fairness }: { fairness: Record<string, any> }) {
  const { language, t } = useLanguage();
  const isGerman = language === 'de';
  const entries = Object.entries(fairness).map(([name, data]) => ({ name, ...data }));
  if (entries.length === 0) {
    return (
      <div className="text-center py-6 text-muted-foreground text-xs">
        {t('sc.noFairnessData')}
      </div>
    );
  }

  // Average values
  const avg = (field: string) => {
    const vals = entries.map(e => e[field] || 0);
    return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '0';
  };

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
        <BarChart3 className="w-4 h-4 text-blue-400" />
        {t('sc.fairnessOverview')}
      </h3>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-lg border border-purple-500/20 bg-purple-500/5 p-3 text-center">
          <div className="text-lg font-bold text-purple-400">{avg('nights')}</div>
          <div className="text-[10px] text-muted-foreground">∅ {t('sc.nights')}</div>
        </div>
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-center">
          <div className="text-lg font-bold text-amber-400">{avg('weekends')}</div>
          <div className="text-[10px] text-muted-foreground">∅ {t('sc.weekends')}</div>
        </div>
        <div className="rounded-lg border border-blue-500/20 bg-blue-500/5 p-3 text-center">
          <div className="text-lg font-bold text-blue-400">{avg('earlyCount')}</div>
          <div className="text-[10px] text-muted-foreground">∅ {t('sc.earlyShifts')}</div>
        </div>
        <div className="rounded-lg border border-green-500/20 bg-green-500/5 p-3 text-center">
          <div className="text-lg font-bold text-green-400">{avg('total')}</div>
          <div className="text-[10px] text-muted-foreground">∅ {t('common.total')}</div>
        </div>
      </div>

      {/* Detail Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-muted-foreground border-b border-border/20">
              <th className="pb-2 pr-4 font-medium">{t('common.employee')}</th>
              <th className="pb-2 pr-4 font-medium text-center">{t('sc.nights')}</th>
              <th className="pb-2 pr-4 font-medium text-center">{t('sc.weekends')}</th>
              <th className="pb-2 pr-4 font-medium text-center">{t('sc.early')}</th>
              <th className="pb-2 pr-4 font-medium text-center">{t('sc.late')}</th>
              <th className="pb-2 pr-4 font-medium text-center">{t('common.total')}</th>
              <th className="pb-2 font-medium text-center">{t('sc.deviation')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/10">
            {entries.sort((a, b) => a.name.localeCompare(b.name)).map(e => {
              const totalAvg = parseFloat(avg('total'));
              const deviation = (e.total || 0) - totalAvg;
              return (
                <tr key={e.name} className="hover:bg-blue-500/5 transition">
                  <td className="py-2 pr-4 font-medium text-foreground">{e.name}</td>
                  <td className="py-2 pr-4 text-center text-purple-400">{e.nights || 0}</td>
                  <td className="py-2 pr-4 text-center text-amber-400">{e.weekends || 0}</td>
                  <td className="py-2 pr-4 text-center text-blue-400">{e.earlyCount || 0}</td>
                  <td className="py-2 pr-4 text-center text-orange-400">{e.lateCount || 0}</td>
                  <td className="py-2 pr-4 text-center font-bold text-foreground">{e.total || 0}</td>
                  <td className="py-2 text-center">
                    <span className={`font-medium ${Math.abs(deviation) > 2 ? 'text-red-400' : Math.abs(deviation) > 1 ? 'text-amber-400' : 'text-green-400'}`}>
                      {deviation > 0 ? '+' : ''}{deviation.toFixed(1)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PlanningBasisView({ basis, loading, onReload, manualOnly = false }: { basis: any; loading: boolean; onReload: () => void; manualOnly?: boolean }) {
  const { language, t } = useLanguage();
  const locale = getLanguageLocale(language);
  const isGerman = language === 'de';
  const manualEmployeeNameSet = useMemo(
    () => new Set((basis?.manualEmployees || []).map((entry: any) => String(entry.employee_name || '').trim()).filter(Boolean)),
    [basis]
  );
  const visibleEmployees = useMemo(
    () => (basis?.employees || []).filter((employee: string) => !manualOnly || manualEmployeeNameSet.has(employee)),
    [basis, manualEmployeeNameSet, manualOnly]
  );
  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="w-5 h-5 rounded-full border-2 border-blue-400 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!basis) {
    return (
      <div className="text-center py-6 text-muted-foreground text-xs">
        <button onClick={onReload} className="text-blue-400 underline">{t('sc.loadPlanningBasis')}</button>
        <FieldHelp text={isGerman ? "Lädt die Planungsbasis für diesen Monat, also die Mitarbeiter- und Schichtdaten, auf denen der Plan aufbaut." : "Loads the planning basis for this month, meaning the employee and shift data the plan is built on."} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
          <List className="w-4 h-4 text-blue-400" />
          {t('sc.planningBasisFor')} {monthLabel(basis.month, locale)}
        </h3>
        <div className="flex items-center gap-3">
          {manualOnly && (
            <span className="inline-flex items-center rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">
              {isGerman ? 'Nur manuelle Mitarbeiter' : 'Manual employees only'}
            </span>
          )}
          <button onClick={onReload} className="text-xs text-blue-400 underline">{t('common.refresh')}</button>
          <FieldHelp text={isGerman ? "Lädt die Planungsbasis neu, damit Änderungen sichtbar werden." : "Reloads the planning basis so changes become visible."} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="rounded-lg border border-border/20 p-4">
          <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-blue-400" /> {manualOnly ? (isGerman ? 'Gefilterte Mitarbeiter' : 'Filtered employees') : t('sc.employees')} ({visibleEmployees.length || 0})
          </h4>
          <div className="text-xs text-muted-foreground max-h-32 overflow-y-auto space-y-0.5">
            {visibleEmployees.map((e: string) => <div key={e}>{e}</div>)}
            {visibleEmployees.length === 0 && <div>{manualOnly ? (isGerman ? 'Keine manuellen Mitarbeiter in der Planungsbasis' : 'No manual employees in the planning basis') : '–'}</div>}
          </div>
        </div>

        <div className="rounded-lg border border-amber-500/20 p-4">
          <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-amber-300" /> {isGerman ? 'Manuelle Mitarbeiter' : 'Manual employees'} ({basis.manualEmployees?.length || 0})
          </h4>
          <div className="text-xs text-muted-foreground max-h-32 overflow-y-auto space-y-0.5">
            {(basis.manualEmployees || []).map((entry: any, index: number) => (
              <div key={`${entry.employee_name}-${index}`}>{entry.employee_name}</div>
            ))}
            {(basis.manualEmployees || []).length === 0 && <div>{isGerman ? 'Keine manuellen Mitarbeiter' : 'No manual employees'}</div>}
          </div>
        </div>

        <div className="rounded-lg border border-border/20 p-4">
          <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-amber-400" /> {t('sc.absences')} ({basis.absences?.length || 0})
          </h4>
          <div className="text-xs text-muted-foreground max-h-32 overflow-y-auto space-y-0.5">
            {(basis.absences || []).map((a: any, i: number) => (
              <div key={i}>{a.employee_name}: {a.type} ({new Date(a.start_date).toLocaleDateString(locale, { timeZone: 'Europe/Berlin' })} – {new Date(a.end_date).toLocaleDateString(locale, { timeZone: 'Europe/Berlin' })})</div>
            ))}
            {(basis.absences || []).length === 0 && <div>{t('sc.noAbsences')}</div>}
          </div>
        </div>

        <div className="rounded-lg border border-border/20 p-4">
          <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
            {t('sc.skills')} ({basis.skills?.length || 0})
          </h4>
          <div className="text-xs text-muted-foreground max-h-32 overflow-y-auto space-y-0.5">
            {(basis.skills || []).map((s: any, i: number) => (
              <div key={i}>{s.employee_name}: SH={s.can_sh ? '✓' : '✗'} TT={s.can_tt ? '✓' : '✗'} CC={s.can_cc ? '✓' : '✗'}</div>
            ))}
          </div>
        </div>

      </div>

      <p className="text-xs text-muted-foreground">
        {isGerman ? 'Regeln, Ausschlüsse und Mindestbesetzung pflegst du unter Admin-Einstellungen → Schichtplanung.' : 'Rules, exclusions and minimum staffing are maintained under Admin settings → Shift planning.'}
      </p>
    </div>
  );
}
