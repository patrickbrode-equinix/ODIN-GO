/* ================================================ */
/* Retired shift codes                               */
/* The short night shift (NK) is no longer planned.   */
/* Old plans still contain the code: everything that   */
/* reads them treats it as a normal night shift.       */
/* ================================================ */

export const LEGACY_SHIFT_CODES = Object.freeze({ NK: 'N' });

/** Upper-case code of a stored cell; a retired code becomes its successor. */
export function currentShiftCode(code) {
  const normalized = String(code || '').trim().toUpperCase();
  return LEGACY_SHIFT_CODES[normalized] || normalized;
}

export const isLegacyShiftCode = (code) => String(code || '').trim().toUpperCase() in LEGACY_SHIFT_CODES;
