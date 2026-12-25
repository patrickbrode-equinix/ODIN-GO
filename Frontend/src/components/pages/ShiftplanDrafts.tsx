import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, CalendarRange, FileSpreadsheet, FolderOpen, MessageSquarePlus, NotebookPen, Pencil, ThumbsDown, ThumbsUp } from "lucide-react";
import { api } from "../../api/api";
import { useLanguage } from "../../context/LanguageContext";
import { DraftSettingsPanel, type DraftPlanningSettings } from "../shiftplan/DraftSettingsPanel";
import { CostControlPanel, type CostControlData } from "../shiftplan/CostControlPanel";
import { GroupedDraftList } from "../shiftplan/GroupedDraftList";
import { ExcelExportDialog } from "../shiftplan/ExcelExportDialog";
import { updateDraftMetadata, type ExcelExportInclude, type ExcelExportVariant, type PlanningDraftGroup } from "../../api/planningPeriods";
import { useAuth } from "../../context/AuthContext";
import { SearchableSelect } from "../ui/SearchableSelect";
import { getPlanningMonth, usePlanningDateStore } from "../../store/planningDateStore";
import { DraftEditor } from "../drafts/DraftEditor";
import { DraftStatistics } from "../drafts/DraftStatistics";
import { DraftExplanation } from "../drafts/DraftExplanation";
import { DraftHistory } from "../drafts/DraftHistory";
import { DraftProgress } from "../drafts/DraftProgress";
import { downloadExcel, excelReasonOf } from "../drafts/draftsApi";
import { OpsButton, OpsDialog, OpsEmpty, OpsField, OpsIntro, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch } from "../operations/OpsKit";
import type { Tone } from "../operations/opsModel";
import "../../styles/drafts.css";

type DraftSummary = {
  id: number; month: string; version: number; status: string; title: string | null; description?: string | null; note: string | null; created_at: string;
  feedback_count: number; open_feedback_count: number; approve_votes: number; needs_changes_votes: number;
};
type DraftShift = { employee_name: string; day: number; shift_code: string; manual_override?: boolean };
type Draft = DraftSummary & {
  shifts_json: DraftShift[];
  fairness?: Record<string, { targetHours?: number; actualHours?: number; deltaHours?: number }>;
  config_snapshot?: { planningSettings?: DraftPlanningSettings; [key: string]: unknown };
  cost_control?: CostControlData;
};
type DraftFeedback = { id: number; employee_name: string | null; day: number | null; suggestion: string; status: string; created_by_name: string; created_at: string };
type VoteSummary = { approve: number; needs_changes: number; total: number };
type ViewMode = "all" | "month" | "quarter" | "year" | "custom";
type Tab = "plan" | "statistics" | "history" | "comments" | "costs" | "explanation";

const STATUS: Record<string, { de: string; en: string; tone: Tone }> = {
  draft: { de: "Entwurf", en: "Draft", tone: "info" },
  in_review: { de: "In Prüfung", en: "In review", tone: "warning" },
  approved: { de: "Freigegeben", en: "Approved", tone: "good" },
  activated: { de: "Aktiver Schichtplan", en: "Active shift plan", tone: "good" },
  failed: { de: "Fehlgeschlagen", en: "Failed", tone: "critical" },
};
const COMMENT_STATUS: Record<string, { de: string; en: string; tone: Tone }> = {
  open: { de: "Offen", en: "Open", tone: "warning" }, accepted: { de: "Angenommen", en: "Accepted", tone: "good" }, declined: { de: "Abgelehnt", en: "Declined", tone: "neutral" }, resolved: { de: "Erledigt", en: "Done", tone: "good" },
};

