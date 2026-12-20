/* ================================================ */
/* Quick absence entry from the employee name        */
/* Right-click on a name -> "Abwesenheit einfügen"   */
/* -> type + von/bis, one absence for the range.     */
/* ================================================ */

import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Button } from "../ui/button";
import { createAbsence, type Absence } from "../../api/absences";
import { FieldHelp } from "../ui/FieldHelp";

const TYPE_OPTIONS: Array<{ value: Absence["type"]; de: string; en: string }> = [
  { value: "VACATION", de: "Urlaub", en: "Vacation" },
  { value: "SICK", de: "Krank", en: "Sick" },
  { value: "TRAINING", de: "Seminar / Schulung", en: "Seminar / training" },
  { value: "OFFSITE", de: "Extern / Dienstreise", en: "Off-site" },
  { value: "ABSENT", de: "Abwesend", en: "Absent" },
];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Calendar days and Mon–Fri working days in an inclusive ISO date range. */
function countDays(from: string, to: string): { calendar: number; weekdays: number } {
  if (!from || !to || to < from) return { calendar: 0, weekdays: 0 };
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  let calendar = 0;
  let weekdays = 0;
  for (let time = start.getTime(); time <= end.getTime(); time += 86_400_000) {
    const dow = new Date(time).getUTCDay();
    calendar += 1;
    if (dow !== 0 && dow !== 6) weekdays += 1;
  }
  return { calendar, weekdays };
}

export function AbsenceQuickDialog({ employeeName, year, monthIndex1, isGerman, onClose, onSaved }: {
  employeeName: string | null;
  year: number;
  /** 1-based month that is currently shown; the default range starts on its first day. */
  monthIndex1: number;
  isGerman: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [type, setType] = useState<Absence["type"]>("VACATION");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!employeeName) return;
    const firstDay = `${year}-${pad2(monthIndex1)}-01`;
    setType("VACATION");
    setFrom(firstDay);
    setTo(firstDay);
    setNote("");
    setError(null);
  }, [employeeName, year, monthIndex1]);

  const counts = useMemo(() => countDays(from, to), [from, to]);

  async function save() {
    if (!employeeName || saving) return;
    if (!from || !to) {
      setError(isGerman ? "Bitte Von- und Bis-Datum angeben." : "Please enter a start and an end date.");
      return;
    }
    if (to < from) {
      setError(isGerman ? "Das Bis-Datum liegt vor dem Von-Datum." : "The end date is before the start date.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createAbsence({
        employee_name: employeeName,
        start_date: from,
        end_date: to,
        type,
        note: note.trim() || "Via Schichtplan (Rechtsklick)",
      });
      await onSaved();
      onClose();
    } catch (err) {
      console.error("ABSENCE QUICK CREATE ERROR:", err);
      setError(isGerman ? "Abwesenheit konnte nicht gespeichert werden." : "The absence could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const inputCls = "w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground";

  return (
    <Dialog open={Boolean(employeeName)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isGerman ? "Abwesenheit einfügen" : "Insert absence"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2 text-sm">
          <div><span className="text-muted-foreground">{isGerman ? "Mitarbeiter:" : "Employee:"}</span> <strong>{employeeName}</strong></div>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">{isGerman ? "Art" : "Type"}<FieldHelp text={isGerman ? "Die Art der Abwesenheit, z. B. Urlaub, Krank oder Seminar. Sie erscheint so im Schichtplan." : "The type of absence, e.g. vacation, sick or training. It is shown this way in the shift plan."} /></span>
            <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as Absence["type"])}>
              {TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{isGerman ? option.de : option.en}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">{isGerman ? "Von" : "From"}<FieldHelp text={isGerman ? "Der erste Tag der Abwesenheit. Standardmäßig ist es der 1. des angezeigten Monats." : "The first day of the absence. By default it is the 1st of the month shown."} /></span>
              <input type="date" className={inputCls} value={from} onChange={(e) => { setFrom(e.target.value); if (!to || e.target.value > to) setTo(e.target.value); }} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">{isGerman ? "Bis (inklusive)" : "To (inclusive)"}<FieldHelp text={isGerman ? "Der letzte Tag der Abwesenheit. Dieser Tag zählt noch mit dazu." : "The last day of the absence. This day is included."} /></span>
              <input type="date" className={inputCls} min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          <div className="text-xs text-muted-foreground">
            {isGerman
              ? `${counts.calendar} Kalendertage, davon ${counts.weekdays} Werktage (Mo–Fr).`
              : `${counts.calendar} calendar days, ${counts.weekdays} weekdays (Mon–Fri).`}
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">{isGerman ? "Notiz (optional)" : "Note (optional)"}<FieldHelp text={isGerman ? "Ein kurzer Hinweis zur Abwesenheit. Bleibt das Feld leer, wird automatisch „Via Schichtplan (Rechtsklick)“ eingetragen." : "A short remark about the absence. If left empty, „Via Schichtplan (Rechtsklick)“ is entered automatically."} /></span>
            <input type="text" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </label>
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{isGerman ? "Abbrechen" : "Cancel"}</Button>
          <FieldHelp text={isGerman ? "Schließt das Fenster, ohne eine Abwesenheit einzutragen." : "Closes the window without entering an absence."} />
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? (isGerman ? "Wird gespeichert…" : "Saving…") : (isGerman ? "Abwesenheit speichern" : "Save absence")}
          </Button>
          <FieldHelp text={isGerman ? "Trägt die Abwesenheit für alle Tage im gewählten Zeitraum ein. Dabei wird nichts anderes im Plan verändert." : "Enters the absence for all days in the chosen period. Nothing else in the plan is changed."} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
