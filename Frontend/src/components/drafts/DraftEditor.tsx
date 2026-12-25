/* ------------------------------------------------------------------ */
/* Plan of a draft. Everybody may improve it: click or right-click a    */
/* day, Shift + click selects several days, then choose the new shift.  */
/* ------------------------------------------------------------------ */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowLeftRight, CheckCircle2, ChevronDown, MousePointerClick, Search, Undo2, X } from "lucide-react";
import { getHessenHolidayMap } from "../../utils/deHolidays";
import { buildColoMarkLookup } from "../../utils/coloMarks";
import { isColoEmployee } from "../../utils/colo";
import { getShiftColorKind } from "../shiftplan/shiftColors";
import { OpsButton, OpsNotice } from "../operations/OpsKit";
import { cellOf, codeForDay, describeDays, issueText, keyOf, rangeBetween, type Cell, type Definition, type DraftIssue } from "./draftCells";
import { DraftHints } from "./DraftHints";
import { errorOf, readIssues, saveCells, setColo, type CellChange, type SavedChange } from "./draftsApi";
import { sameName } from "./draftStats";

interface EditorDraft {
  id: number; month: string; status: string;
  shifts_json?: Array<{ employee_name: string; day: number; shift_code: string; manual_override?: boolean }> | null;
  fairness?: Record<string, { targetHours?: number; actualHours?: number; deltaHours?: number }> | null;
  absences?: Array<{ employee_name: string; start_date: string; end_date: string }> | null;
  wish_status?: Array<{ employee_name: string; submitted?: boolean }> | null;
  manual_employees?: Array<{ employee_name: string }> | null;
  config_snapshot?: any;
}
interface RowInfo {
  codes: Record<number, string>; manual: Set<number>; colo: Map<number, string>; over: Set<number>; absent: Set<number>; issues: Map<number, string[]>;
  hours: { actual: number; target: number; balance: number } | null; notPlanned: boolean; dispatcher: boolean; noWish: boolean; added: boolean;
}
interface Column { day: number; weekday: string; weekend: boolean; holiday: string; week: number; today: boolean }
interface Toast { tone: "good" | "warning" | "critical"; text: string; details?: string[]; undo?: boolean }

