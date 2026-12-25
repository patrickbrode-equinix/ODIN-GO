/** Codes that are no longer planned but still stand in old plans; they are read as their successor. */
const LEGACY_SHIFT_CODES: Record<string, string> = { NK: "N" };

export function currentShiftCode(code: unknown): string {
  const normalized = String(code ?? "").trim().toUpperCase();
  return LEGACY_SHIFT_CODES[normalized] || normalized;
}
