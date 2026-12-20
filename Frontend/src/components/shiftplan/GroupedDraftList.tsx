import { useRef, useState, type ReactNode } from 'react';
import { BarChart3, ChevronDown, FileSpreadsheet, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage, getLanguageLocale } from '../../context/LanguageContext';
import { deletePlanningDrafts, exportPlanningGroup, isEditableGroupId, type ExcelExportInclude, type ExcelExportVariant, updateGroupMetadata, type PlanningDraftGroup, type PlanningDraftSummary } from '../../api/planningPeriods';
import { Button } from '../ui/button';
import { ExcelExportDialog } from './ExcelExportDialog';
import { FieldHelp } from '../ui/FieldHelp';

interface Props<D extends PlanningDraftSummary> {
  groups: PlanningDraftGroup<D>[];
  activeId?: number;
  onOpen: (draft: D) => void;
  onExportMonth: (draft: D, variant: ExcelExportVariant, include?: ExcelExportInclude) => void;
  onError: (message: string) => void;
  renderMonth?: (draft: D) => ReactNode;
  /** Called after group title/description were saved so the parent can reload. */
  onMetadataSaved?: () => void | Promise<void>;
  /** Enables the delete buttons. Called after drafts were deleted so the parent can reload. */
  onDeleted?: (deletedIds: number[]) => void | Promise<void>;
}

type Entry<D extends PlanningDraftSummary> =
  | { kind: 'draft'; key: string; time: number; draft: D }
  | { kind: 'group'; key: string; time: number; group: PlanningDraftGroup<D> };

const clamp2 = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as const;

