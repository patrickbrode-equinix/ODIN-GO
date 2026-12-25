import type { CSSProperties } from "react";

export type ShiftColorKind = "early" | "late" | "night" | "special" | "absent" | "neutral";

/**
 * One colour per kind of shift, everywhere in the app (tokens --sh-* in styles/ops.css, light and dark).
 * The four colours were checked for colour blindness; the shift code is always written next to the colour.
 */
const styleOf = (kind: ShiftColorKind): CSSProperties => ({ backgroundColor: `var(--sh-${kind})`, borderColor: `var(--sh-${kind})`, color: `var(--sh-${kind}-ink)` });

export function getShiftColorKind(code: string): ShiftColorKind {
  const value = String(code || "").trim().toUpperCase();
  if (["FS", "ABW", "S", "SEMINAR", "OFF", "K", "U", "URLAUB", "KRANK", "VACATION", "SICK", "TRAINING"].includes(value)) return "absent";
  if (/^(E|HE)/.test(value)) return "early";
  if (/^(L|HL)/.test(value)) return "late";
  if (/^N/.test(value)) return "night";
  if (/^DBS/.test(value)) return "special";
  return "neutral";
}

export function getShiftColorStyle(code: string): CSSProperties {
  return styleOf(getShiftColorKind(code));
}

export const SHIFT_COLOR_LEGEND = [
  { label: "Frühschicht", code: "E", kind: "early" as const },
  { label: "Spätschicht", code: "L", kind: "late" as const },
  { label: "Nachtschicht", code: "N", kind: "night" as const },
  { label: "Abwesend", code: "ABW", kind: "absent" as const },
];

export function getShiftKindStyle(kind: ShiftColorKind): CSSProperties {
  return styleOf(kind);
}
