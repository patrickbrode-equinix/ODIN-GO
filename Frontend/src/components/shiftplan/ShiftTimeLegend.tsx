import { getShiftColorStyle, getShiftKindStyle } from "./shiftColors";
import type { ShiftTimeMap } from "../../utils/shiftTimes";

const CORE_SHIFT_CODES = ["E1", "E2", "L1", "L2", "N"] as const;

const DEFAULT_SHIFT_TIMES: Record<(typeof CORE_SHIFT_CODES)[number], string> = {
  E1: "06:30-15:30",
  E2: "07:00-16:00",
  L1: "13:00-22:00",
  L2: "15:00-00:00",
  N: "21:15-06:45",
};

type ShiftTimeLegendProps = {
  shiftTimes?: ShiftTimeMap;
  className?: string;
  compact?: boolean;
  /** show the heading "Schichtzeiten" before the chips */
  showTitle?: boolean;
  /** plan page: explains every colour of the table in one line */
  full?: boolean;
  isGerman?: boolean;
};

export function ShiftTimeLegend({ shiftTimes = {}, className = "", compact = false, showTitle = false, full = false, isGerman = true }: ShiftTimeLegendProps) {
  const loaded = Object.keys(shiftTimes).length > 0;
  // Times come from the shift definitions (admin settings). The built-in defaults are shown only while nothing is loaded.
  const visibleCodes = loaded
    ? CORE_SHIFT_CODES.filter((code) => Boolean(shiftTimes[code]))
    : CORE_SHIFT_CODES;
  if (full) {
    return (
      <div className="plan-key" aria-label={isGerman ? "Bedeutung der Farben und Schichtzeiten" : "Meaning of the colours and shift times"}>
        {visibleCodes.map((code) => <span key={code}><i style={getShiftColorStyle(code)}>{code}</i>{loaded ? shiftTimes[code] : DEFAULT_SHIFT_TIMES[code]}</span>)}
        <span><i style={getShiftKindStyle("absent")}>ABW</i>{isGerman ? "abwesend" : "absent"}</span>
        <span><i style={getShiftKindStyle("special")}>DBS</i>DBS</span>
        <span><i className="colo-mark">Colo</i>{isGerman ? "Einsatz in der Colo" : "Colo assignment"}</span>
      </div>
    );
  }
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`} aria-label="Schichtzeiten">
      {showTitle ? <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Schichtzeiten (aktuell):</span> : null}
      {visibleCodes.map((code) => (
        <span
          key={code}
          style={getShiftColorStyle(code)}
          className={`inline-flex items-center gap-1 rounded-md border font-bold ${compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-1 text-[10px]"}`}
        >
          <strong>{code}</strong>
          <span className="whitespace-nowrap">{loaded ? shiftTimes[code] : DEFAULT_SHIFT_TIMES[code]}</span>
        </span>
      ))}
    </div>
  );
}
