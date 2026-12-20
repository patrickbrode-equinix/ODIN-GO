import { useMemo, useState } from "react";
import { CalendarDays, Loader2 } from "lucide-react";
import { FieldHelp } from "../ui/FieldHelp";

/* ------------------------------------------------------------------ */
/* Tagesansicht für Schichtplan-Entwürfe: einen Tag wählen, dann jeder */
/* Person die Schicht für genau diesen Tag setzen. Kein Bearbeitungs-  */
/* modus nötig. Speichert über dieselbe Schnittstelle wie die Tabelle. */
/* ------------------------------------------------------------------ */

interface DayEditorShift { employee_name: string; day: number; shift_code: string }

export interface DraftDayEditorDraft {
  id: number;
  month: string;
  shifts_json?: DayEditorShift[] | null;
  fairness?: Record<string, unknown> | null;
  config_snapshot?: { shiftDefinitions?: Array<{ code?: string }> } | null;
}

const DEFAULT_CODES = ["E1", "E1SA", "E1WE", "E2SA", "E2WE", "L1", "L1WE", "N", "DBS", "FS", "ABW", "S"];

/** Verhindert doppelte Klicks: während eine Person gespeichert wird, ist ihre Zeile gesperrt. */
export default function DraftDayEditor({ draft, onCellChange, isGerman }: {
  draft: DraftDayEditorDraft;
  onCellChange: (employeeName: string, day: number, shiftCode: string) => Promise<void>;
  isGerman: boolean;
}) {
  const [year, month] = draft.month.split("-").map(Number);
  const numDays = new Date(year, month, 0).getDate();
  const todayDay = (() => {
    const now = new Date();
    return now.getFullYear() === year && now.getMonth() + 1 === month ? now.getDate() : 1;
  })();
  const [day, setDay] = useState(todayDay);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shiftOptions = useMemo(() => {
    const fromConfig = Array.isArray(draft.config_snapshot?.shiftDefinitions)
      ? draft.config_snapshot!.shiftDefinitions!.map((definition) => String(definition.code || "").trim()).filter(Boolean)
      : [];
    return Array.from(new Set([...fromConfig, ...DEFAULT_CODES]));
  }, [draft.config_snapshot?.shiftDefinitions]);

  // Alle Personen im Plan, auch wenn sie an diesem Tag frei sind.
  const employees = useMemo(() => {
    const names = new Set<string>([
      ...Object.keys(draft.fairness || {}),
      ...(draft.shifts_json || []).map((shift) => shift.employee_name),
    ]);
    return Array.from(names).filter(Boolean).sort((a, b) => a.localeCompare(b, "de"));
  }, [draft.fairness, draft.shifts_json]);

  const codeByEmployee = useMemo(() => {
    const map = new Map<string, string>();
    for (const shift of draft.shifts_json || []) {
      if (Number(shift.day) === day) map.set(shift.employee_name, shift.shift_code || "");
    }
    return map;
  }, [draft.shifts_json, day]);

  const weekdayOf = (d: number) => new Intl.DateTimeFormat(isGerman ? "de-DE" : "en-GB", { weekday: "short" }).format(new Date(year, month - 1, d));
  const isWeekend = (d: number) => {
    const wd = new Date(year, month - 1, d).getDay();
    return wd === 0 || wd === 6;
  };

  async function change(employee: string, code: string) {
    const key = `${employee}|${day}`;
    setSavingKey(key);
    setError(null);
    try {
      await onCellChange(employee, day, code);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || (isGerman ? "Änderung fehlgeschlagen" : "Change failed"));
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarDays className="h-4 w-4 text-indigo-300" />
        <h3 className="text-base font-bold text-foreground">
          {isGerman ? "Schichten einzelner Tage ändern" : "Change shifts of single days"}
        </h3>
        <FieldHelp text={isGerman
          ? "Wähle oben einen Tag. Darunter kannst du jeder Person die Schicht genau für diesen Tag setzen. Jede Änderung wird sofort gespeichert. „frei“ entfernt die Schicht."
          : "Pick a day above. Below you can set each person's shift for exactly that day. Every change is saved immediately. “free” removes the shift."} />
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label={isGerman ? "Tag auswählen" : "Pick a day"}>
        {Array.from({ length: numDays }, (_, index) => index + 1).map((d) => {
          const selected = d === day;
          return (
            <button key={d} type="button" aria-pressed={selected} onClick={() => setDay(d)}
              className={`min-w-[3.25rem] rounded-lg border px-2 py-1.5 text-center transition ${
                selected ? "border-indigo-400 bg-indigo-500/25 text-foreground" : isWeekend(d) ? "border-border/40 bg-muted/30 text-muted-foreground hover:text-foreground" : "border-border/40 text-muted-foreground hover:text-foreground"
              }`}>
              <div className="text-sm font-bold tabular-nums">{d}.</div>
              <div className="text-[10px] uppercase tracking-wide">{weekdayOf(d)}</div>
            </button>
          );
        })}
      </div>

      <div className="text-sm font-semibold text-foreground">
        {isGerman ? "Ausgewählt" : "Selected"}: {weekdayOf(day)} {String(day).padStart(2, "0")}.{String(month).padStart(2, "0")}.{year}
      </div>

      {error && <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}

      {employees.length === 0 ? (
        <p className="text-sm text-muted-foreground">{isGerman ? "Keine Personen im Entwurf." : "No people in this draft."}</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {employees.map((employee) => {
            const current = codeByEmployee.get(employee) || "";
            const saving = savingKey === `${employee}|${day}`;
            return (
              <li key={employee} className="flex items-center justify-between gap-3 rounded-xl border border-border/40 bg-background/50 px-3 py-2">
                <span className="min-w-0 truncate text-sm font-semibold text-foreground">{employee}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-300" />}
                  <select
                    value={current}
                    disabled={saving}
                    onChange={(event) => void change(employee, event.target.value)}
                    aria-label={`${employee} ${isGerman ? "Schicht am" : "shift on"} ${day}.`}
                    className="min-w-[7rem] rounded-lg border border-border/50 bg-background px-2 py-1.5 text-sm font-semibold text-foreground disabled:opacity-50"
                  >
                    <option value="">{isGerman ? "frei" : "free"}</option>
                    {shiftOptions.map((code) => <option key={code} value={code}>{code}</option>)}
                    {current && !shiftOptions.includes(current) && <option value={current}>{current}</option>}
                  </select>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
