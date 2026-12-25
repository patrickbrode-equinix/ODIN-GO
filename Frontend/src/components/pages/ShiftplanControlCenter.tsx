/* ================================================ */
/* Shiftplan Control Center – Schichtplaner          */
/* Draft generation, review, activation             */
/* ================================================ */
import { readablePlanText } from "../../utils/planText";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarClock, CheckCircle2, Eye, FileSpreadsheet, FolderOpen, Info, RefreshCw, Sparkles, Trash2, UserPlus, X } from 'lucide-react';
import { api } from '../../api/api';
import type { Absence } from '../../api/absences';
import { PLANNING_YEARS, type PlanningDraftGroup } from '../../api/planningPeriods';
import { useAuth } from '../../context/AuthContext';
import { useLanguage, getLanguageLocale } from '../../context/LanguageContext';
import { getPlanningMonth, usePlanningDateStore } from '../../store/planningDateStore';
import { OpsButton, OpsDialog, OpsEmpty, OpsField, OpsIntro, OpsMore, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch } from '../operations/OpsKit';
import { useQuestion } from '../operations/OpsConfirm';
import type { Tone } from '../operations/opsModel';
import { DraftEditor } from '../drafts/DraftEditor';
import { DraftExplanation } from '../drafts/DraftExplanation';
import { DraftProgress } from '../drafts/DraftProgress';
import { DraftStatistics } from '../drafts/DraftStatistics';
import { downloadExcel, excelReasonOf, reasonOf } from '../drafts/draftsApi';
import { PlanEvaluationView } from '../planning/PlanEvaluationView';
import { PlanSummaryReport, type PlanSummary } from '../planning/PlanSummaryReport';
import { CostControlPanel, type CostControlData } from '../shiftplan/CostControlPanel';
import '../../styles/drafts.css';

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

type TabKey = 'draft' | 'evaluation' | 'conflicts' | 'explanations' | 'basis';

/* ------------------------------------------------ */
/* HELPERS                                          */
/* ------------------------------------------------ */