const EMPTY_ROW: RowInfo = { codes: {}, manual: new Set(), colo: new Map(), over: new Set(), absent: new Set(), issues: new Map(), hours: null, notPlanned: false, dispatcher: false, noWish: false, added: false };
const isoWeek = (date: Date) => {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  return Math.ceil(((day.getTime() - Date.UTC(day.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
};
const hoursText = (value: number, isGerman: boolean) => value.toLocaleString(isGerman ? "de-DE" : "en-GB", { maximumFractionDigits: 1 });

/** One line of the plan. Only lines whose content or selection changed are drawn again. */
const PlanRow = memo(function PlanRow({ name, info, columns, selected, own, marked, isGerman }: {
  name: string; info: RowInfo; columns: Column[]; selected: string; own: boolean; marked: boolean; isGerman: boolean;
}) {
  const chosen = new Set(selected ? selected.split(",").map(Number) : []);
  return (
    <tr className={`${own ? "is-own" : ""} ${marked ? "is-marked" : ""}`}>
      <th scope="row" data-name={name} title={isGerman ? "Zeile hervorheben" : "Highlight row"}>
        <span className="plan-name">{name}{own ? <em>{isGerman ? "Du" : "You"}</em> : null}{info.dispatcher ? <em title="Dispatcher">DP</em> : null}{info.added ? <em>{isGerman ? "Zusatz" : "Added"}</em> : null}</span>
        {info.notPlanned ? <small>{isGerman ? "ohne Stundenplanung" : "not in hours planning"}</small>
          : info.hours ? <small>{hoursText(info.hours.actual, isGerman)} {isGerman ? "von" : "of"} {hoursText(info.hours.target, isGerman)} {isGerman ? "Std." : "h"} <b className={info.hours.balance < -0.05 ? "is-minus" : ""}>{info.hours.balance > 0 ? "+" : ""}{hoursText(info.hours.balance, isGerman)}</b>{info.noWish ? <i>{isGerman ? " · keine Wünsche" : " · no wishes"}</i> : null}</small> : null}
      </th>
      {columns.map(({ day, weekend, holiday }) => {
        const code = info.codes[day] || "";
        const notes = info.issues.get(day);
        const colo = info.colo.get(day);
        const absent = !code && info.absent.has(day);
        const title = [code || (absent ? (isGerman ? "Abwesend" : "Absent") : (isGerman ? "Frei" : "Free")), info.manual.has(day) ? (isGerman ? "von Hand geändert" : "changed by hand") : "", info.over.has(day) ? (isGerman ? "zusätzliche Spätschicht über der Obergrenze (vom Admin erlaubt)" : "late shift above the maximum (allowed by the admin)") : "", colo !== undefined ? `Colo${colo ? `: ${colo}` : ""}` : "", ...(notes || [])].filter(Boolean).join("\n");
        return (
          <td key={day} data-k={keyOf(name, day)} title={title} aria-selected={chosen.has(day)} className={`${weekend || holiday ? "is-off" : ""} ${chosen.has(day) ? "is-selected" : ""} ${notes ? "has-issue" : ""}`}>
            {code ? <span className={`plan-code sh-${getShiftColorKind(code)} ${info.manual.has(day) ? "is-manual" : ""}`}>{code}</span> : absent ? <span className="plan-code sh-absent is-ghost">ABW</span> : <span className="plan-free">·</span>}
            {colo !== undefined ? <span className="plan-colo">Colo</span> : null}
            {info.over.has(day) ? <span className="plan-over">Ü</span> : null}
          </td>
        );
      })}
    </tr>
  );
});

/** The choice of the new shift: the same content in the right-click menu and in the bar at the bottom. */
function ShiftChoices({ groups, onPick, disabled }: { groups: Array<{ title: string; items: Array<{ code: string; label: string; text: string; kind: string }> }>; onPick: (code: string, exact: boolean) => void; disabled: boolean }) {
  const [more, setMore] = useState(false);
  return (
    <>{groups.map((group, index) => (index === 2 && !more ? (
      <div key={group.title} className="plan-choice-extra"><button type="button" aria-expanded={false} onClick={() => setMore(true)}><ChevronDown aria-hidden="true" />{group.title}</button></div>
    ) : (
      <div key={group.title} className="plan-choice-group" role="group" aria-label={group.title}>
        {index > 0 || groups.length > 1 ? <small>{group.title}</small> : null}
        <div>{group.items.map((item) => (
          <button key={item.code || "free"} type="button" disabled={disabled} onClick={() => onPick(item.code, index === 2)} title={item.text}>
            <span className={`plan-code sh-${item.kind}`}>{item.label}</span><span>{item.text}</span>
          </button>
        ))}</div>
      </div>
    )))}</>
  );
}

export function DraftEditor({ draft, isGerman, userName, canEdit = true, planner = false, onlyEmployees, onSaved, onReload }: {
  draft: EditorDraft; isGerman: boolean; userName?: string; canEdit?: boolean;
  /** Planners also see missing wishes and may set Colo marks. */
  planner?: boolean; onlyEmployees?: Set<string>;
  onSaved: (draft: any) => void; onReload: () => void | Promise<void>;
}) {
  const de = isGerman;
  const editable = canEdit && draft.status !== "activated";
  const [year, month] = draft.month.split("-").map(Number);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const anchor = useRef<Cell | null>(null);
  const cursor = useRef<Cell | null>(null);
  const [multi, setMulti] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [pending, setPending] = useState<Map<string, string>>(new Map());
  const [issues, setIssues] = useState<DraftIssue[]>([]);
  const [showIssues, setShowIssues] = useState(false);
  const [undoStack, setUndoStack] = useState<SavedChange[][]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [marked, setMarked] = useState<string | null>(null);
  const [pointed, setPointed] = useState<{ from: number; to: number } | null>(null);
  const [touch] = useState(() => window.matchMedia("(hover: none), (pointer: coarse), (max-width: 640px)").matches);
  const [search, setSearch] = useState("");
  const saving = pending.size > 0;

  useEffect(() => { setSelection(new Set()); setMenu(null); setUndoStack([]); setToast(null); setMarked(null); setPointed(null); setIssues([]); anchor.current = null; }, [draft.id]);
  useEffect(() => {
    let live = true;
    readIssues(draft.id).then((found) => { if (live) setIssues(found); }).catch(() => undefined);
    return () => { live = false; };
  }, [draft.id]);
  useEffect(() => {
    if (!toast || toast.details?.length || toast.tone === "critical") return undefined;
    const timer = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const columns = useMemo<Column[]>(() => {
    const holidays = getHessenHolidayMap(year, de ? "de" : "en");
    const now = new Date();
    return Array.from({ length: new Date(year, month, 0).getDate() }, (_, index) => {
      const date = new Date(year, month - 1, index + 1);
      return { day: index + 1, weekday: date.toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "short" }).replace(".", ""), weekend: [0, 6].includes(date.getDay()), holiday: holidays[`${draft.month}-${String(index + 1).padStart(2, "0")}`] || "", week: isoWeek(date), today: date.toDateString() === now.toDateString() };
    });
  }, [de, draft.month, month, year]);
  const weeks = useMemo(() => columns.reduce<Array<{ week: number; span: number }>>((list, column) => {
    const last = list[list.length - 1];
    if (last?.week === column.week) last.span += 1; else list.push({ week: column.week, span: 1 });
    return list;
  }, []), [columns]);

  const rows = useMemo(() => {
    const map = new Map<string, RowInfo>();
    const snapshot = draft.config_snapshot || {};
    const row = (name: string) => {
      let entry = map.get(name);
      if (!entry) { entry = { ...EMPTY_ROW, codes: {}, manual: new Set(), colo: new Map(), over: new Set(), absent: new Set(), issues: new Map() }; map.set(name, entry); }
      return entry;
    };
    for (const name of Object.keys(draft.fairness || {})) {
      const hours = draft.fairness![name];
      const target = Number(hours?.targetHours);
      const actual = Number(hours?.actualHours) || 0;
      row(name).hours = Number.isFinite(target) ? { target, actual, balance: actual - target } : null;
    }
    for (const shift of draft.shifts_json || []) {
      const entry = row(shift.employee_name);
      entry.codes[Number(shift.day)] = shift.shift_code;
      if (shift.manual_override) entry.manual.add(Number(shift.day));
    }
    for (const [key, code] of pending) { const cell = cellOf(key); row(cell.employee).codes[cell.day] = code; }
    for (const absence of draft.absences || []) {
      const from = String(absence.start_date).slice(0, 10);
      const to = String(absence.end_date).slice(0, 10);
      const entry = row(absence.employee_name);
      for (const { day } of columns) { const date = `${draft.month}-${String(day).padStart(2, "0")}`; if (from <= date && date <= to) entry.absent.add(day); }
    }
    for (const [key, mark] of buildColoMarkLookup(snapshot.coloAssignments)) {
      const cut = key.lastIndexOf("|");
      if (key.slice(cut + 1, cut + 8) === draft.month) row(key.slice(0, cut)).colo.set(Number(key.slice(cut + 9)), mark.comment);
    }
    for (const entry of snapshot.planReport?.lateOverflow || []) map.get(entry.employee)?.over.add(Number(entry.day));
    for (const issue of issues) if (issue.employee) { const entry = map.get(issue.employee); if (entry) entry.issues.set(issue.day, [...(entry.issues.get(issue.day) || []), issueText(issue, de)]); }
    for (const name of snapshot.excludedEmployeeNames || []) { const entry = map.get(name); if (entry) { entry.notPlanned = true; entry.hours = null; } }
    for (const person of draft.manual_employees || []) row(person.employee_name).added = true;
    if (planner) for (const wish of draft.wish_status || []) { const entry = map.get(wish.employee_name); if (entry) entry.noWish = !wish.submitted; }
    const first = snapshot.dispatcherConfig?.priorities?.[0];
    if (first) for (const [name, entry] of map) entry.dispatcher = isColoEmployee(name, [first]) && Object.values(entry.codes).some((code) => code.startsWith("E"));
    return map;
  }, [columns, de, draft, issues, pending, planner]);

  const own = useMemo(() => [...rows.keys()].find((name) => userName && sameName(name, userName)) || null, [rows, userName]);
  const employees = useMemo(() => [...rows.keys()]
    .filter((name) => (!onlyEmployees || onlyEmployees.has(name)) && name.toLocaleLowerCase("de-DE").includes(search.trim().toLocaleLowerCase("de-DE")))
    .sort((left, right) => Number(right === own) - Number(left === own) || left.localeCompare(right, "de")), [onlyEmployees, own, rows, search]);

  /* staffing of each day: the reason why a day needs help */
  const definitions = useMemo<Definition[]>(() => (Array.isArray(draft.config_snapshot?.shiftDefinitions) ? draft.config_snapshot.shiftDefinitions : []).filter((entry: Definition) => entry.code && entry.code !== "NK"), [draft.config_snapshot?.shiftDefinitions]);
  const staffing = useMemo(() => {
    const type = new Map(definitions.map((entry) => [String(entry.code).toUpperCase(), String(entry.type)]));
    const counts = { early: columns.map(() => 0), late: columns.map(() => 0), night: columns.map(() => 0) };
    for (const info of rows.values()) for (const [day, code] of Object.entries(info.codes)) { const kind = type.get(String(code).toUpperCase()); if (kind && kind in counts) counts[kind as keyof typeof counts][Number(day) - 1] += 1; }
    const state = new Map(issues.filter((issue) => !issue.employee).map((issue) => [`${issue.type}|${issue.day}`, issue]));
    return { counts, state };
  }, [columns, definitions, issues, rows]);

  /* selection */
  const cells = useMemo(() => [...selection].map(cellOf), [selection]);
  const selectedOf = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const cell of cells) map.set(cell.employee, [...(map.get(cell.employee) || []), cell.day]);
    return map;
  }, [cells]);
  const clear = useCallback(() => { setSelection(new Set()); setMenu(null); setMulti(false); anchor.current = null; cursor.current = null; }, []);
  const pick = (cell: Cell, mode: "single" | "range" | "toggle") => {
    const key = keyOf(cell.employee, cell.day);
    setMenu(null);
    cursor.current = cell;
    if (mode === "range" && anchor.current) { setSelection(new Set(rangeBetween(anchor.current, cell, employees))); return; }
    anchor.current = cell;
    setSelection((current) => {
      if (mode === "toggle") { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; }
      return current.size === 1 && current.has(key) ? new Set() : new Set([key]);
    });
  };
  const keyAt = (target: EventTarget | null) => (target as HTMLElement | null)?.closest?.<HTMLElement>("td[data-k]")?.dataset.k;
  const onTableClick = (event: React.MouseEvent) => {
    const name = (event.target as HTMLElement).closest<HTMLElement>("th[data-name]")?.dataset.name;
    if (name) { setMarked((current) => (current === name ? null : name)); return; }
    const key = keyAt(event.target);
    if (!key || !editable) return;
    pick(cellOf(key), event.shiftKey ? "range" : event.ctrlKey || event.metaKey || multi ? "toggle" : "single");
  };
  const onTableMenu = (event: React.MouseEvent) => {
    const key = keyAt(event.target);
    if (!key || !editable) return;
    event.preventDefault();
    if (event.shiftKey && anchor.current) setSelection(new Set(rangeBetween(anchor.current, cellOf(key), employees)));
    else if (!selection.has(key)) { anchor.current = cellOf(key); cursor.current = anchor.current; setSelection(new Set([key])); }
    setMenu({ x: event.clientX, y: event.clientY });
  };
  const table = useRef<HTMLTableElement>(null);
  const onTableKey = (event: React.KeyboardEvent) => {
    if (!editable || !cursor.current) return;
    const step = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } as Record<string, [number, number]>)[event.key];
    const element = () => [...(table.current?.querySelectorAll<HTMLElement>("td[data-k]") || [])].find((cell) => cell.dataset.k === keyOf(cursor.current!.employee, cursor.current!.day));
    if (step) {
      event.preventDefault();
      const row = Math.min(Math.max(employees.indexOf(cursor.current.employee) + step[0], 0), employees.length - 1);
      const next = { employee: employees[row], day: Math.min(Math.max(cursor.current.day + step[1], 1), columns.length) };
      cursor.current = next;
      if (event.shiftKey && anchor.current) setSelection(new Set(rangeBetween(anchor.current, next, employees)));
      else { anchor.current = next; setSelection(new Set([keyOf(next.employee, next.day)])); }
      element()?.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else if (event.key === "Enter" && selection.size > 0) {
      event.preventDefault();
      const box = element()?.getBoundingClientRect();
      if (box) setMenu({ x: box.right, y: box.bottom });
    } else if ((event.key === "Delete" || event.key === "Backspace") && selection.size > 0) { event.preventDefault(); void apply(cells.map((cell) => ({ ...cell, code: "" }))); }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { if (menu) setMenu(null); else clear(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [clear, menu]);

  /* saving */
  const codeAt = (cell: Cell) => rows.get(cell.employee)?.codes[cell.day] || "";
  const send = async (changes: CellChange[], undoing: boolean) => {
    const real = changes.filter((change) => change.shiftCode !== change.previous);
    setMenu(null);
    if (real.length === 0) { clear(); return; }
    setPending(new Map(real.map((change) => [keyOf(change.employeeName, change.day), change.shiftCode])));
    setToast(null);
    try {
      const result = await saveCells(draft.id, real);
      onSaved(result.draft);
      setIssues(result.issues);
      setUndoStack((stack) => (undoing ? stack.slice(0, -1) : [...stack.slice(-29), result.changes]));
      const details = result.newIssues.map((issue) => issueText(issue, de));
      const count = result.changes.length;
      const what = undoing ? (de ? "Zurückgenommen" : "Taken back") : count === 1 ? (de ? "Gespeichert: 1 Tag geändert" : "Saved: 1 day changed") : (de ? `Gespeichert: ${count} Tage geändert` : `Saved: ${count} days changed`);
      setToast(details.length > 0 ? { tone: "warning", text: de ? `${what}. Bitte beachte:` : `${what}. Please note:`, details, undo: !undoing } : { tone: "good", text: what, undo: !undoing });
      clear();
    } catch (error: any) {
      setToast({ tone: "critical", text: errorOf(error, de ? "Die Änderung konnte nicht gespeichert werden." : "The change could not be saved.") });
      if (error?.response?.data?.code === "DRAFT_CHANGED") { clear(); if (undoing) setUndoStack((stack) => stack.slice(0, -1)); await onReload(); readIssues(draft.id).then(setIssues).catch(() => undefined); }
    } finally { setPending(new Map()); }
  };
  const apply = (targets: Array<Cell & { code: string }>) => send(targets.map((cell) => ({ employeeName: cell.employee, day: cell.day, shiftCode: cell.code, previous: codeAt(cell) })), false);
  const codes = useMemo(() => new Set(definitions.map((entry) => String(entry.code).toUpperCase())), [definitions]);
  const choose = (code: string, exact: boolean) => void apply(cells.map((cell) => ({ ...cell, code: exact ? code : codeForDay(code, columns[cell.day - 1].weekend, codes) })));
  const undo = () => { const last = undoStack[undoStack.length - 1]; if (last) void send(last.map((change) => ({ employeeName: change.employeeName, day: change.day, shiftCode: change.before, previous: change.after })), true); };
  const canSwap = cells.length === 2 && codeAt(cells[0]) !== codeAt(cells[1]);
  const swap = () => void apply([{ ...cells[0], code: codeAt(cells[1]) }, { ...cells[1], code: codeAt(cells[0]) }]);
  const coloOn = cells.length > 0 && cells.every((cell) => rows.get(cell.employee)?.colo.has(cell.day));
  const toggleColo = async () => {
    setMenu(null);
    try {
      let next: any = draft;
      for (const cell of cells) if (coloOn || codeAt(cell)) { const result = await setColo(draft.id, cell.employee, cell.day, !coloOn); next = { ...draft, config_snapshot: { ...draft.config_snapshot, coloAssignments: result.coloAssignments } }; }
      onSaved(next);
      clear();
    } catch (error) { setToast({ tone: "critical", text: errorOf(error, de ? "Die Colo-Markierung konnte nicht gespeichert werden." : "The Colo mark could not be saved.") }); }
  };

  const groups = useMemo(() => {
    const onlyWeekend = cells.length > 0 && cells.every((cell) => columns[cell.day - 1]?.weekend);
    const names: Record<string, string> = de ? { early: "Früh", late: "Spät", night: "Nacht", special: "Sonder" } : { early: "Early", late: "Late", night: "Night", special: "Special" };
    const item = (entry: Definition) => ({ code: String(entry.code), label: String(entry.code), kind: getShiftColorKind(String(entry.code)), text: `${names[String(entry.type)] || ""}${entry.startTime && entry.endTime ? ` ${entry.startTime}–${entry.endTime}` : ""}` });
    const base = ["E1", "E2", "L1", "L2", "N", "DBS"];
    const seen = new Set<string>();
    const main = base.flatMap((code) => {
      const actual = codeForDay(code, onlyWeekend, codes);
      const entry = definitions.find((definition) => definition.code === actual);
      if (!entry || seen.has(actual)) return [];
      seen.add(actual);
      return [{ ...item(entry), code }];
    });
    const more = definitions.filter((entry) => !seen.has(String(entry.code)) && !(base.includes(String(entry.code)) && onlyWeekend === false)).map(item);
    return [
      { title: de ? "Neue Schicht" : "New shift", items: main },
      { title: de ? "Nicht im Dienst" : "Off duty", items: [{ code: "", label: "–", kind: "neutral", text: de ? "Frei" : "Free" }, { code: "ABW", label: "ABW", kind: "absent", text: de ? "Abwesend" : "Absent" }, { code: "SEMINAR", label: "SEM", kind: "absent", text: "Seminar" }] },
      ...(more.length > 0 ? [{ title: de ? "Weitere Schichten" : "More shifts", items: more }] : []),
    ];
  }, [cells, codes, columns, de, definitions]);

  const selectionText = (() => {
    const people = [...selectedOf.keys()];
    const days = describeDays(cells.map((cell) => cell.day), de);
    const monthName = new Date(year, month - 1, 1).toLocaleDateString(de ? "de-DE" : "en-GB", { month: "long" });
    return people.length === 1 ? `${people[0]} · ${days} ${monthName}` : `${people.length} ${de ? "Personen" : "people"} · ${days} ${monthName}`;
  })();
  const now = [...new Set(cells.map((cell) => codeAt(cell) || (de ? "frei" : "free")))].slice(0, 4).join(", ");

  /* menu position: next to the pointer, always completely visible */
  const menuBox = useRef<HTMLDivElement>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    if (!menu || !menuBox.current) return;
    const { offsetWidth: width, offsetHeight: height } = menuBox.current;
    setMenuStyle({ left: Math.max(8, Math.min(menu.x + 4, window.innerWidth - width - 8)), top: Math.max(8, Math.min(menu.y + 4, window.innerHeight - height - 8)) });
    menuBox.current.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [menu]);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (event: Event) => { if (!menuBox.current?.contains(event.target as Node)) setMenu(null); };
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { document.removeEventListener("mousedown", close); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [menu]);
  const choices = <ShiftChoices groups={groups} disabled={saving} onPick={choose} />;
  const extras = (canSwap || planner) ? (
    <div className="plan-choice-extra">
      {canSwap ? <button type="button" disabled={saving} onClick={swap}><ArrowLeftRight aria-hidden="true" />{de ? "Diese beiden tauschen" : "Swap these two"}</button> : null}
      {planner && cells.some((cell) => coloOn || codeAt(cell)) ? <button type="button" disabled={saving} onClick={() => void toggleColo()}>{coloOn ? (de ? "Colo-Markierung entfernen" : "Remove Colo mark") : (de ? "Als Colo markieren" : "Mark as Colo")}</button> : null}
    </div>
  ) : null;
  const [helpRead, setHelpRead] = useState(() => { try { return localStorage.getItem("odin.drafts.helpRead") === "1"; } catch { return false; } });
  const rememberHelp = (read: boolean) => { setHelpRead(read); try { localStorage.setItem("odin.drafts.helpRead", read ? "1" : "0"); } catch { /* private mode */ } };
  const critical = issues.filter((issue) => issue.severity === "critical");
  // Staffing above the plan and open holidays are explained by the hints; the red list only holds broken rules and gaps.
  const showInPlan = ({ employee, day, to }: { employee?: string; day?: number; to?: number }) => {
    setSearch("");
    setMarked(employee || null);
    setPointed(!employee && day ? { from: day, to: to || day } : null);
    window.requestAnimationFrame(() => {
      const find = <T extends HTMLElement>(selector: string, test: (element: T) => boolean) => [...(table.current?.querySelectorAll<T>(selector) || [])].find(test);
      const target = employee ? find("th[data-name]", (element) => element.dataset.name === employee) : find("th[data-day]", (element) => element.dataset.day === String(day));
      if (!target) return;
      if (employee) { target.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }); return; }
      // The heading of a day is sticky, so the plan itself is brought into view and moved sideways to the day.
      const frame = target.closest<HTMLElement>(".plan-frame");
      frame?.scrollIntoView({ block: "start" });
      frame?.scrollTo({ left: target.offsetLeft - frame.clientWidth / 2 });
    });
  };

  return (
    <div className="ops-stack">
      {editable && !helpRead ? (
        <div className="plan-help">
          <MousePointerClick aria-hidden="true" />
          {touch ? <p><b>{de ? "Schicht ändern:" : "Change a shift:"}</b> {de ? "Tippe auf einen Tag und wähle unten die neue Schicht." : "Tap a day and choose the new shift at the bottom."} <b>{de ? "Mehrere Tage:" : "Several days:"}</b> {de ? "Tippe unten auf „Weitere Tage antippen“ und dann auf die anderen Tage." : "Tap “Tap more days” at the bottom, then the other days."}</p>
            : <p><b>{de ? "Schicht ändern:" : "Change a shift:"}</b> {de ? "Klicke mit der rechten Maustaste auf einen Tag und wähle die neue Schicht." : "Right-click a day and choose the new shift."} <b>{de ? "Mehrere Tage:" : "Several days:"}</b> {de ? "Klicke den ersten Tag an, halte die Umschalttaste (Shift) gedrückt und klicke den letzten an." : "Click the first day, hold Shift and click the last one."} {de ? "Mit Strg kommen einzelne Tage dazu." : "Ctrl adds single days."}</p>}
          <button type="button" className="ops-btn is-quiet" onClick={() => rememberHelp(true)}>{de ? "Verstanden" : "Got it"}</button>
        </div>
      ) : draft.status === "activated" ? <OpsNotice tone="info">{de ? "Dieser Entwurf ist bereits der aktive Schichtplan. Änderungen macht die Planung direkt im Schichtplan." : "This draft is already the active shift plan. Changes are made in the shift plan itself."}</OpsNotice> : null}

      <div className="ops-bar">
        <label className="plan-search"><Search aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={de ? "Person suchen" : "Find a person"} aria-label={de ? "Person suchen" : "Find a person"} /></label>
        <div className="ops-intro-action">
          {editable && helpRead ? <OpsButton kind="quiet" icon={MousePointerClick} onClick={() => rememberHelp(false)}>{de ? "So änderst du Schichten" : "How to change shifts"}</OpsButton> : null}
          {critical.length > 0 ? <OpsButton kind="danger" icon={AlertTriangle} aria-expanded={showIssues} onClick={() => setShowIssues((open) => !open)}>{de ? `${critical.length} offene ${critical.length === 1 ? "Stelle" : "Stellen"}` : `${critical.length} open ${critical.length === 1 ? "issue" : "issues"}`}</OpsButton>
            : null}
          {editable ? <OpsButton kind="plain" icon={Undo2} disabled={undoStack.length === 0 || saving} onClick={undo}>{de ? "Rückgängig" : "Undo"}</OpsButton> : null}
        </div>
      </div>
      {showIssues && critical.length > 0 ? (
        <div className="ops-card ops-card-pad plan-issues">
          <h2 className="ops-h2">{de ? "Was an diesem Entwurf noch nicht passt" : "What does not fit in this draft yet"}</h2>
          <p className="ops-muted">{de ? "Klicke auf eine Zeile, um den Tag im Plan zu sehen." : "Click a line to see the day in the plan."}</p>
          <ul>{critical.map((issue, index) => <li key={index}><button type="button" className="tone-critical" onClick={() => {
            const name = issue.employee || employees[0];
            setSearch("");
            window.requestAnimationFrame(() => {
              [...(table.current?.querySelectorAll<HTMLElement>(issue.employee ? "td[data-k]" : "th[data-day]") || [])].find((cell) => (issue.employee ? cell.dataset.k === keyOf(name, issue.day) : cell.dataset.day === String(issue.day)))?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
            });
            if (issue.employee && editable) { anchor.current = { employee: name, day: issue.day }; cursor.current = anchor.current; setSelection(new Set([keyOf(name, issue.day)])); }
          }}><i aria-hidden="true" />{issueText(issue, de)}</button></li>)}</ul>
        </div>
      ) : null}

      <DraftHints draftId={draft.id} month={draft.month} revision={draft.shifts_json} isGerman={de} onShow={showInPlan} />

      <div className={`plan-frame ${editable ? "is-editable" : ""}`}>
        <table ref={table} className={`plan-table ${marked ? "has-marked" : ""}`} tabIndex={editable ? 0 : undefined} aria-multiselectable={editable || undefined} onMouseDown={(event) => { if (event.shiftKey) event.preventDefault(); }} onClick={onTableClick} onContextMenu={onTableMenu} onKeyDown={onTableKey}>
          <thead>
            <tr className="plan-weeks"><th rowSpan={2}>{de ? "Mitarbeitende" : "Employees"}</th>{weeks.map(({ week, span }) => <th key={week} colSpan={span}>{span > 1 ? `${de ? "KW" : "Wk"} ${week}` : week}</th>)}</tr>
            <tr className="plan-days">{columns.map((column) => <th key={column.day} data-day={column.day} title={column.holiday || undefined} className={`${column.weekend ? "is-off" : ""} ${column.holiday ? "is-holiday" : ""} ${column.today ? "is-today" : ""} ${pointed && column.day >= pointed.from && column.day <= pointed.to ? "is-pointed" : ""}`}><small>{column.weekday}</small>{column.day}</th>)}</tr>
          </thead>
          <tbody>{employees.map((name) => <PlanRow key={name} name={name} info={rows.get(name) || EMPTY_ROW} columns={columns} selected={(selectedOf.get(name) || []).join(",")} own={name === own} marked={name === marked} isGerman={de} />)}</tbody>
          <tfoot>{(["early", "late", "night"] as const).map((type) => (
            <tr key={type}><th scope="row"><i className={`sh-${type}`} aria-hidden="true" />{de ? { early: "Personen Früh", late: "Personen Spät", night: "Personen Nacht" }[type] : { early: "People early", late: "People late", night: "People night" }[type]}</th>
              {columns.map(({ day }) => { const issue = staffing.state.get(`${type}|${day}`); return <td key={day} title={issue ? issueText(issue, de) : undefined} className={issue ? (issue.severity === "critical" ? "is-short" : issue.severity === "info" ? "is-open" : "is-over") : ""}>{staffing.counts[type][day - 1]}</td>; })}</tr>
          ))}</tfoot>
        </table>
        {employees.length === 0 ? <p className="plan-none">{de ? "Keine Person gefunden." : "Nobody found."}</p> : null}
      </div>
      <ul className="ops-legend plan-legend">
        <li><i className="sh-early" />{de ? "Frühschicht (E)" : "Early (E)"}</li><li><i className="sh-late" />{de ? "Spätschicht (L)" : "Late (L)"}</li><li><i className="sh-night" />{de ? "Nachtschicht (N)" : "Night (N)"}</li><li><i className="sh-special" />{de ? "Sonderschicht (DBS)" : "Special shift (DBS)"}</li><li><i className="sh-absent" />{de ? "Abwesend, Seminar" : "Absent, seminar"}</li>
        <li><span className="plan-code sh-early is-manual">E1</span>{de ? "von Hand geändert" : "changed by hand"}</li><li><span className="plan-legend-issue" />{de ? "passt noch nicht" : "does not fit yet"}</li>
        {[...rows.values()].some((info) => info.over.size > 0) ? <li><span className="plan-over is-static">Ü</span>{de ? "zusätzliche Spätschicht" : "extra late shift"}</li> : null}
      </ul>

      {!menu && selection.size > 0 ? <div className="plan-bar-space" aria-hidden="true" /> : null}
      {menu && selection.size > 0 ? createPortal(
        <div ref={menuBox} className="plan-menu" style={menuStyle} role="menu" onContextMenu={(event) => event.preventDefault()}>
          <header><b>{selectionText}</b><small>{cells.length > 1 ? `${cells.length} ${de ? "Tage" : "days"} · ` : ""}{de ? "aktuell" : "now"} {now}</small></header>
          {choices}{extras}
        </div>, document.getElementById("root") ?? document.body) : null}
      {!menu && selection.size > 0 ? createPortal(
        <div className="plan-actionbar" role="region" aria-label={de ? "Ausgewählte Tage ändern" : "Change selected days"}>
          <header><b>{selectionText}</b><small>{cells.length > 1 ? `${cells.length} ${de ? "Tage ausgewählt" : "days selected"}` : (de ? "1 Tag ausgewählt" : "1 day selected")} · {de ? "aktuell" : "now"} {now}</small>
            <button type="button" className="plan-multi" aria-pressed={multi} onClick={() => setMulti((on) => !on)}>{de ? "Weitere Tage antippen" : "Tap more days"}</button>
            <button type="button" className="ops-icon-btn" onClick={clear} aria-label={de ? "Auswahl aufheben" : "Clear selection"} title={de ? "Auswahl aufheben" : "Clear selection"}><X /></button></header>
          <div className="plan-actionbar-choices">{choices}{extras}</div>
        </div>, document.getElementById("root") ?? document.body) : null}
      {toast ? createPortal(
        <div className={`plan-toast tone-${toast.tone}`} role={toast.tone === "critical" ? "alert" : "status"}>
          {toast.tone === "good" ? <CheckCircle2 aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
          <div><b>{toast.text}</b>{toast.details?.length ? <ul>{toast.details.slice(0, 5).map((text) => <li key={text}>{text}</li>)}{toast.details.length > 5 ? <li>{de ? `und ${toast.details.length - 5} weitere` : `and ${toast.details.length - 5} more`}</li> : null}</ul> : null}</div>
          {toast.undo && undoStack.length > 0 ? <button type="button" className="ops-btn is-quiet" onClick={undo}>{de ? "Rückgängig" : "Undo"}</button> : null}
          <button type="button" className="ops-icon-btn" onClick={() => setToast(null)} aria-label={de ? "Schließen" : "Close"}><X /></button>
        </div>, document.getElementById("root") ?? document.body) : null}
    </div>
  );
}