export default function ShiftplanDrafts() {
  const { user, canWrite } = useAuth();
  const { language } = useLanguage();
  const isGerman = language === "de";
  const planner = canWrite("shiftplan_control");
  const formatMonth = (value: string, long = true) => new Date(Number(value.slice(0, 4)), Number(value.slice(5)) - 1, 1).toLocaleDateString(isGerman ? "de-DE" : "en-GB", long ? { month: "long", year: "numeric" } : { month: "long" });
  const initialParams = new URLSearchParams(window.location.search);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [draftGroups, setDraftGroups] = useState<PlanningDraftGroup<DraftSummary>[]>([]);
  const draftListLoaded = useRef(false);
  const [activeDraft, setActiveDraft] = useState<Draft | null>(null);
  // The month of the opened draft travels along to the other planning views.
  const setSharedPlanningMonth = usePlanningDateStore((state) => state.setMonth);
  useEffect(() => { if (activeDraft?.month) setSharedPlanningMonth(Number(activeDraft.month.slice(0, 4)), Number(activeDraft.month.slice(5))); }, [activeDraft?.month, setSharedPlanningMonth]);
  const [viewMode, setViewMode] = useState<ViewMode>((["year", "quarter", "month", "custom"] as const).find((mode) => initialParams.get("view") === mode) || "all");
  const [tab, setTab] = useState<Tab>("plan");
  const [chooserOpen, setChooserOpen] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [metaSaving, setMetaSaving] = useState(false);
  const [selectedQuarter, setSelectedQuarter] = useState(Math.min(4, Math.max(1, Number(initialParams.get("quarter")) || 1)));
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

  const applyEditedDraft = (edited: any) => { if (edited?.id) draftCache.current.delete(edited.id); setActiveDraft((current) => (current && edited?.id !== current.id ? current : { ...current, ...edited })); };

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
      if (request === latestDraftRequest.current) setError(requestError.response?.data?.error || "Der Entwurf konnte nicht geladen werden.");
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
      setError(requestError.response?.data?.error || "Die Entwürfe konnten nicht geladen werden.");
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

  const reviewFeedback = async (entry: DraftFeedback, status: string) => {
    if (!activeDraft) return;
    try {
      await api.patch(`/shiftplan-control/drafts/${activeDraft.id}/feedback/${entry.id}`, { status });
      setFeedback((current) => current.map((item) => (item.id === entry.id ? { ...item, status } : item)));
    } catch (requestError: any) { setError(requestError.response?.data?.error || (isGerman ? "Der Kommentar konnte nicht geändert werden." : "The comment could not be changed.")); }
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
      setCommenting(false);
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
      await downloadExcel(draft, variant, include);
    } catch (requestError: any) {
      setError(await excelReasonOf(requestError, isGerman ? "Die Excel-Datei konnte nicht erstellt werden." : "The Excel file could not be created.", isGerman));
    } finally {
      setExportingId(null);
    }
  };

  const batch = activeDraft ? draftGroups.find((group) => group.type !== "month" && group.drafts.some((draft) => draft.id === activeDraft.id)) : undefined;
  const batchMonths = batch && activeDraft ? [...new Map(batch.drafts.filter((draft) => draft.id === activeDraft.id || draft.month !== activeDraft.month).sort((left, right) => left.version - right.version).map((draft) => [draft.month, draft])).values()].sort((left, right) => left.month.localeCompare(right.month)) : [];
  const openComments = feedback.filter((entry) => entry.status === "open").length;
  const status = activeDraft ? STATUS[activeDraft.status] || STATUS.draft : STATUS.draft;
  const closeLabel = isGerman ? "Schließen" : "Close";
  const t = (de: string, en: string) => (isGerman ? de : en);

  return (
    <div className="ops-page drafts-page">
      <ExcelExportDialog open={managementExportOpen && activeDraft !== null} subject={activeDraft ? `${formatMonth(activeDraft.month)} v${activeDraft.version}` : undefined} busy={exportingId !== null}
        onCancel={() => setManagementExportOpen(false)} onConfirm={(include) => { setManagementExportOpen(false); if (activeDraft) void exportDraft(activeDraft, "management", include); }} />
      <OpsIntro area="plan" icon={NotebookPen} title={t("Entwürfe", "Drafts")}
        text={planner
          ? t("Hier wird der nächste Schichtplan gemeinsam verbessert. Alle können Schichten ändern. Gültig wird der Plan erst, wenn du ihn aktivierst.", "The next shift plan is improved here together. Everybody can change shifts. The plan becomes valid only when you activate it.")
          : t("Hier entsteht der nächste Schichtplan, und du kannst mithelfen: Schau dir den Entwurf an und ändere Schichten, die besser passen. Gültig wird der Plan erst, wenn die Planung ihn freigibt.", "The next shift plan is prepared here and you can help: look at the draft and change shifts that fit better. The plan becomes valid only when the planners activate it.")}
        action={drafts.length > 0 ? <OpsButton kind="plain" icon={FolderOpen} onClick={() => setChooserOpen(true)}>{t("Anderen Entwurf öffnen", "Open another draft")}</OpsButton> : undefined} />

      {error ? <OpsNotice tone="critical" onRetry={() => { setError(""); void loadDrafts(); }} retryLabel={t("Neu laden", "Reload")}>{error}</OpsNotice> : null}

      {!activeDraft ? (loading ? <OpsSkeleton rows={6} /> : (
        <OpsEmpty icon={CalendarRange} title={t(`Für ${selectedYear} gibt es noch keinen Entwurf`, `There is no draft for ${selectedYear} yet`)} text={planner ? t("Erstelle im Bereich „Admin“ unter „Plan erstellen“ einen Plan, dann erscheint er hier.", "Create a plan in the area “Admin” under “Create plan” and it will appear here.") : t("Sobald die Planung einen Entwurf erstellt, kannst du ihn hier ansehen und verbessern.", "As soon as the planners create a draft, you can view and improve it here.")}
          action={drafts.length > 0 ? <OpsButton onClick={() => setChooserOpen(true)}>{t("Entwurf auswählen", "Choose a draft")}</OpsButton> : undefined} />
      )) : (
        <>
          <section className="ops-card ops-card-pad draft-head">
            <div className="draft-head-main">
              <div className="draft-head-title">
                <h2>{formatMonth(activeDraft.month)}</h2>
                <OpsPill tone={status.tone}>{isGerman ? status.de : status.en}</OpsPill>
                <span className="ops-muted">{t("Fassung", "Version")} {activeDraft.version}</span>
              </div>
              {activeDraft.title || activeDraft.description || planner ? <p className="ops-muted">{[activeDraft.title, activeDraft.description].filter(Boolean).join(" · ")}
                {planner && activeDraft.status !== "activated" ? <button type="button" className="draft-edit" onClick={startEditMeta}><Pencil aria-hidden="true" />{t("Titel ändern", "Change title")}</button> : null}</p> : null}
              <DraftProgress status={activeDraft.status} isGerman={isGerman} />
              {batchMonths.length > 1 ? <OpsSwitch label={t("Monat", "Month")} value={String(activeDraft.id)} onChange={(id) => void loadDraft(Number(id))} options={batchMonths.map((draft) => ({ id: String(draft.id), label: formatMonth(draft.month, false) }))} /> : null}
            </div>
            <div className="draft-head-side">
              <div className="draft-vote" role="group" aria-label={t("Passt der Plan für dich?", "Does the plan work for you?")}>
                <b>{t("Passt der Plan für dich?", "Does the plan work for you?")}</b>
                <OpsButton kind="plain" icon={ThumbsUp} aria-pressed={currentVote === "approve"} disabled={voting} onClick={() => void submitVote("approve")}>{t("Ja", "Yes")} ({votes.approve || 0})</OpsButton>
                <OpsButton kind="plain" icon={ThumbsDown} aria-pressed={currentVote === "needs_changes"} disabled={voting} onClick={() => void submitVote("needs_changes")}>{t("Noch nicht", "Not yet")} ({votes.needs_changes || 0})</OpsButton>
              </div>
              <div className="ops-intro-action">
                <OpsButton kind="quiet" icon={FileSpreadsheet} busy={exportingId === activeDraft.id} onClick={() => void exportDraft(activeDraft, "team")}>{t("Als Excel laden", "Download Excel")}</OpsButton>
                {user.isAdmin ? <OpsButton kind="quiet" icon={BarChart3} disabled={exportingId !== null} onClick={() => setManagementExportOpen(true)}>{t("Excel für die Leitung", "Excel for management")}</OpsButton> : null}
                {planner && activeDraft.status !== "activated" ? <Link className="ops-btn is-primary" to={`/odin-go/generator?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(window.location.search)), draft: String(activeDraft.id) })}`}><span>{t("Prüfen und aktivieren", "Review and activate")}</span></Link> : null}
              </div>
            </div>
          </section>

          <OpsSwitch<Tab> label={t("Bereich", "Section")} value={tab} onChange={setTab} options={[
            { id: "plan", label: t("Plan", "Plan") }, { id: "statistics", label: t("Statistik", "Statistics") }, { id: "comments", label: t("Kommentare", "Comments"), count: openComments || undefined },
            { id: "history", label: t("Änderungen", "Changes") }, { id: "costs", label: t("Zuschläge", "Supplements") },
            ...(user.isAdmin ? [{ id: "explanation" as const, label: t("So entstand der Plan", "How it was created") }] : []),
          ]} />

          {tab === "plan" ? <DraftEditor draft={activeDraft as any} isGerman={isGerman} userName={user.displayName} planner={planner} onSaved={applyEditedDraft} onReload={() => loadDraft(activeDraft.id)} /> : null}
          {tab === "statistics" ? <DraftStatistics draft={activeDraft} isGerman={isGerman} userName={user.displayName} /> : null}
          {tab === "history" ? <DraftHistory draftId={activeDraft.id} month={activeDraft.month} revision={activeDraft.shifts_json} isGerman={isGerman} /> : null}
          {tab === "explanation" && user.isAdmin ? <DraftExplanation draftId={activeDraft.id} month={activeDraft.month} revision={activeDraft.shifts_json} isGerman={isGerman} /> : null}
          {tab === "costs" ? <div className="ops-stack"><CostControlPanel costControl={activeDraft.cost_control} isGerman={isGerman} /><DraftSettingsPanel settings={activeDraft.config_snapshot?.planningSettings} isGerman={isGerman} /></div> : null}
          {tab === "comments" ? (
            <div className="ops-stack">
              <div className="ops-bar"><div><h2 className="ops-h2">{t("Kommentare zum Entwurf", "Comments on the draft")}</h2><p className="ops-muted">{t("Für alles, was du nicht selbst ändern möchtest oder was die Planung wissen soll.", "For everything you do not want to change yourself or that the planners should know.")}</p></div>
                <OpsButton icon={MessageSquarePlus} onClick={() => setCommenting(true)}>{t("Kommentar schreiben", "Write a comment")}</OpsButton></div>
              {feedback.length === 0 ? <OpsEmpty icon={MessageSquarePlus} title={t("Noch keine Kommentare", "No comments yet")} /> : <div className="ops-items">{feedback.map((entry) => {
                const word = COMMENT_STATUS[entry.status] || COMMENT_STATUS.open;
                return <article key={entry.id} className={`ops-item ${entry.status === "open" ? "" : "is-done"}`}><div><h3>{entry.employee_name || t("Ganzer Plan", "Whole plan")}{entry.day ? `, ${entry.day}. ${formatMonth(activeDraft.month, false)}` : ""}</h3><p>{entry.suggestion}</p><div className="ops-item-facts"><OpsPill tone={word.tone}>{isGerman ? word.de : word.en}</OpsPill><span>{entry.created_by_name} · {new Date(entry.created_at).toLocaleString(isGerman ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}</span></div></div>
                  {planner ? <div className="ops-item-side"><OpsButton kind="quiet" onClick={() => void reviewFeedback(entry, entry.status === "open" ? "resolved" : "open")}>{entry.status === "open" ? t("Als erledigt markieren", "Mark as done") : t("Wieder öffnen", "Reopen")}</OpsButton></div> : null}</article>;
              })}</div>}
            </div>
          ) : null}
        </>
      )}

      {chooserOpen ? (
        <OpsDialog wide title={t("Entwurf auswählen", "Choose a draft")} text={t("Der neueste Entwurf steht oben. Ein Klick öffnet ihn.", "The newest draft is at the top. A click opens it.")} closeLabel={closeLabel} onClose={() => setChooserOpen(false)}>
          <div className="ops-stack">
            <div className="ops-bar">
              <OpsSwitch<ViewMode> label={t("Art", "Type")} value={viewMode} onChange={setViewMode} options={[{ id: "all", label: t("Alle", "All") }, { id: "month", label: t("Monat", "Month") }, { id: "quarter", label: t("Quartal", "Quarter") }, { id: "year", label: t("Jahr", "Year") }, { id: "custom", label: t("Eigene Auswahl", "Custom") }]} />
              <div className="ops-intro-action">
                {viewMode === "quarter" ? <select className="ops-input is-small" aria-label={t("Quartal", "Quarter")} value={selectedQuarter} onChange={(event) => setSelectedQuarter(Number(event.target.value))}>{[1, 2, 3, 4].map((quarter) => <option key={quarter} value={quarter}>{t("Quartal", "Quarter")} {quarter}</option>)}</select> : null}
                <select className="ops-input is-small" aria-label={t("Jahr", "Year")} value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>{availableYears.map((year) => <option key={year} value={year}>{year}</option>)}</select>
              </div>
            </div>
            <GroupedDraftList groups={visibleGroups} activeId={activeDraft?.id} canManage={planner} onOpen={(draft) => { setChooserOpen(false); setTab("plan"); void loadDraft(draft.id); }} onExportMonth={(draft, variant, include) => void exportDraft(draft, variant, include)} onError={setError}
              onMetadataSaved={refreshList} onDeleted={planner ? async (ids) => { if (activeDraft && ids.includes(activeDraft.id)) setActiveDraft(null); await refreshList(); } : undefined} />
            {visibleGroups.length === 0 ? <p className="ops-muted">{t("Für diese Auswahl gibt es keine Entwürfe.", "There are no drafts for this selection.")}</p> : null}
          </div>
        </OpsDialog>
      ) : null}
      {editingMeta ? (
        <OpsDialog title={t("Titel und Beschreibung", "Title and description")} closeLabel={closeLabel} onClose={() => setEditingMeta(false)}
          footer={<><OpsButton kind="plain" onClick={() => setEditingMeta(false)}>{t("Abbrechen", "Cancel")}</OpsButton><OpsButton busy={metaSaving} onClick={() => void saveMeta()}>{t("Speichern", "Save")}</OpsButton></>}>
          <div className="ops-stack">
            <OpsField label={t("Titel", "Title")} optional={t("freiwillig", "optional")}><input className="ops-input" value={metaTitle} maxLength={200} onChange={(event) => setMetaTitle(event.target.value)} /></OpsField>
            <OpsField label={t("Beschreibung", "Description")} optional={t("freiwillig", "optional")} hint={t("Zum Beispiel, was an diesem Entwurf besonders ist.", "For example what is special about this draft.")}><textarea className="ops-input" value={metaDescription} maxLength={2000} rows={3} onChange={(event) => setMetaDescription(event.target.value)} /></OpsField>
          </div>
        </OpsDialog>
      ) : null}
      {commenting && activeDraft ? (
        <OpsDialog title={t("Kommentar schreiben", "Write a comment")} text={t("Dein Name wird automatisch dazugeschrieben.", "Your name is added automatically.")} closeLabel={closeLabel} onClose={() => setCommenting(false)}
          footer={<><OpsButton kind="plain" onClick={() => setCommenting(false)}>{t("Abbrechen", "Cancel")}</OpsButton><OpsButton busy={saving} disabled={suggestion.trim().length < 5} onClick={() => void submitFeedback()}>{t("Kommentar senden", "Send comment")}</OpsButton></>}>
          <div className="ops-form">
            <OpsField wide label={t("Was möchtest du sagen?", "What would you like to say?")}><textarea className="ops-input" data-autofocus rows={4} value={suggestion} onChange={(event) => setSuggestion(event.target.value)} /></OpsField>
            <div className="ops-field"><span className="ops-field-label">{t("Um wen geht es?", "Who is it about?")}<small>{t("freiwillig", "optional")}</small></span><SearchableSelect value={employeeName} onChange={setEmployeeName} emptyLabel={t("Ganzer Plan", "Whole plan")} searchPlaceholder={t("Person suchen", "Find a person")} options={employees.map((employee) => ({ value: employee, label: employee }))} /></div>
            <OpsField label={t("An welchem Tag?", "On which day?")} optional={t("freiwillig", "optional")}><select className="ops-input" value={day} onChange={(event) => setDay(event.target.value)}><option value="">{t("Kein bestimmter Tag", "No particular day")}</option>{Array.from({ length: daysInActiveMonth }, (_, index) => <option key={index} value={index + 1}>{index + 1}. {formatMonth(activeDraft.month, false)}</option>)}</select></OpsField>
          </div>
        </OpsDialog>
      ) : null}
    </div>
  );
}