function formatDT(iso: string | null, locale: string) {
  if (!iso) return '–';
  return new Date(iso).toLocaleString(locale, { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const ALL_MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const monthId = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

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
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { language, t } = useLanguage();
  const locale = getLanguageLocale(language);
  const isGerman = language === 'de';
  const g = (de: string, en: string) => (isGerman ? de : en);
  const { ask, question } = useQuestion(isGerman);
  const statusLabels = getStatusLabels(t);
  const [tab, setTab] = useState<TabKey>('draft');
  // The month travels along from the other planning views; the generator only offers the open planning years.
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const shared = getPlanningMonth();
    return PLANNING_YEARS.includes(shared.year) ? monthId(shared.year, shared.month) : `${PLANNING_YEARS[0]}-01`;
  });
  // Months that already have a valid plan: the generator continues after them.
  const [plannedMonths, setPlannedMonths] = useState<string[]>([]);
  const [onlyOpenMonths, setOnlyOpenMonths] = useState(true);
  const loadPlannedMonths = useCallback(async (moveOn: boolean) => {
    try {
      const { data } = await api.get('/shiftplan-control/planning-continuation');
      const months: string[] = data.planned || [];
      setPlannedMonths(months);
      if (moveOn && data.next) setSelectedMonth((current) => (months.includes(current) ? data.next : current));
    } catch { /* only a help for the choice of the month */ }
  }, []);
  useEffect(() => { void loadPlannedMonths(true); }, [loadPlannedMonths]);
  const setSharedPlanningMonth = usePlanningDateStore((state) => state.setMonth);
  useEffect(() => { setSharedPlanningMonth(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5))); }, [selectedMonth, setSharedPlanningMonth]);
  const [draftGroups, setDraftGroups] = useState<PlanningDraftGroup<DraftSummary>[]>([]);
  const [activeDraft, setActiveDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [planningMode, setPlanningMode] = useState<'month' | 'quarter' | 'year' | 'custom'>('month');
  const [selectedCustomMonths, setSelectedCustomMonths] = useState<number[]>([]);
  const [genTitle, setGenTitle] = useState('');
  const [genDescription, setGenDescription] = useState('');
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  const [genResult, setGenResult] = useState<{ single: boolean; count: number; expected: number } | null>(null);
  // A message appears in the step it belongs to, so nobody has to look for it at the top of the page.
  const [failure, setFailure] = useState<{ step: 1 | 2; text: string } | null>(null);
  const [done, setDone] = useState('');
  const [genReports, setGenReports] = useState<Array<{ month: string; draftId: number | null; summary: PlanSummary }>>([]);
  const [keepManual, setKeepManual] = useState(false);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [working, setWorking] = useState<'' | 'status' | 'activate' | 'excel' | 'meta' | 'delete'>('');
  // Unsolved mandatory requirements reported by the server when the plan was to be activated.
  const [unsolvedOnActivate, setUnsolvedOnActivate] = useState<string[] | null>(null);
  const [planningBasis, setPlanningBasis] = useState<any>(null);
  const [basisFailed, setBasisFailed] = useState(false);
  const [manualSummary, setManualSummary] = useState<Record<string, ManualEmployeeMonthSummary>>({});
  const [newPerson, setNewPerson] = useState('');
  const [personNote, setPersonNote] = useState('');
  const [peopleSaving, setPeopleSaving] = useState(false);
  const [showManualEmployeesOnly, setShowManualEmployeesOnly] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const stepTwo = useRef<HTMLElement>(null);
  const goToStepTwo = () => window.requestAnimationFrame(() => stepTwo.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  const fail = (step: 1 | 2, error: any, fallback: string) => { setDone(''); setFailure({ step, text: reasonOf(error, fallback, isGerman) }); };

  /* the chosen period */
  const planningYear = Number(selectedMonth.slice(0, 4));
  const monthNumber = Number(selectedMonth.slice(5));
  const selectedQuarter = Math.ceil(monthNumber / 3);
  const periodMonths = planningMode === 'month' ? [monthNumber] : planningMode === 'quarter' ? [1, 2, 3].map((offset) => (selectedQuarter - 1) * 3 + offset) : planningMode === 'year' ? ALL_MONTHS : selectedCustomMonths;
  const isPlanned = (month: number) => plannedMonths.includes(monthId(planningYear, month));
  // Quarter or year of which some months are already valid: only the open ones are planned (unless switched off).
  const openMonths = periodMonths.filter((month) => !isPlanned(month));
  const partlyPlanned = (planningMode === 'quarter' || planningMode === 'year') && openMonths.length > 0 && openMonths.length < periodMonths.length;
  const continuing = partlyPlanned && onlyOpenMonths;
  const targets = continuing ? openMonths : periodMonths;
  const targetMonths = targets.map((month) => monthId(planningYear, month));
  const shortMonth = (month: number) => new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(planningYear, month - 1, 1));
  const listed = (months: number[]) => { const names = months.map(shortMonth); return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${g('und', 'and')} ${names[names.length - 1]}`; };
  const periodName = continuing || planningMode === 'custom'
    ? `${targets.length > 3 ? `${targets.length} ${g('Monate', 'months')}` : listed(targets)} ${planningYear}`
    : planningMode === 'month' ? monthLabel(selectedMonth, locale)
      : planningMode === 'quarter' ? `${g('Quartal', 'Quarter')} ${selectedQuarter} ${planningYear}`
        : `${g('das ganze Jahr', 'the whole year')} ${planningYear}`;
  const nothingChosen = targets.length === 0;

  const loadDrafts = useCallback(async () => {
    try {
      const grouped = await api.get(`/shiftplan-control/drafts?grouped=true&year=${planningYear}`);
      setDraftGroups(grouped.data.groups || []);
    } catch (error) { setFailure({ step: 2, text: reasonOf(error, isGerman ? 'Die Entwürfe konnten nicht geladen werden.' : 'The drafts could not be loaded.', isGerman) }); }
  }, [isGerman, planningYear]);

  const loadDraft = useCallback(async (id: number) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/shiftplan-control/drafts/${id}`);
      setActiveDraft(data.draft);
      setDraftTitle(data.draft?.title || '');
      setDraftDescription(data.draft?.description || '');
    } catch (error) { setFailure({ step: 2, text: reasonOf(error, isGerman ? 'Der Entwurf konnte nicht geladen werden.' : 'The draft could not be loaded.', isGerman) }); }
    finally { setLoading(false); }
  }, [isGerman]);

  const loadManualSummary = useCallback(async () => {
    try {
      const { data } = await api.get(`/shiftplan-control/manual-employees/summary?year=${planningYear}`);
      setManualSummary(Object.fromEntries((Array.isArray(data?.months) ? data.months : []).map((entry: ManualEmployeeMonthSummary) => [entry.month, entry])));
    } catch (error) { setFailure({ step: 1, text: reasonOf(error, isGerman ? 'Die zusätzlichen Personen konnten nicht geladen werden.' : 'The additional people could not be loaded.', isGerman) }); }
  }, [isGerman, planningYear]);

  // The basis belongs to the month of the opened draft, not to the month chosen for the next plan.
  const basisMonth = activeDraft?.month;
  const loadBasis = useCallback(async () => {
    if (!basisMonth) return;
    setPlanningBasis(null);
    setBasisFailed(false);
    try { setPlanningBasis((await api.get(`/shiftplan-control/planning-basis?month=${basisMonth}`)).data.basis); }
    catch { setBasisFailed(true); }
  }, [basisMonth]);

  useEffect(() => { void loadDrafts(); }, [loadDrafts]);
  useEffect(() => { void loadManualSummary(); }, [loadManualSummary]);
  useEffect(() => { if (tab === 'basis') void loadBasis(); }, [tab, loadBasis]);
  useEffect(() => { setPersonNote(''); setConfirmGenerate(false); }, [selectedMonth, planningMode, selectedCustomMonths]);
  // Link from the drafts page ("Prüfen und aktivieren") opens exactly that draft.
  const linkedDraft = Number(new URLSearchParams(location.search).get('draft')) || 0;
  useEffect(() => { if (linkedDraft) { setTab('draft'); void loadDraft(linkedDraft).then(goToStepTwo); } }, [linkedDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  const openDraft = (id: number) => { setDone(''); setFailure(null); if (tab === 'conflicts') setTab('draft'); void loadDraft(id).then(goToStepTwo); };

  const runGenerate = async () => {
    setConfirmGenerate(false);
    setGenerating(true);
    setFailure(null);
    setDone('');
    setGenResult(null);
    setGenReports([]);
    const meta = {
      ...(keepManual ? { keepManual: true } : {}),
      ...(genTitle.trim() ? { title: genTitle.trim() } : {}),
      ...(genDescription.trim() ? { description: genDescription.trim() } : {}),
    };
    try {
      if (planningMode === 'month') {
        const { data } = await api.post('/shiftplan-control/drafts/generate', { month: selectedMonth, ...meta });
        await loadDrafts();
        if (data.draft?.id) await loadDraft(data.draft.id);
        const summary = data.draft?.config_snapshot?.planReport?.summary;
        if (summary) setGenReports([{ month: selectedMonth, draftId: data.draft.id, summary }]);
        setGenResult({ single: true, count: 1, expected: 1 });
        setTab('draft');
      } else {
        const { data } = planningMode === 'custom' || continuing
          ? await api.post('/shiftplan-control/drafts/generate-months', { year: planningYear, months: targets, ...meta })
          : await api.post(`/shiftplan-control/drafts/generate-${planningMode}`, { year: planningYear, ...(planningMode === 'quarter' ? { quarter: selectedQuarter } : {}), ...meta });
        const generated: any[] = Array.isArray(data?.generated) ? data.generated : [];
        setGenReports(generated.filter((entry) => entry.summary).map((entry) => ({ month: entry.month, draftId: entry.draftId ?? null, summary: entry.summary })));
        setGenResult({ single: false, count: generated.length, expected: targets.length });
        await loadDrafts();
      }
      setGenTitle('');
      setGenDescription('');
    } catch (error) { fail(1, error, g('Der Plan konnte nicht erstellt werden.', 'The plan could not be created.')); }
    finally { setGenerating(false); }
  };

  const changeStatus = async (status: 'in_review' | 'approved') => {
    if (!activeDraft) return;
    setWorking('status');
    setFailure(null);
    try {
      await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/status`, { status });
      await loadDrafts();
      await loadDraft(activeDraft.id);
      setDone(status === 'approved' ? g('Freigegeben. Jetzt kannst du den Plan aktivieren.', 'Approved. You can activate the plan now.') : g('Der Plan ist zur Prüfung gegeben.', 'The plan was sent for review.'));
    } catch (error) { fail(2, error, g('Der Stand konnte nicht geändert werden.', 'The status could not be changed.')); }
    finally { setWorking(''); }
  };

  const saveDraftMetadata = async () => {
    if (!activeDraft) return;
    setWorking('meta');
    setFailure(null);
    try {
      const { data } = await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/metadata`, { title: draftTitle, description: draftDescription });
      setActiveDraft((prev) => (prev ? { ...prev, ...data.draft } : data.draft));
      await loadDrafts();
      setDone(g('Titel und Beschreibung sind gespeichert.', 'Title and description are saved.'));
    } catch (error) { fail(2, error, g('Titel und Beschreibung konnten nicht gespeichert werden.', 'Title and description could not be saved.')); }
    finally { setWorking(''); }
  };

  const closeActivation = () => { setConfirmActivate(false); setUnsolvedOnActivate(null); };
  const activate = async () => {
    if (!activeDraft) return;
    setWorking('activate');
    try {
      await api.post(`/shiftplan-control/drafts/${activeDraft.id}/activate`, unsolvedOnActivate ? { acceptUnsolved: true } : {});
      closeActivation();
      setFailure(null);
      await loadDrafts();
      await loadDraft(activeDraft.id);
      void loadPlannedMonths(false);
      setDone(g(`Der Plan für ${monthLabel(activeDraft.month, locale)} gilt jetzt. Alle sehen ihn im Dienstplan.`, `The plan for ${monthLabel(activeDraft.month, locale)} is valid now. Everybody sees it in the shift plan.`));
    } catch (error: any) {
      if (error?.response?.data?.code === 'UNSOLVED_REQUIREMENTS') { setUnsolvedOnActivate(error.response.data.unsolved || []); return; }
      closeActivation();
      fail(2, error, g('Der Plan konnte nicht aktiviert werden.', 'The plan could not be activated.'));
    } finally { setWorking(''); }
  };

  const exportExcel = async () => {
    if (!activeDraft) return;
    setWorking('excel');
    setFailure(null);
    try { await downloadExcel(activeDraft, 'team'); }
    catch (error) { setFailure({ step: 2, text: await excelReasonOf(error, g('Die Excel-Datei konnte nicht erstellt werden.', 'The Excel file could not be created.'), isGerman) }); }
    finally { setWorking(''); }
  };

  const removeDraft = async () => {
    if (!activeDraft) return;
    const name = `${monthLabel(activeDraft.month, locale)}, ${g('Fassung', 'version')} ${activeDraft.version}`;
    if (!(await ask({ title: g('Entwurf löschen?', 'Delete the draft?'), text: g(`${name} wird mit allen Änderungen und Kommentaren gelöscht. Das lässt sich nicht rückgängig machen. Der gültige Schichtplan bleibt, wie er ist.`, `${name} is deleted with all changes and comments. This cannot be undone. The valid shift plan stays as it is.`), yes: g('Entwurf löschen', 'Delete draft'), no: g('Behalten', 'Keep'), danger: true }))) return;
    setWorking('delete');
    setFailure(null);
    try {
      await api.delete(`/shiftplan-control/drafts/${activeDraft.id}`);
      const gone = activeDraft.id;
      setActiveDraft(null);
      setGenResult(null);
      setGenReports((list) => list.filter((report) => report.draftId !== gone));
      setDone(g(`Gelöscht: ${name}.`, `Deleted: ${name}.`));
      await loadDrafts();
    } catch (error) { fail(2, error, g('Der Entwurf konnte nicht gelöscht werden.', 'The draft could not be deleted.')); }
    finally { setWorking(''); }
  };

  /* additional people: entered for every month of the chosen period at once */
  const extraPeople = new Map<string, string[]>();
  for (const month of targetMonths) for (const name of manualSummary[month]?.employee_names || []) extraPeople.set(name, [...(extraPeople.get(name) || []), month]);
  const refreshPeople = async (months: string[]) => {
    await loadManualSummary();
    if (activeDraft && months.includes(activeDraft.month)) await loadDraft(activeDraft.id);
  };
  const addPerson = async () => {
    const name = newPerson.trim().replace(/\s+/g, ' ');
    if (!name || peopleSaving || nothingChosen) return;
    setPeopleSaving(true);
    setFailure(null);
    setPersonNote('');
    const results = await Promise.allSettled(targetMonths.map((month) => api.post('/shiftplan-control/manual-employees', { month, employeeName: name })));
    const refused = results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
    // 409: the person is already in the plan of that month, which is what was wanted.
    const broken = refused.find((reason) => reason?.response?.status !== 409);
    if (broken) fail(1, broken, g(`„${name}“ konnte nicht hinzugefügt werden.`, `“${name}” could not be added.`));
    else {
      setNewPerson('');
      if (refused.length === targetMonths.length) setPersonNote(g(`„${name}“ ist für ${periodName} schon dabei.`, `“${name}” is already included for ${periodName}.`));
    }
    await refreshPeople(targetMonths);
    setPeopleSaving(false);
  };
  const removePerson = async (name: string, months: string[]) => {
    const where = months.length > 3 ? `${months.length} ${g('Monate', 'months')} ${planningYear}` : months.map((month) => monthLabel(month, locale)).join(', ');
    if (!(await ask({ title: g(`„${name}“ entfernen?`, `Remove “${name}”?`), text: g(`Die Person wird bei neuen Plänen nicht mehr eingeplant (${where}). Schichten, die für sie von Hand im gültigen Plan stehen, werden mit gelöscht. Vorhandene Entwürfe bleiben, wie sie sind.`, `The person is no longer included in new plans (${where}). Shifts entered by hand for them in the valid plan are deleted as well. Existing drafts stay as they are.`), yes: g('Entfernen', 'Remove'), danger: true }))) return;
    setPeopleSaving(true);
    setFailure(null);
    setPersonNote('');
    const results = await Promise.allSettled(months.map((month) => api.delete(`/shiftplan-control/manual-employees?month=${encodeURIComponent(month)}&employeeName=${encodeURIComponent(name)}`)));
    const broken = results.find((result): result is PromiseRejectedResult => result.status === 'rejected' && result.reason?.response?.status !== 404);
    if (broken) fail(1, broken.reason, g(`„${name}“ konnte nicht entfernt werden.`, `“${name}” could not be removed.`));
    await refreshPeople(months);
    setPeopleSaving(false);
  };

  const openableDrafts = draftGroups.flatMap((group) => group.drafts).sort((left, right) => left.month.localeCompare(right.month) || right.version - left.version);
  const monthsWithDraft = new Set(openableDrafts.map((draft) => draft.month));
  const pickMonth = (month: number) => {
    if (planningMode === 'custom') setSelectedCustomMonths((current) => (current.includes(month) ? current.filter((value) => value !== month) : [...current, month].sort((a, b) => a - b)));
    else setSelectedMonth(monthId(planningYear, month));
  };
  const nextStep = activeDraft ? ({
    draft: g('Sieh dir den Plan an und gib ihn dann frei.', 'Look at the plan, then approve it.'),
    in_review: g('Andere prüfen den Plan gerade mit. Gib ihn frei, sobald alles passt.', 'Others are reviewing the plan. Approve it once everything fits.'),
    approved: g('Der Plan ist freigegeben. Mit „Aktivieren“ wird er zum gültigen Schichtplan.', 'The plan is approved. "Activate" makes it the valid shift plan.'),
    activated: g('Dieser Plan gilt. Er ist für alle im Dienstplan zu sehen.', 'This plan is valid. Everybody sees it in the shift plan.'),
    failed: g('Die Erstellung ist fehlgeschlagen. Erstelle den Plan oben noch einmal.', 'Creating the plan failed. Please create it again above.'),
  } as Record<string, string>)[activeDraft.status] : '';

  const before = planningMode === 'month' && monthNumber > 1 ? monthId(planningYear, monthNumber - 1) : null;
  const gap = before && plannedMonths.length > 0 && !plannedMonths.includes(before) ? before : null;
  const again = targets.some(isPlanned);
  const addedInDraft = (activeDraft?.manual_employees || []).length;
  const failureOf = (step: 1 | 2) => (failure?.step === step ? <OpsNotice tone="critical" onRetry={() => setFailure(null)} retryLabel={g('Schließen', 'Close')}>{failure.text}</OpsNotice> : null);

  return (
    <div className="ops-page gen-page">
      <OpsIntro area="admin" icon={Sparkles} title={g('Plan erstellen', 'Create a plan')} text={g('In zwei Schritten zum neuen Schichtplan: Zeitraum wählen und Entwurf erstellen lassen, dann prüfen und aktivieren.', 'Two steps to the new shift plan: choose the period and have a draft created, then review and activate it.')}
        action={<OpsButton kind="plain" icon={FolderOpen} onClick={() => navigate(`/odin-go/drafts${location.search}`)}>{g('Alle Entwürfe', 'All drafts')}</OpsButton>} />

      <section className="ops-card ops-card-pad ops-stack gen-card" aria-label={g('Schritt 1', 'Step 1')}>
        <h2 className="gen-step"><b>1</b>{g('Für welchen Zeitraum?', 'For which period?')}</h2>
        <div className="ops-bar">
          <OpsSwitch label={g('Planungszeitraum', 'Planning period')} value={planningMode} onChange={(mode) => { if (!generating) setPlanningMode(mode); }} options={[{ id: 'month', label: g('Ein Monat', 'One month') }, { id: 'quarter', label: g('Quartal', 'Quarter') }, { id: 'year', label: g('Ganzes Jahr', 'Whole year') }, { id: 'custom', label: g('Mehrere Monate', 'Several months') }]} />
          {PLANNING_YEARS.length > 1 ? (
            <select className="ops-input is-small" value={planningYear} disabled={generating} onChange={(event) => setSelectedMonth(monthId(Number(event.target.value), monthNumber))} aria-label={g('Jahr', 'Year')}>
              {PLANNING_YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          ) : <b className="gen-year">{planningYear}</b>}
        </div>
        <div className="gen-grid" role="group" aria-label={g(`Monate ${planningYear}`, `Months of ${planningYear}`)}>
          {ALL_MONTHS.map((month) => {
            const state = isPlanned(month) ? 'valid' : monthsWithDraft.has(monthId(planningYear, month)) ? 'draft' : 'open';
            return (
              <button key={month} type="button" data-state={state} aria-pressed={targets.includes(month)} disabled={generating || planningMode === 'year'} onClick={() => pickMonth(month)}>
                <b>{shortMonth(month)}</b>
                <small><i aria-hidden="true" />{state === 'valid' ? g('Plan gilt', 'Plan is valid') : state === 'draft' ? g('Entwurf', 'Draft') : g('Noch offen', 'Still open')}</small>
              </button>
            );
          })}
        </div>
        {planningMode === 'custom' ? (
          <div className="ops-bar is-start">
            <OpsButton kind="quiet" disabled={generating} onClick={() => setSelectedCustomMonths(ALL_MONTHS)}>{g('Alle auswählen', 'Select all')}</OpsButton>
            <OpsButton kind="quiet" disabled={generating || nothingChosen} onClick={() => setSelectedCustomMonths([])}>{g('Auswahl aufheben', 'Clear')}</OpsButton>
          </div>
        ) : null}
        {partlyPlanned ? (
          <label className="gen-check"><input type="checkbox" checked={onlyOpenMonths} disabled={generating} onChange={(event) => setOnlyOpenMonths(event.target.checked)} />
            <span><b>{g('Nur die offenen Monate planen', 'Plan the open months only')}</b><small>{g('Monate, für die schon ein Plan gilt, bleiben, wie sie sind.', 'Months that already have a valid plan stay as they are.')}</small></span></label>
        ) : null}
        <p className="gen-note"><Info aria-hidden="true" /><span>
          {again ? g('Für einen dieser Monate gilt schon ein Plan. Er bleibt bestehen, bis du den neuen Entwurf aktivierst.', 'One of these months already has a valid plan. It stays until you activate the new draft.')
            : gap ? g(`Für ${monthLabel(gap, locale)} gilt noch kein Plan. ODIN GO schließt deshalb an den neuesten Entwurf dieses Monats an.`, `There is no valid plan for ${monthLabel(gap, locale)} yet. ODIN GO continues from the latest draft of that month.`)
              : g('ODIN GO schließt nahtlos an den Monat davor an und beachtet Regeln, Wünsche und Abwesenheiten.', 'ODIN GO continues seamlessly from the month before and considers rules, wishes and absences.')}
        </span></p>

        <OpsMore label={g('Weitere Angaben (freiwillig)', 'More details (optional)')}>
          <div className="ops-stack">
            <div className="ops-form">
              <OpsField label={g('Titel', 'Title')} hint={g('Damit du den Entwurf später leicht wiederfindest.', 'So you can find the draft easily later.')}><input className="ops-input" value={genTitle} maxLength={200} disabled={generating} onChange={(event) => setGenTitle(event.target.value)} /></OpsField>
              <OpsField label={g('Beschreibung', 'Description')} hint={g('Zum Beispiel: Urlaubszeit berücksichtigt.', 'For example: holiday season considered.')}><input className="ops-input" value={genDescription} maxLength={2000} disabled={generating} onChange={(event) => setGenDescription(event.target.value)} /></OpsField>
            </div>
            <label className="gen-check"><input type="checkbox" checked={keepManual} disabled={generating} onChange={(event) => setKeepManual(event.target.checked)} />
              <span><b>{g('Von Hand geänderte Schichten behalten', 'Keep shifts changed by hand')}</b><small>{g('Was im neuesten Entwurf des Monats von Hand geändert wurde, bleibt im neuen Plan genau so.', 'Whatever was changed by hand in the latest draft of the month stays exactly like that.')}</small></span></label>
            <div className="gen-extra">
              <h3>{nothingChosen ? g('Zusätzliche Personen', 'Additional people') : g(`Zusätzliche Personen für ${periodName}`, `Additional people for ${periodName}`)}</h3>
              <p className="ops-muted">{g('Personen, die nicht im Dienstplan stehen, aber mitgeplant werden sollen, zum Beispiel Aushilfen.', 'People who are not in the shift plan but should be included, for example temporary staff.')}</p>
              <div className="ops-bar is-start">
                <input className="ops-input is-name" value={newPerson} disabled={peopleSaving || nothingChosen} placeholder={g('Nachname, Vorname', 'Last name, first name')} aria-label={g('Name der zusätzlichen Person', 'Name of the additional person')} onChange={(event) => { setNewPerson(event.target.value); setPersonNote(''); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addPerson(); } }} />
                <OpsButton kind="plain" icon={UserPlus} busy={peopleSaving} disabled={nothingChosen || !newPerson.trim()} onClick={() => void addPerson()}>{g('Hinzufügen', 'Add')}</OpsButton>
              </div>
              {personNote ? <p className="ops-muted" role="status">{personNote}</p> : null}
              {extraPeople.size > 0 ? (
                <ul className="gen-people">{[...extraPeople].sort(([left], [right]) => left.localeCompare(right, 'de')).map(([name, months]) => (
                  <li key={name}><span>{name}{months.length < targetMonths.length ? <small> {g('nur', 'only')} {listed(months.map((month) => Number(month.slice(5))))}</small> : null}</span>
                    <button type="button" disabled={peopleSaving} onClick={() => void removePerson(name, months)} aria-label={`${g('Entfernen', 'Remove')}: ${name}`} title={g('Entfernen', 'Remove')}><X aria-hidden="true" /></button></li>
                ))}</ul>
              ) : null}
            </div>
          </div>
        </OpsMore>

        {failureOf(1)}
        {confirmGenerate ? (
          <div className="ops-notice tone-info gen-confirm" role="alertdialog" aria-label={g('Bestätigen', 'Confirm')}>
            <p>{g(`Der Plan umfasst ${targets.length} Monate, die aneinander anschließen. Das kann einige Minuten dauern.`, `The plan covers ${targets.length} connected months. This can take a few minutes.`)}{planningMode === 'custom' ? ` ${g('Monate dazwischen werden nicht geplant.', 'Months in between are not planned.')}` : ''}</p>
            <OpsButton onClick={() => void runGenerate()}>{g('Ja, jetzt erstellen', 'Yes, create now')}</OpsButton>
            <OpsButton kind="plain" onClick={() => setConfirmGenerate(false)}>{t('common.cancel')}</OpsButton>
          </div>
        ) : (
          <div className="ops-bar is-start">
            <OpsButton className="is-large" icon={Sparkles} busy={generating} disabled={nothingChosen} onClick={() => { if (targets.length > 1) setConfirmGenerate(true); else void runGenerate(); }}>
              {generating ? g('Der Plan wird erstellt …', 'The plan is being created …') : nothingChosen ? g('Wähle zuerst Monate aus', 'Choose months first') : g(`Plan für ${periodName} erstellen`, `Create the plan for ${periodName}`)}
            </OpsButton>
            {generating ? <span className="ops-muted" role="status">{g('ODIN GO gleicht Regeln, Wünsche und Fairness ab. Bitte lass die Seite so lange offen.', 'ODIN GO balances rules, wishes and fairness. Please keep this page open meanwhile.')}</span> : null}
          </div>
        )}

        {genResult ? (
          <OpsNotice tone={genResult.count < genResult.expected ? 'warning' : 'good'} onRetry={genResult.single ? goToStepTwo : undefined} retryLabel={g('Weiter zu Schritt 2', 'Go to step 2')}>
            {genResult.single ? g('Der Entwurf ist fertig. Prüfe ihn jetzt in Schritt 2.', 'The draft is ready. Review it now in step 2.') : g(`${genResult.count} von ${genResult.expected} Monaten sind fertig. Prüfe sie nacheinander.`, `${genResult.count} of ${genResult.expected} months are ready. Review them one after another.`)}
          </OpsNotice>
        ) : null}
        {genReports.length > 0 ? (
          <ul className="gen-results">{genReports.map((report) => {
            const { status, critical, openGoals } = report.summary;
            const notes = [critical.length ? `${critical.length} ${critical.length === 1 ? g('wichtiger Punkt', 'important point') : g('wichtige Punkte', 'important points')}` : '', openGoals.length ? `${openGoals.length} ${openGoals.length === 1 ? g('Ziel nicht ganz erreicht', 'goal not fully met') : g('Ziele nicht ganz erreicht', 'goals not fully met')}` : ''].filter(Boolean).join(' · ');
            return (
              <li key={report.month}>
                <div className="ops-bar">
                  <div className="draft-head-title"><b>{monthLabel(report.month, locale)}</b><OpsPill tone={status === 'unsolved' ? 'critical' : 'good'}>{status === 'unsolved' ? g('Feste Regeln nicht alle erfüllt', 'Not all fixed rules met') : g('Alle festen Regeln erfüllt', 'All fixed rules met')}</OpsPill>{notes ? <span className="ops-muted">{notes}</span> : null}</div>
                  {report.draftId && !genResult?.single ? <OpsButton kind="plain" icon={ArrowRight} onClick={() => openDraft(report.draftId as number)}>{g('Prüfen', 'Review')}</OpsButton> : null}
                </div>
                <OpsMore label={g('Bericht ansehen', 'Show the report')}><PlanSummaryReport summary={report.summary} isGerman={isGerman} /></OpsMore>
              </li>
            );
          })}</ul>
        ) : null}
      </section>

      <section ref={stepTwo} className="ops-card ops-card-pad ops-stack gen-card" aria-label={g('Schritt 2', 'Step 2')}>
        <div className="ops-bar">
          <h2 className="gen-step"><b>2</b>{g('Prüfen und aktivieren', 'Review and activate')}</h2>
          <select className="ops-input is-draft" value={activeDraft?.id ?? ''} disabled={loading || openableDrafts.length === 0} aria-label={g('Entwurf auswählen', 'Choose a draft')} onChange={(event) => { const id = Number(event.target.value); if (id) { setDone(''); setFailure(null); void loadDraft(id); } }}>
            <option value="">{openableDrafts.length ? g('Entwurf auswählen', 'Choose a draft') : g(`Noch kein Entwurf für ${planningYear}`, `No draft for ${planningYear} yet`)}</option>
            {activeDraft && !openableDrafts.some((draft) => draft.id === activeDraft.id) ? <option value={activeDraft.id}>{monthLabel(activeDraft.month, locale)}, {g('Fassung', 'version')} {activeDraft.version}</option> : null}
            {openableDrafts.map((draft) => <option key={draft.id} value={draft.id}>{monthLabel(draft.month, locale)}, {g('Fassung', 'version')} {draft.version} ({statusLabels[draft.status]?.label || draft.status}){draft.title ? `: ${draft.title}` : ''}</option>)}
          </select>
        </div>
        {failureOf(2)}
        {done ? <OpsNotice tone="good" onRetry={() => setDone('')} retryLabel={g('Schließen', 'Close')}>{done}</OpsNotice> : null}
        {!activeDraft ? (
          loading ? <OpsSkeleton rows={4} /> : <OpsEmpty icon={CalendarClock} title={g('Noch kein Entwurf geöffnet', 'No draft opened yet')} text={openableDrafts.length ? g('Erstelle in Schritt 1 einen neuen Plan oder öffne hier einen vorhandenen Entwurf.', 'Create a new plan in step 1 or open an existing draft here.') : g('Erstelle in Schritt 1 deinen ersten Plan.', 'Create your first plan in step 1.')}
            action={openableDrafts.length ? <OpsButton kind="plain" icon={FolderOpen} onClick={() => openDraft([...openableDrafts].sort((left, right) => right.created_at.localeCompare(left.created_at))[0].id)}>{g('Neuesten Entwurf öffnen', 'Open the newest draft')}</OpsButton> : undefined} />
        ) : (
          <>
            <div className="gen-status">
              <div>
                <div className="draft-head-title"><h3>{monthLabel(activeDraft.month, locale)}</h3><span className="ops-muted">{g('Fassung', 'Version')} {activeDraft.version}, {g('erstellt am', 'created on')} {formatDT(activeDraft.created_at, locale)}</span></div>
                <p>{nextStep}</p>
              </div>
              <div className="ops-intro-action">
                {activeDraft.status === 'draft' ? <OpsButton kind="plain" icon={Eye} disabled={working !== ''} onClick={() => void changeStatus('in_review')}>{g('Zur Prüfung geben', 'Send for review')}</OpsButton> : null}
                {activeDraft.status === 'draft' || activeDraft.status === 'in_review' ? <OpsButton icon={CheckCircle2} busy={working === 'status'} disabled={working !== ''} onClick={() => void changeStatus('approved')}>{g('Freigeben', 'Approve')}</OpsButton> : null}
                {activeDraft.status === 'approved' ? <OpsButton icon={ArrowRight} disabled={working !== ''} onClick={() => setConfirmActivate(true)}>{g('Aktivieren', 'Activate')}</OpsButton> : null}
              </div>
            </div>
            <DraftProgress status={activeDraft.status} isGerman={isGerman} />
            <div className="ops-bar">
              <OpsSwitch<TabKey> label={g('Ansicht', 'View')} value={tab} onChange={setTab} options={[
                { id: 'draft', label: g('Plan', 'Plan') }, { id: 'evaluation', label: g('Statistik', 'Statistics') }, { id: 'conflicts', label: g('Offene Punkte', 'Open points'), count: (activeDraft.conflicts || []).filter((entry) => entry.severity === 'critical').length || undefined },
                { id: 'explanations', label: g('Warum so geplant?', 'Why like this?') }, { id: 'basis', label: g('Planungsgrundlage', 'Planning basis') },
              ]} />
              <div className="ops-intro-action">
                <OpsButton kind="quiet" icon={FileSpreadsheet} busy={working === 'excel'} disabled={working !== ''} onClick={() => void exportExcel()}>{g('Als Excel laden', 'Download Excel')}</OpsButton>
                {activeDraft.status !== 'activated' ? <OpsButton kind="quiet" icon={Trash2} disabled={working !== ''} onClick={() => void removeDraft()}>{g('Löschen', 'Delete')}</OpsButton> : null}
              </div>
            </div>
            {addedInDraft > 0 && (tab === 'draft' || tab === 'basis') ? <label className="gen-check"><input type="checkbox" checked={showManualEmployeesOnly} onChange={() => setShowManualEmployeesOnly((current) => !current)} /><span><b>{g(`Nur zusätzliche Personen zeigen (${addedInDraft})`, `Show additional people only (${addedInDraft})`)}</b></span></label> : null}
          </>
        )}
      </section>

      {activeDraft ? (
        <>
          {tab === 'draft' ? (
            <div className="ops-stack">
              <DraftEditor
                draft={activeDraft as any}
                isGerman={isGerman}
                planner
                onlyEmployees={showManualEmployeesOnly && addedInDraft > 0 ? new Set((activeDraft.manual_employees || []).map((entry) => entry.employee_name)) : undefined}
                onSaved={(edited) => setActiveDraft((prev) => (prev && edited?.id !== prev.id ? prev : { ...prev, ...edited }))}
                onReload={() => loadDraft(activeDraft.id)}
              />
              {activeDraft.status !== 'activated' ? (
                <OpsMore label={g('Titel und Beschreibung ändern', 'Change title and description')}>
                  <div className="ops-form">
                    <OpsField label={g('Titel', 'Title')}><input className="ops-input" value={draftTitle} maxLength={200} onChange={(event) => setDraftTitle(event.target.value)} /></OpsField>
                    <OpsField label={g('Beschreibung', 'Description')}><input className="ops-input" value={draftDescription} maxLength={2000} onChange={(event) => setDraftDescription(event.target.value)} /></OpsField>
                    <div><OpsButton kind="plain" busy={working === 'meta'} disabled={working !== ''} onClick={() => void saveDraftMetadata()}>{g('Speichern', 'Save')}</OpsButton></div>
                  </div>
                </OpsMore>
              ) : null}
              <OpsMore label={g('Stunden mit Zuschlag', 'Hours with supplements')}><CostControlPanel costControl={activeDraft.cost_control} isGerman={isGerman} /></OpsMore>
            </div>
          ) : null}
          {tab === 'evaluation' ? (
            <div className="ops-stack">
              <DraftStatistics draft={activeDraft as any} isGerman={isGerman} />
              <div className="ops-card ops-card-pad"><PlanEvaluationView draftId={activeDraft.id} revision={activeDraft.shifts_json} isGerman={isGerman} /></div>
              <OpsMore label={g('So hat ODIN GO beim Erstellen gezählt', 'How ODIN GO counted when creating the plan')}><FairnessView fairness={activeDraft.fairness || {}} /></OpsMore>
            </div>
          ) : null}
          {tab === 'conflicts' ? <ConflictsView conflicts={activeDraft.conflicts || []} /> : null}
          {tab === 'explanations' && user.isAdmin ? <DraftExplanation draftId={activeDraft.id} month={activeDraft.month} revision={activeDraft.shifts_json} isGerman={isGerman} /> : null}
          {tab === 'explanations' && !user.isAdmin ? <ExplanationsView explanations={activeDraft.explanations || {}} month={activeDraft.month} /> : null}
          {tab === 'basis' ? <PlanningBasisView basis={planningBasis} failed={basisFailed} onReload={() => void loadBasis()} manualOnly={showManualEmployeesOnly && addedInDraft > 0} /> : null}
        </>
      ) : null}

      {confirmActivate && activeDraft ? (
        <OpsDialog title={g(`${monthLabel(activeDraft.month, locale)} aktivieren?`, `Activate ${monthLabel(activeDraft.month, locale)}?`)} closeLabel={g('Schließen', 'Close')} onClose={closeActivation}
          text={g(`Fassung ${activeDraft.version} wird zum gültigen Schichtplan. Ein bereits aktiver Plan für diesen Monat wird ersetzt. Das lässt sich nicht rückgängig machen.`, `Version ${activeDraft.version} becomes the valid shift plan. An active plan for this month is replaced. This cannot be undone.`)}
          footer={<><OpsButton kind="plain" onClick={closeActivation}>{t('common.cancel')}</OpsButton><OpsButton className={unsolvedOnActivate ? 'is-solid-danger' : ''} busy={working === 'activate'} onClick={() => void activate()}>{unsolvedOnActivate ? g('Trotzdem aktivieren', 'Activate anyway') : g('Jetzt aktivieren', 'Activate now')}</OpsButton></>}>
          {unsolvedOnActivate ? (
            <div role="alert" className="gen-unsolved">
              <b>{g('Diese festen Regeln sind im Plan nicht erfüllt:', 'These fixed rules are not met in the plan:')}</b>
              <ul>{unsolvedOnActivate.map((entry, index) => <li key={index}>{readablePlanText(entry, isGerman)}</li>)}</ul>
              <p>{g('Aktivierst du ihn trotzdem, wird das mit deinem Namen protokolliert.', 'If you activate it anyway, this is logged with your name.')}</p>
            </div>
          ) : null}
        </OpsDialog>
      ) : null}
      {question}
    </div>
  );
}