export function GroupedDraftList<D extends PlanningDraftSummary>({ groups, activeId, onOpen, onExportMonth, onError, renderMonth, onMetadataSaved, onDeleted }: Props<D>) {
  const { language, t } = useLanguage();
  const de = language === 'de';
  // The management workbook contains personal wishes and hours: administrators only.
  const { user } = useAuth();
  const canExportManagement = user.isAdmin === true;
  const locale = getLanguageLocale(language);
  const [exporting, setExporting] = useState<string | null>(null);
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  // Several drafts at once: selection mode with checkboxes, then "delete selected".
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // Shift + click selects the whole range between the last clicked draft and this one (in list order).
  const lastClickedId = useRef<number | null>(null);
  const orderedDraftIds = useRef<number[]>([]);
  const onCheckboxChange = (id: number, checked: boolean, shiftKey: boolean) => {
    const order = orderedDraftIds.current;
    const from = lastClickedId.current !== null ? order.indexOf(lastClickedId.current) : -1;
    const to = order.indexOf(id);
    if (shiftKey && from >= 0 && to >= 0) toggleSelected(order.slice(Math.min(from, to), Math.max(from, to) + 1), checked);
    else toggleSelected([id], checked);
    lastClickedId.current = id;
  };
  const toggleSelected = (ids: number[], on: boolean) => setSelected((current) => {
    const next = new Set(current);
    for (const id of ids) { if (on) next.add(id); else next.delete(id); }
    return next;
  });
  const monthLabel = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const time = (value: string) => { const parsed = new Date(value).getTime(); return Number.isFinite(parsed) ? parsed : 0; };

  // The management Excel asks first which data it should contain.
  const [exportDialog, setExportDialog] = useState<{ kind: 'month'; draft: D } | { kind: 'group'; id: string; title: string } | null>(null);

  async function exportGroup(id: string, variant: ExcelExportVariant = 'team', include?: ExcelExportInclude) {
    setExporting(`${id}:${variant}`);
    try { await exportPlanningGroup(id, variant, include); }
    catch { onError(de ? 'Der Planungsexport ist fehlgeschlagen.' : 'Unable to export the plan.'); }
    finally { setExporting(null); }
  }

  async function removeDrafts(ids: number[], question: string) {
    if (!ids.length || !window.confirm(question)) return;
    setDeleting(ids.join(','));
    try {
      const { deleted, failed } = await deletePlanningDrafts(ids);
      if (failed.length) {
        onError(de
          ? `${deleted.length} gelöscht, ${failed.length} nicht gelöscht: ${failed[0].message}`
          : `${deleted.length} deleted, ${failed.length} not deleted: ${failed[0].message}`);
      }
      if (deleted.length) {
        setSelected((current) => { const next = new Set(current); deleted.forEach((id) => next.delete(id)); return next; });
        await onDeleted?.(deleted);
      }
    } finally { setDeleting(null); }
  }

  function startEdit(group: PlanningDraftGroup<D>, defaultTitle: string) {
    setEditingId(group.id);
    setEditTitle(group.title || defaultTitle);
    setEditDescription(group.description || '');
    setOpenState(current => ({ ...current, [group.id]: true }));
  }

  async function saveEdit(groupId: string) {
    setSavingId(groupId);
    try {
      await updateGroupMetadata(groupId, { title: editTitle.trim(), description: editDescription.trim() });
      setEditingId(null);
      await onMetadataSaved?.();
    } catch (requestError: any) {
      onError(requestError?.response?.data?.error || requestError?.response?.data?.message || (de ? 'Titel und Beschreibung konnten nicht gespeichert werden.' : 'Unable to save title and description.'));
    } finally { setSavingId(null); }
  }

  const statusChip = (status: string) => {
    const tone = status === 'activated' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : status === 'approved' ? 'border-green-500/30 bg-green-500/10 text-green-300'
      : status === 'in_review' ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
      : status === 'failed' ? 'border-red-500/30 bg-red-500/10 text-red-300'
      : 'border-blue-500/30 bg-blue-500/10 text-blue-300';
    const label = t(`sc.status${status === 'in_review' ? 'InReview' : status === 'approved' ? 'Approved' : status === 'activated' ? 'Activated' : status === 'failed' ? 'Failed' : 'Draft'}` as any);
    return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${tone}`}>{label}</span>;
  };

  const renderDraft = (draft: D, standalone: boolean) => <div key={draft.id} className={`rounded-lg border ${activeId === draft.id ? 'border-blue-500/50 bg-blue-500/10' : 'border-border/20 bg-background/40'}`}>
    <div className="flex items-center gap-2 p-2">
      {selectMode && onDeleted && (draft.status !== 'activated'
        ? <input type="checkbox" checked={selected.has(draft.id)} onChange={(event) => onCheckboxChange(draft.id, event.target.checked, Boolean((event.nativeEvent as MouseEvent).shiftKey))} aria-label={`${de ? 'Draft auswählen' : 'Select draft'}: ${monthLabel(draft.month)}, v${draft.version}`} className="h-4 w-4 shrink-0 rounded border-border/50" />
        : <span className="h-4 w-4 shrink-0" title={de ? 'Aktivierte Drafts können nicht gelöscht werden' : 'Activated drafts can not be deleted'} />)}
      <button
        type="button"
        className="flex-1 min-w-0 text-left select-none"
        title={onDeleted && draft.status !== 'activated' ? (de ? 'Shift-Klick: mehrere markieren (Bereich), Strg-Klick: einzeln hinzufügen' : 'Shift-click: select a range, Ctrl-click: add one') : undefined}
        onMouseDown={(event) => { if (event.shiftKey) event.preventDefault(); }}
        onClick={(event) => {
          // Holding Shift (range) or Ctrl / Cmd (single) marks drafts without opening them; in selection mode every click marks.
          const modifier = event.shiftKey || event.ctrlKey || event.metaKey;
          if (onDeleted && draft.status !== 'activated' && (modifier || selectMode)) {
            event.preventDefault();
            if (!selectMode) setSelectMode(true);
            onCheckboxChange(draft.id, !selected.has(draft.id) || event.shiftKey, event.shiftKey);
            return;
          }
          lastClickedId.current = draft.id; // anchor for a following Shift-click range
          onOpen(draft);
        }}
      >
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
          <span>{monthLabel(draft.month)}</span>
          <span className="rounded border border-border/40 px-1.5 text-[10px] font-bold text-muted-foreground">v{draft.version}</span>
          {statusChip(draft.status)}
        </div>
        {standalone && draft.title && <p className="mt-1 text-sm font-bold text-foreground break-words">{draft.title}</p>}
        {standalone && draft.description && <p className="mt-1 text-xs text-muted-foreground break-words" style={clamp2}>{draft.description}</p>}
        <p className="mt-1 text-[10px] text-muted-foreground">
          {typeof draft.feedback_count === 'number' && `${draft.feedback_count} ${de ? 'Kommentare' : 'comments'}`}
          {typeof draft.approve_votes === 'number' && `${typeof draft.feedback_count === 'number' ? ' · ' : ''}✓ ${draft.approve_votes} · △ ${draft.needs_changes_votes || 0}`}
        </p>
        <p className="mt-1 text-[10px] text-muted-foreground">{new Date(draft.created_at).toLocaleString(locale)}{draft.created_by ? ` · ${draft.created_by}` : ''}</p>
      </button>
      <Button type="button" size="icon" variant="ghost" title={de ? 'Excel für das Team (nur Schichten)' : 'Excel for the team (shifts only)'} aria-label={`${de ? 'Monat als Team-Excel exportieren' : 'Export month for the team'}: ${monthLabel(draft.month)}, v${draft.version}`} onClick={() => onExportMonth(draft, 'team')}><FileSpreadsheet className="h-4 w-4" /></Button>
      <FieldHelp text={de ? 'Lädt diesen Monat als Excel für das Team herunter. Die Datei enthält nur die Schichten.' : 'Downloads this month as an Excel for the team. The file contains only the shifts.'} />
      {canExportManagement && <Button type="button" size="icon" variant="ghost" title={de ? 'Excel für die Leitung (Stunden und Wünsche)' : 'Excel for management (hours and wishes)'} aria-label={`${de ? 'Monat als Leitungs-Excel exportieren' : 'Export month for management'}: ${monthLabel(draft.month)}, v${draft.version}`} onClick={() => setExportDialog({ kind: 'month', draft })}><BarChart3 className="h-4 w-4" /></Button>}
      {canExportManagement && <FieldHelp text={de ? 'Erstellt eine Excel für die Leitung mit Stunden und Wünschen dieses Monats. Vorher wählst du, welche Daten enthalten sind.' : 'Creates an Excel for management with the hours and wishes of this month. You choose first which data is included.'} />}
      {onDeleted && draft.status !== 'activated' && <Button type="button" size="icon" variant="ghost" title={de ? 'Draft löschen' : 'Delete draft'} aria-label={`${de ? 'Draft löschen' : 'Delete draft'}: ${monthLabel(draft.month)}, v${draft.version}`} disabled={deleting !== null}
        onClick={() => void removeDrafts([draft.id], de ? `Draft ${monthLabel(draft.month)} v${draft.version} wirklich löschen?` : `Delete draft ${monthLabel(draft.month)} v${draft.version}?`)}><Trash2 className="h-4 w-4 text-red-300" /></Button>}
      {onDeleted && draft.status !== 'activated' && <FieldHelp text={de ? 'Löscht diesen Draft nach einer Rückfrage endgültig. Aktivierte Drafts können nicht gelöscht werden.' : 'Permanently deletes this draft after a confirmation. Activated drafts cannot be deleted.'} />}
    </div>
    {renderMonth?.(draft)}
  </div>;

  const entries: Entry<D>[] = [];
  for (const group of groups) {
    if (group.type === 'month') {
      for (const draft of group.drafts) entries.push({ kind: 'draft', key: `d${draft.id}`, time: time(draft.created_at), draft });
    } else if (group.drafts.length) {
      entries.push({ kind: 'group', key: `g${group.id}`, time: time(group.created_at), group });
    }
  }
  entries.sort((left, right) => right.time - left.time);
  // Visible order of the deletable drafts (standalone drafts and the months inside the groups) for shift-range selection.
  orderedDraftIds.current = entries.flatMap((entry) => (entry.kind === 'draft'
    ? [entry.draft]
    : [...entry.group.drafts].sort((left, right) => (left.month === right.month ? right.version - left.version : left.month.localeCompare(right.month)))))
    .filter((draft) => draft.status !== 'activated')
    .map((draft) => draft.id);
  const deletableIds = groups.flatMap((group) => group.drafts).filter((draft) => draft.status !== 'activated').map((draft) => draft.id);

  return <div className="space-y-3">
    <ExcelExportDialog
      open={exportDialog !== null}
      subject={exportDialog?.kind === 'month' ? `${monthLabel(exportDialog.draft.month)} v${exportDialog.draft.version}` : exportDialog?.title}
      busy={exporting !== null}
      onCancel={() => setExportDialog(null)}
      onConfirm={(include) => {
        const target = exportDialog;
        setExportDialog(null);
        if (!target) return;
        if (target.kind === 'month') onExportMonth(target.draft, 'management', include);
        else void exportGroup(target.id, 'management', include);
      }}
    />
    {onDeleted && entries.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/30 bg-background/40 px-3 py-2 text-xs">
      <Button type="button" size="sm" variant={selectMode ? 'default' : 'outline'} onClick={() => { setSelectMode((current) => !current); setSelected(new Set()); }}>
        {selectMode ? (de ? 'Auswahl beenden' : 'Stop selecting') : (de ? 'Mehrere auswählen' : 'Select several')}
      </Button>
      <FieldHelp text={de ? 'Schaltet die Auswahl mit Kästchen ein oder aus, um mehrere Drafts gleichzeitig zu löschen. Der Schalter ändert nichts an den Drafts selbst.' : 'Turns selection with checkboxes on or off, to delete several drafts at once. The switch does not change the drafts themselves.'} />
      {selectMode && <>
        <Button type="button" size="sm" variant="outline" onClick={() => toggleSelected(deletableIds, true)}>{de ? 'Alle auswählen' : 'Select all'}</Button>
        <FieldHelp text={de ? 'Markiert alle Drafts, die gelöscht werden dürfen. Aktivierte Drafts bleiben ausgenommen.' : 'Marks all drafts that may be deleted. Activated drafts are left out.'} />
        <Button type="button" size="sm" variant="outline" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>{de ? 'Auswahl aufheben' : 'Clear'}</Button>
        <FieldHelp text={de ? 'Entfernt alle Markierungen, ohne etwas zu löschen.' : 'Removes all markings without deleting anything.'} />
        <span className="text-muted-foreground">{selected.size} {de ? 'ausgewählt' : 'selected'} · {de ? 'Shift-Klick wählt einen Bereich' : 'Shift-click selects a range'}</span>
        <Button type="button" size="sm" variant="outline" className="ml-auto border-red-500/40 text-red-300 hover:bg-red-500/10" disabled={selected.size === 0 || deleting !== null}
          onClick={() => void removeDrafts([...selected], de ? `${selected.size} ausgewählte Drafts wirklich löschen? Das kann nicht rückgängig gemacht werden.` : `Delete ${selected.size} selected drafts? This can not be undone.`)}>
          <Trash2 className="mr-1.5 h-3.5 w-3.5" />{de ? 'Ausgewählte löschen' : 'Delete selected'}
        </Button>
        <FieldHelp text={de ? 'Löscht alle markierten Drafts nach einer Rückfrage. Das kann nicht rückgängig gemacht werden. Aktivierte Drafts bleiben erhalten.' : 'Deletes all marked drafts after a confirmation. This cannot be undone. Activated drafts are kept.'} />
      </>}
    </div>}
    {entries.map(entry => {
      if (entry.kind === 'draft') return renderDraft(entry.draft, true);
      const { group } = entry;
      const monthCount = new Set(group.drafts.map(draft => draft.month)).size;
      const defaultTitle = group.type === 'year' ? `${de ? 'Jahresplanung' : 'Year plan'} ${group.year}`
        : group.type === 'custom' ? `${de ? 'Monatsauswahl' : 'Month selection'} ${group.year}`
          : `${de ? 'Quartalsplanung' : 'Quarter plan'} Q${group.quarter} ${group.year}`;
      const title = group.title || defaultTitle;
      const expected = group.type === 'year' ? 12 : group.type === 'custom' ? (group.months?.length ?? monthCount) : 3;
      const containsActive = activeId !== undefined && group.drafts.some(draft => draft.id === activeId);
      const open = openState[group.id] ?? containsActive;
      const editable = isEditableGroupId(group.id);
      const members = [...group.drafts].sort((left, right) => left.month === right.month ? right.version - left.version : left.month.localeCompare(right.month));
      return <div key={entry.key} className="rounded-xl border border-border/30 bg-background/40">
        <div className="flex items-start gap-2 p-3">
          {selectMode && onDeleted && (() => {
            const ids = group.drafts.filter((draft) => draft.status !== 'activated').map((draft) => draft.id);
            if (!ids.length) return <span className="mt-1 h-4 w-4 shrink-0" />;
            const all = ids.every((id) => selected.has(id));
            return <input type="checkbox" checked={all} ref={(element) => { if (element) element.indeterminate = !all && ids.some((id) => selected.has(id)); }} onChange={(event) => toggleSelected(ids, event.target.checked)} aria-label={`${de ? 'Gesamte Planung auswählen' : 'Select entire plan'}: ${title}`} className="mt-1 h-4 w-4 shrink-0 rounded border-border/50" />;
          })()}
          <button type="button" aria-expanded={open} className="flex min-w-0 flex-1 items-start justify-between gap-3 text-left"
            onClick={() => setOpenState(current => ({ ...current, [group.id]: !open }))}>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-foreground break-words">{title}</h3>
              {group.description && <p className="mt-1 text-xs text-muted-foreground break-words" style={clamp2}>{group.description}</p>}
              <p className="mt-1 text-xs text-muted-foreground">{monthCount}/{expected} {de ? 'Monate' : 'months'} · {new Date(group.created_at).toLocaleString(locale)}</p>
            </div>
            <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {editable && <Button type="button" size="icon" variant="ghost" aria-label={de ? 'Titel und Beschreibung bearbeiten' : 'Edit title and description'} onClick={() => startEdit(group, defaultTitle)}><Pencil className="h-4 w-4" /></Button>}
          {editable && <FieldHelp text={de ? 'Öffnet die Eingabe für Titel und Beschreibung dieser Planung.' : 'Opens the fields for the title and description of this plan.'} />}
          <Button type="button" size="icon" variant="ghost" title={de ? 'Gesamte Planung als Team-Excel (nur Schichten)' : 'Entire plan for the team (shifts only)'} aria-label={de ? 'Gesamte Planung als Team-Excel' : 'Export entire plan for the team'} disabled={exporting !== null} onClick={() => void exportGroup(group.id, 'team')}>
            <FileSpreadsheet className={`h-4 w-4 ${exporting === `${group.id}:team` ? 'animate-pulse' : ''}`} />
          </Button>
          <FieldHelp text={de ? 'Lädt die gesamte Planung als Excel für das Team herunter. Die Datei enthält nur die Schichten.' : 'Downloads the entire plan as an Excel for the team. The file contains only the shifts.'} />
          {canExportManagement && <Button type="button" size="icon" variant="ghost" title={de ? 'Gesamte Planung als Leitungs-Excel (Stunden und Wünsche)' : 'Entire plan for management (hours and wishes)'} aria-label={de ? 'Gesamte Planung als Leitungs-Excel' : 'Export entire plan for management'} disabled={exporting !== null} onClick={() => setExportDialog({ kind: 'group', id: group.id, title })}>
            <BarChart3 className={`h-4 w-4 ${exporting === `${group.id}:management` ? 'animate-pulse' : ''}`} />
          </Button>}
          {canExportManagement && <FieldHelp text={de ? 'Erstellt eine Leitungs-Excel für die gesamte Planung mit Stunden und Wünschen. Vorher wählst du, welche Daten enthalten sind.' : 'Creates a management Excel for the entire plan with hours and wishes. You choose first which data is included.'} />}
          {onDeleted && (() => {
            const deletableIds = group.drafts.filter(draft => draft.status !== 'activated').map(draft => draft.id);
            if (!deletableIds.length) return null;
            return <Button type="button" size="icon" variant="ghost" title={de ? 'Gesamte Planung löschen (aktivierte Drafts bleiben)' : 'Delete the entire plan (activated drafts stay)'} aria-label={de ? 'Gesamte Planung löschen' : 'Delete entire plan'} disabled={deleting !== null}
              onClick={() => void removeDrafts(deletableIds, de ? `${title}: ${deletableIds.length} Drafts wirklich löschen? Aktivierte Drafts bleiben erhalten.` : `${title}: delete ${deletableIds.length} drafts? Activated drafts are kept.`)}><Trash2 className="h-4 w-4 text-red-300" /></Button>;
          })()}
          {onDeleted && <FieldHelp text={de ? 'Löscht alle noch nicht aktivierten Drafts dieser Planung nach einer Rückfrage.' : 'Deletes all not yet activated drafts of this plan after a confirmation.'} />}
        </div>
        {open && <div className="space-y-2 border-t border-border/20 p-3">
          {editingId === group.id && <div className="space-y-2 rounded-lg border border-border/30 p-2">
            <input value={editTitle} maxLength={200} onChange={event => setEditTitle(event.target.value)} placeholder={de ? 'Titel' : 'Title'} className="w-full rounded-lg border border-border/40 bg-background px-3 py-2 text-sm" />
            <FieldHelp text={de ? 'Der Name der Planung, z. B. „Quartal 1 Frühjahr“. Er erscheint in der Liste und im Export. Das Feld darf leer bleiben.' : 'The name of the plan, e.g. „Q1 spring“. It appears in the list and the export. This field can stay empty.'} />
            <textarea value={editDescription} maxLength={2000} rows={3} onChange={event => setEditDescription(event.target.value)} placeholder={de ? 'Beschreibung' : 'Description'} className="w-full rounded-lg border border-border/40 bg-background px-3 py-2 text-sm" />
            <FieldHelp text={de ? 'Ein kurzer Text zur Planung, z. B. Besonderheiten dieses Zeitraums. Das Feld darf leer bleiben.' : 'A short text about the plan, e.g. special features of this period. This field can stay empty.'} />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" disabled={savingId === group.id} onClick={() => setEditingId(null)}>{de ? 'Abbrechen' : 'Cancel'}</Button>
              <FieldHelp text={de ? 'Verwirft die Änderungen an Titel und Beschreibung.' : 'Discards the changes to title and description.'} />
              <Button type="button" size="sm" disabled={savingId === group.id} onClick={() => void saveEdit(group.id)}>{savingId === group.id ? (de ? 'Speichert…' : 'Saving…') : (de ? 'Speichern' : 'Save')}</Button>
              <FieldHelp text={de ? 'Speichert Titel und Beschreibung dieser Planung.' : 'Saves the title and description of this plan.'} />
            </div>
          </div>}
          {members.map(draft => renderDraft(draft, false))}
        </div>}
      </div>;
    })}
  </div>;
}