/* ================================================ */
/* SUB-COMPONENTS                                   */
/* ================================================ */


function ConflictsView({ conflicts }: { conflicts: any[] }) {
  const { language, t } = useLanguage();
  const isGerman = language === 'de';
  const [kind, setKind] = useState<'all' | 'critical' | 'other'>('all');
  const tone: Record<string, Tone> = { critical: 'critical', warning: 'warning', relevant: 'warning', hint: 'info' };
  const critical = conflicts.filter((entry) => entry.severity === 'critical');
  const shown = kind === 'all' ? [...critical, ...conflicts.filter((entry) => entry.severity !== 'critical')] : kind === 'critical' ? critical : conflicts.filter((entry) => entry.severity !== 'critical');
  if (conflicts.length === 0) return <OpsEmpty icon={CheckCircle2} title={isGerman ? 'Keine offenen Punkte' : 'No open points'} text={isGerman ? 'Alle Regeln sind eingehalten und alle Schichten besetzt.' : 'All rules are met and all shifts are staffed.'} />;
  return (
    <section className="ops-card">
      <div className="ops-card-head">
        <h2>{isGerman ? 'Was noch nicht passt' : 'What does not fit yet'}</h2>
        <OpsSwitch label={isGerman ? 'Auswahl' : 'Filter'} value={kind} onChange={setKind} options={[{ id: 'all', label: isGerman ? 'Alle' : 'All', count: conflicts.length }, { id: 'critical', label: isGerman ? 'Wichtig' : 'Important', count: critical.length }, { id: 'other', label: isGerman ? 'Hinweise' : 'Notes', count: conflicts.length - critical.length }]} />
      </div>
      <div className="ops-items gen-conflicts">
        {shown.map((c, i) => (
          <article key={i} className="ops-item">
            <div>
              <div className="ops-item-facts"><OpsPill tone={tone[c.severity] || 'info'}>{c.severity === 'warning' ? (isGerman ? 'Hinweis' : 'Note') : getSeverityLabel(c.severity, t)}</OpsPill></div>
              <p>{readablePlanText(c.message, isGerman)}</p>
              {Array.isArray(c.suggestions) && c.suggestions.length > 0 ? (
                <ul className="gen-suggestions">{c.suggestions.map((suggestion: any) => (
                  <li key={`${c.date}-${c.shift}-${suggestion.employee}`}>
                    <b>{isGerman ? 'Vorschlag' : 'Suggestion'}: {suggestion.employee}</b> {suggestion.shiftCode || c.shift}{Array.isArray(suggestion.coverageDays) ? `, ${isGerman ? 'Tage' : 'days'} ${suggestion.coverageDays.join(', ')}` : ''}{suggestion.weekendException ? (isGerman ? ' (Wochenend-Ausnahme)' : ' (weekend exception)') : ''}
                    {(suggestion.reasons || []).length ? <small>{readablePlanText((suggestion.reasons || []).join(', '), isGerman)}</small> : null}
                  </li>
                ))}</ul>
              ) : c.type === 'understaffed' ? <p className="ops-muted">{isGerman ? 'Niemand kann ohne Regelverstoß einspringen.' : 'Nobody can step in without breaking a rule.'}</p> : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ExplanationsView({ explanations, month }: { explanations: Record<string, any>; month?: string }) {
  const { language } = useLanguage();
  const isGerman = language === 'de';
  const [search, setSearch] = useState('');

  const byEmployee = new Map<string, any[]>();
  for (const entry of Object.values(explanations)) byEmployee.set(entry.employee, [...(byEmployee.get(entry.employee) || []), entry]);
  const people = [...byEmployee.entries()].sort(([a], [b]) => a.localeCompare(b, 'de')).filter(([name]) => name.toLowerCase().includes(search.trim().toLowerCase()));

  const toneOf = (reason: string) => {
    if (/Regelverstoß|verboten|Limit erreicht|nicht im.*Pool|Feste Schichtvorgabe: nur|fachlich besser|unerwünscht|gesperrt|vermeid|Über Sollzeit|Mehr Stunden/i.test(reason)) return 'critical';
    if (/bevorzugt|Fairness: Weniger|Sollzeit offen|Skill-Match|Pool \(|Schichtvorgabe erfüllt|Verbesserung/i.test(reason)) return 'good';
    return 'neutral';
  };
  const classOf = (code: string) => (code === 'DBS' ? 'sh-special' : /^H?N/.test(code) ? 'sh-night' : /^H?L/.test(code) ? 'sh-late' : /^H?E/.test(code) ? 'sh-early' : 'sh-neutral');
  const dayOf = (entry: any) => {
    const iso = entry.date ? String(entry.date).slice(0, 10) : /^\d{4}-\d{2}$/.test(month || '') ? `${month}-${String(entry.day).padStart(2, '0')}` : '';
    const date = iso ? new Date(`${iso}T12:00:00`) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(isGerman ? 'de-DE' : 'en-GB', { weekday: 'short', day: '2-digit', month: '2-digit' }) : `${entry.day}.`;
  };

  if (byEmployee.size === 0) return <OpsEmpty icon={Info} title={isGerman ? 'Keine Begründungen vorhanden' : 'No explanations available'} text={isGerman ? 'Dieser Entwurf wurde nicht automatisch erstellt.' : 'This draft was not created automatically.'} />;
  return (
    <section className="ops-card">
      <div className="ops-card-head">
        <h2>{isGerman ? 'Warum hat jemand diese Schicht?' : 'Why does somebody have this shift?'}</h2>
        <input className="ops-input gen-why-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isGerman ? 'Person suchen' : 'Find a person'} aria-label={isGerman ? 'Person suchen' : 'Find a person'} />
      </div>
      <p className="gen-why-intro">{isGerman ? 'Klicke auf eine Person. Für jeden Tag steht dort, was für oder gegen die Schicht sprach.' : 'Click on a person. For every day you see what spoke for or against the shift.'}
        <span className="ops-legend"><span className="tone-good"><i style={{ background: 'var(--fill)' }} />{isGerman ? 'sprach dafür' : 'spoke for it'}</span><span className="tone-critical"><i style={{ background: 'var(--fill)' }} />{isGerman ? 'sprach dagegen' : 'spoke against it'}</span><span className="tone-neutral"><i style={{ background: 'var(--fill)' }} />{isGerman ? 'Hinweis' : 'note'}</span></span>
      </p>
      {people.map(([name, days]) => (
        <details key={name} className="gen-why">
          <summary><b>{name}</b><span>{days.filter((entry) => entry.code).length} {isGerman ? 'Schichten' : 'shifts'}</span></summary>
          <ul>
            {[...days].sort((a, b) => a.day - b.day).map((entry) => (
              <li key={entry.day} title={entry.score != null && entry.code ? `${isGerman ? 'Interne Bewertung' : 'Internal score'}: ${Number(entry.score).toLocaleString(isGerman ? 'de-DE' : 'en-GB')}` : undefined}>
                <time>{dayOf(entry)}</time>
                {entry.code ? <i className={`gen-why-code ${classOf(String(entry.code))}`}>{entry.code}</i> : <i className="gen-why-code sh-neutral">{isGerman ? 'frei' : 'free'}</i>}
                <div>{(entry.reasons || []).map((reason: string, index: number) => <p key={index} className={`tone-${toneOf(reason)}`}>{readablePlanText(reason, isGerman)}</p>)}</div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

/** The counters the generator worked with. Changes by hand are counted in the statistics above. */
function FairnessView({ fairness }: { fairness: Record<string, any> }) {
  const { language } = useLanguage();
  const isGerman = language === 'de';
  const rows = Object.entries(fairness).map(([name, data]) => ({ name, early: Number(data?.earlyCount) || 0, late: Number(data?.lateCount) || 0, night: Number(data?.nights) || 0, weekends: Number(data?.weekends) || 0, total: Number(data?.total) || 0 })).sort((left, right) => left.name.localeCompare(right.name, 'de'));
  if (rows.length === 0) return <p className="ops-muted">{isGerman ? 'Für diesen Entwurf sind keine Zahlen gespeichert.' : 'No numbers are stored for this draft.'}</p>;
  const number = (value: number) => value.toLocaleString(isGerman ? 'de-DE' : 'en-GB', { maximumFractionDigits: 1 });
  const columns = (isGerman ? [['early', 'Früh'], ['late', 'Spät'], ['night', 'Nacht'], ['weekends', 'Wochenenden'], ['total', 'Alle Schichten']] : [['early', 'Early'], ['late', 'Late'], ['night', 'Night'], ['weekends', 'Weekends'], ['total', 'All shifts']]) as Array<['early' | 'late' | 'night' | 'weekends' | 'total', string]>;
  const average = (key: 'early' | 'late' | 'night' | 'weekends' | 'total') => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
  return (
    <div className="ops-stack is-tight">
      <p className="ops-muted">{isGerman ? 'Stand bei der Erstellung. Die letzte Spalte zeigt, wie viele Schichten jemand mehr (+) oder weniger (−) als der Durchschnitt hat.' : 'As of the creation. The last column shows how many shifts more (+) or fewer (−) than the average somebody has.'}</p>
      <div className="ops-scroll stat-table"><table className="ops-table">
        <thead><tr><th>Name</th>{columns.map(([key, label]) => <th key={key} className="is-num">{label}</th>)}<th className="is-num">{isGerman ? 'Zum Durchschnitt' : 'To the average'}</th></tr></thead>
        <tbody>
          <tr className="is-own"><td>{isGerman ? 'Durchschnitt' : 'Average'}</td>{columns.map(([key]) => <td key={key} className="is-num">{number(average(key))}</td>)}<td /></tr>
          {rows.map((row) => { const difference = row.total - average('total'); return <tr key={row.name}><td>{row.name}</td>{columns.map(([key]) => <td key={key} className="is-num">{row[key]}</td>)}<td className="is-num">{difference > 0.05 ? '+' : ''}{number(difference)}</td></tr>; })}
        </tbody>
      </table></div>
    </div>
  );
}

function PlanningBasisView({ basis, failed, onReload, manualOnly = false }: { basis: any; failed: boolean; onReload: () => void; manualOnly?: boolean }) {
  const { language, t } = useLanguage();
  const locale = getLanguageLocale(language);
  const isGerman = language === 'de';
  if (failed) return <OpsNotice tone="critical" onRetry={onReload} retryLabel={isGerman ? 'Noch einmal versuchen' : 'Try again'}>{isGerman ? 'Die Planungsgrundlage konnte nicht geladen werden.' : 'The planning basis could not be loaded.'}</OpsNotice>;
  if (!basis) return <OpsSkeleton rows={4} />;

  const span = (entry: any) => `${new Date(entry.start_date).toLocaleDateString(locale, { timeZone: 'Europe/Berlin' })} ${isGerman ? 'bis' : 'to'} ${new Date(entry.end_date).toLocaleDateString(locale, { timeZone: 'Europe/Berlin' })}`;
  const manual: string[] = (basis.manualEmployees || []).map((entry: any) => String(entry.employee_name || '').trim()).filter(Boolean);
  const people: string[] = (basis.employees || []).filter((name: string) => !manualOnly || manual.includes(name));
  const absences: any[] = basis.absences || [];
  const nobody = isGerman ? 'Niemand' : 'Nobody';
  const blocks = [
    { title: isGerman ? 'Werden eingeplant' : 'Included in the plan', names: people, none: nobody },
    { title: isGerman ? 'Davon zusätzlich eingetragen' : 'Added by hand', names: manual, none: nobody },
    { title: isGerman ? 'Abwesend' : 'Absent', names: absences.map((entry) => `${entry.employee_name}: ${entry.type}, ${span(entry)}`), none: isGerman ? 'Niemand ist abwesend.' : 'Nobody is absent.' },
  ];
  return (
    <section className="ops-card">
      <div className="ops-card-head">
        <h2>{isGerman ? 'Wer wird eingeplant?' : 'Who is included?'} {monthLabel(basis.month, locale)}</h2>
        <OpsButton kind="plain" icon={RefreshCw} onClick={onReload}>{t('common.refresh')}</OpsButton>
      </div>
      <p className="gen-why-intro">{isGerman ? 'Stand von jetzt. Was sich seit der Erstellung geändert hat, ist hier schon enthalten.' : 'As of now. Everything that changed since the creation is already included.'}</p>
      {blocks.map((block) => (
        <div key={block.title} className="gen-basis">
          <h3>{block.title} <span>{block.names.length}</span></h3>
          {block.names.length ? <ul className="ops-names">{block.names.map((name, index) => <li key={index}>{name}</li>)}</ul> : <p className="ops-muted">{block.none}</p>}
        </div>
      ))}
      <p className="gen-why-intro gen-basis-end">{isGerman ? 'Regeln, Ausnahmen und die Besetzung änderst du im Bereich „Admin“ unter „Einstellungen“.' : 'You change rules, exceptions and staffing in the area “Admin” under “Settings”.'}</p>
    </section>
  );
}
