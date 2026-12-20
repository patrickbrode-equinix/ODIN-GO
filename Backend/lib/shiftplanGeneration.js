/* ================================================ */
/* Shiftplan Generation Helpers                     */
/* ================================================ */

export function normalizePlanningShiftTypeKey(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return null;

  if (normalized === 'e' || normalized === 'early') return 'early';
  if (normalized === 'l' || normalized === 'late') return 'late';
  if (normalized === 'n' || normalized === 'night') return 'night';

  return normalized;
}

export function normalizeApplicableDays(value) {
  if (Array.isArray(value)) {
    return [...new Set(value
      .map((entry) => Number.parseInt(String(entry), 10))
      .filter((entry) => Number.isInteger(entry) && entry >= 0 && entry <= 6))];
  }

  if (typeof value === 'string') {
    try {
      return normalizeApplicableDays(JSON.parse(value));
    } catch {
      return [0, 1, 2, 3, 4, 5, 6];
    }
  }

  return [0, 1, 2, 3, 4, 5, 6];
}

export function isShiftDefinitionApplicable(definition, dayOfWeek) {
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) return true;
  return normalizeApplicableDays(definition?.applicable_days).includes(dayOfWeek);
}

export function normalizeExclusionWeekdays(value) {
  let source = value;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch { source = null; }
  }
  if (!Array.isArray(source)) return [0, 1, 2, 3, 4, 5, 6];
  const weekdays = [...new Set(source
    .map((day) => Number.parseInt(String(day), 10))
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort((left, right) => left - right);
  return weekdays.length > 0 ? weekdays : [0, 1, 2, 3, 4, 5, 6];
}

export function buildStaffingRulesByShiftType(rows = []) {
  const rules = {};

  for (const row of rows) {
    const key = normalizePlanningShiftTypeKey(row?.shift_type);
    if (!key) continue;
    const minCount = Number.parseInt(String(row?.min_count ?? 0), 10);
    if (!Number.isFinite(minCount) || minCount < 0) continue;
    rules[key] = Math.max(rules[key] || 0, minCount);
  }

  return rules;
}

// Cumulative per-type maximum; types without a configured maximum are unlimited.
export function buildStaffingMaximumsByShiftType(rows = []) {
  const maximums = {};

  for (const row of rows) {
    const key = normalizePlanningShiftTypeKey(row?.shift_type);
    if (!key || row?.max_count === null || row?.max_count === undefined || row?.max_count === '') continue;
    const maxCount = Number.parseInt(String(row.max_count), 10);
    if (!Number.isFinite(maxCount) || maxCount < 0) continue;
    maximums[key] = Object.prototype.hasOwnProperty.call(maximums, key) ? Math.min(maximums[key], maxCount) : maxCount;
  }

  return maximums;
}

function getStaffingMaximum(staffingMaximums, typeKey) {
  if (!staffingMaximums || !Object.prototype.hasOwnProperty.call(staffingMaximums, typeKey)) return Infinity;
  const value = Number.parseInt(String(staffingMaximums[typeKey]), 10);
  return Number.isFinite(value) && value >= 0 ? value : Infinity;
}

export function buildShiftSlots(shiftDefinitions = [], staffingRules = {}, dayOfWeek = null, staffingMaximums = {}) {
  const effectiveDefinitions = Number.isInteger(dayOfWeek)
    ? shiftDefinitions.filter((definition) => isShiftDefinitionApplicable(definition, dayOfWeek))
    : shiftDefinitions;
  const groupedDefinitions = new Map();

  for (const definition of effectiveDefinitions) {
    const typeKey = normalizePlanningShiftTypeKey(definition?.shift_type) || String(definition?.shift_type || 'other');
    if (!groupedDefinitions.has(typeKey)) groupedDefinitions.set(typeKey, []);
    groupedDefinitions.get(typeKey).push(definition);
  }

  const slotCounts = new Map();

  for (const definitions of groupedDefinitions.values()) {
    let baseCount = 0;
    for (const definition of definitions) {
      const minStaff = Math.max(Number.parseInt(String(definition?.min_staff ?? 0), 10) || 0, 0);
      const maxStaff = Math.max(Number.parseInt(String(definition?.max_staff ?? 0), 10) || 0, 0);
      const plannedMinimum = Math.min(minStaff, maxStaff);
      slotCounts.set(definition.code, plannedMinimum);
      baseCount += plannedMinimum;
    }

    const typeKey = normalizePlanningShiftTypeKey(definitions[0]?.shift_type);
    const typeMaximum = getStaffingMaximum(staffingMaximums, typeKey);
    const targetCount = Math.min(
      Math.max(baseCount, Number.parseInt(String(staffingRules[typeKey] ?? 0), 10) || 0),
      Math.max(typeMaximum, baseCount),
    );
    let remaining = targetCount - baseCount;

    while (remaining > 0) {
      let placedExtraSlot = false;

      for (const definition of definitions) {
        if (remaining <= 0) break;

        const maxStaff = Math.max(Number.parseInt(String(definition?.max_staff ?? 0), 10) || 0, 0);
        const current = slotCounts.get(definition.code) || 0;

        if (current >= maxStaff) continue;

        slotCounts.set(definition.code, current + 1);
        remaining -= 1;
        placedExtraSlot = true;
      }

      if (!placedExtraSlot) break;
    }
  }

  return effectiveDefinitions.map((definition) => ({
    ...definition,
    planned_slots: slotCounts.get(definition.code) || 0,
  }));
}

export function getShiftDurationHours(definition, weekday = null) {
  const normalizedWeekday = Number.parseInt(String(weekday), 10);
  if (Number.isInteger(normalizedWeekday) && normalizedWeekday >= 0 && normalizedWeekday <= 6) {
    const override = (Array.isArray(definition?.day_overrides) ? definition.day_overrides : [])
      .find((entry) => Number(entry?.weekday) === normalizedWeekday);
    const overrideDuration = Number.parseFloat(String(override?.duration_hours ?? ''));
    if (Number.isFinite(overrideDuration) && overrideDuration > 0) return overrideDuration;
  }
  const parsed = Number.parseFloat(String(definition?.duration_hours ?? 8));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 8;
}

export const NIGHT_MODELS = Object.freeze({
  SEVEN_DAY: 'SEVEN_DAY',
  SHORT: 'SHORT',
});

export const NIGHT_PLANNING_MODES = Object.freeze({
  SEVEN_DAY_ONLY: 'SEVEN_DAY_ONLY',
  SHORT_ONLY: 'SHORT_ONLY',
  MIXED: 'MIXED',
});

// Existing night planning used seven-day blocks. Keep that behavior as the
// default for migrated and incomplete preference records.
export function normalizeNightModel(value) {
  const normalized = String(value || '').trim().toUpperCase();
  return normalized === NIGHT_MODELS.SHORT ? NIGHT_MODELS.SHORT : NIGHT_MODELS.SEVEN_DAY;
}

export function isDbsRosterWeekday(poolEntry, dayOfWeek) {
  if (!Number.isInteger(Number(dayOfWeek))) return false;
  const workingWeekdays = normalizeApplicableDays(poolEntry?.workingWeekdays ?? poolEntry?.working_weekdays ?? []);
  return workingWeekdays.includes(Number(dayOfWeek));
}

export function normalizeNightPlanningMode(value) {
  const normalized = String(value || '').trim().toUpperCase();
  return Object.values(NIGHT_PLANNING_MODES).includes(normalized)
    ? normalized
    : NIGHT_PLANNING_MODES.MIXED;
}

export function resolveEmployeeNightModel({ planningMode, employeeNightModel } = {}) {
  const mode = normalizeNightPlanningMode(planningMode);
  if (mode === NIGHT_PLANNING_MODES.SHORT_ONLY) return NIGHT_MODELS.SHORT;
  if (mode === NIGHT_PLANNING_MODES.SEVEN_DAY_ONLY) return NIGHT_MODELS.SEVEN_DAY;
  return normalizeNightModel(employeeNightModel);
}

export function getNightSeriesDaysForModel({ nightModel, remainingDays = 7, shortSeriesDays = 3 } = {}) {
  const availableDays = Math.max(Number.parseInt(String(remainingDays), 10) || 0, 0);
  const shortDays = Math.max(1, Math.min(7, Number.parseInt(String(shortSeriesDays), 10) || 3));
  if (normalizeNightModel(nightModel) === NIGHT_MODELS.SHORT) return Math.min(shortDays, availableDays);
  return Math.min(7, availableDays);
}

/**
 * MIXED night planning: seven-day employees fill the planned night slots and
 * short-block employees additionally fill the remaining places up to the
 * maximum staffing of the night shift. Returns the total slot count to fill
 * (>= neededStaff) and how many of them are "extra" short-block-only slots.
 */
export function resolveNightFillTarget({ planningMode, shiftType, neededStaff = 0, maxStaff = 0, holidayCapacity = null } = {}) {
  const needed = Math.max(Number.parseInt(String(neededStaff), 10) || 0, 0);
  if (normalizeNightPlanningMode(planningMode) !== NIGHT_PLANNING_MODES.MIXED
    || normalizePlanningShiftTypeKey(shiftType) !== 'night') {
    return { fillTarget: needed, extraSlots: 0 };
  }
  let ceiling = Math.max(Number.parseInt(String(maxStaff), 10) || 0, 0);
  if (holidayCapacity !== null && holidayCapacity !== undefined) {
    ceiling = Math.min(ceiling, Math.max(Number.parseInt(String(holidayCapacity), 10) || 0, 0));
  }
  const fillTarget = Math.max(needed, ceiling);
  return { fillTarget, extraSlots: fillTarget - needed };
}

const WEEKDAY_ALIASES = new Map([
  ['0', 0], ['7', 0], ['so', 0], ['sonntag', 0], ['sunday', 0], ['sun', 0],
  ['1', 1], ['mo', 1], ['montag', 1], ['monday', 1], ['mon', 1],
  ['2', 2], ['di', 2], ['dienstag', 2], ['tuesday', 2], ['tue', 2],
  ['3', 3], ['mi', 3], ['mittwoch', 3], ['wednesday', 3], ['wed', 3],
  ['4', 4], ['do', 4], ['donnerstag', 4], ['thursday', 4], ['thu', 4],
  ['5', 5], ['fr', 5], ['freitag', 5], ['friday', 5], ['fri', 5],
  ['6', 6], ['sa', 6], ['samstag', 6], ['saturday', 6], ['sat', 6],
]);

export function normalizePreferenceDayValues(value) {
  const entries = Array.isArray(value) ? value : [];
  const days = new Set();

  for (const entry of entries) {
    const raw = String(entry ?? '').trim();
    if (!raw) continue;
    const key = raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\.$/, '');
    if (WEEKDAY_ALIASES.has(key)) {
      days.add(WEEKDAY_ALIASES.get(key));
      continue;
    }

    const parsed = Number.parseInt(key, 10);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 7) {
      days.add(parsed === 7 ? 0 : parsed);
    }
  }

  return [...days].sort((left, right) => left - right);
}

export function isDayBlockedByEmployeePreference(preferences, dayOfWeekIndex) {
  if (!preferences || !Number.isInteger(dayOfWeekIndex)) return false;
  return normalizePreferenceDayValues(preferences.blocked_days).includes(dayOfWeekIndex);
}

export function getMonthBoundarySeriesRemaining({ definition, monthStartDayOfWeek } = {}) {
  const configuredSeriesDays = getShiftSeriesDays(definition);
  if (configuredSeriesDays <= 1) return 0;

  const startDow = Number(monthStartDayOfWeek);
  if (!Number.isInteger(startDow) || startDow < 0 || startDow > 6 || startDow === 1) return 0;

  const applicableDays = new Set(normalizeApplicableDays(definition?.applicable_days));
  let remaining = 0;
  for (let offset = 0; offset < configuredSeriesDays; offset++) {
    const currentDow = (startDow + offset) % 7;
    if (offset > 0 && currentDow === 1) break;
    if (!applicableDays.has(currentDow)) break;
    remaining += 1;
  }

  return remaining;
}

const HALF_DAY_SHIFT_CODE_PATTERN = /^H[EL]\d+$/i;
const NON_DRAFT_SHIFT_CODES = new Set(['ABW', 'FS', 'S', 'SEMINAR']);

export function isHalfDayShiftCode(code) {
  return HALF_DAY_SHIFT_CODE_PATTERN.test(String(code || '').trim());
}

export function isShiftDefinitionDraftPlannable(definition) {
  const code = String(definition?.code || '').trim().toUpperCase();
  const typeKey = normalizePlanningShiftTypeKey(definition?.shift_type);

  if (!code) return false;
  if (isHalfDayShiftCode(code)) return false;
  if (NON_DRAFT_SHIFT_CODES.has(code)) return false;
  if (typeKey === 'free' || typeKey === 'absent') return false;

  return true;
}

export function getShiftSeriesDays(definition) {
  const parsed = Number.parseInt(String(definition?.series_days ?? 1), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

const FIXED_SHIFT_SERIES_PATTERNS = {
  E1SA: { series_days: 6, applicable_days: [1, 2, 3, 4, 5, 6] },
  E1WE: { series_days: 7, applicable_days: [1, 2, 3, 4, 5, 6, 0] },
  L1WE: { series_days: 7, applicable_days: [1, 2, 3, 4, 5, 6, 0] },
  E2SA: { series_days: 6, applicable_days: [1, 2, 3, 4, 5, 6] },
  E2WE: { series_days: 7, applicable_days: [1, 2, 3, 4, 5, 6, 0] },
};

const MONDAY_ANCHORED_SHIFT_CODES = new Set(['E1SA', 'E1WE', 'E2SA', 'E2WE', 'L1WE', 'N', 'DBS']);

export function applyFixedShiftSeriesPattern(definition) {
  const code = String(definition?.code || '').trim().toUpperCase();
  const pattern = FIXED_SHIFT_SERIES_PATTERNS[code];
  return pattern ? { ...definition, ...pattern } : definition;
}

export function canStartShiftSeries({ day, dayOfWeek, definition } = {}) {
  if (getShiftSeriesDays(definition) <= 1) return true;
  const code = String(definition?.code || '').trim().toUpperCase();
  if (!MONDAY_ANCHORED_SHIFT_CODES.has(code)) return true;
  return Number(dayOfWeek) === 1;
}

export function getTargetHoursScore({ currentHours = 0, targetHours = 174 } = {}) {
  const remaining = Number(targetHours) - Number(currentHours);
  if (!Number.isFinite(remaining)) return 0;
  if (remaining > 0) return 100_000 + remaining * 100;
  return remaining * 12;
}

export function getPreferenceShiftCode(code) {
  const normalized = String(code || '').trim().toUpperCase();
  if (normalized === 'E1SA' || normalized === 'E1WE') return 'E1';
  if (normalized === 'E2SA' || normalized === 'E2WE') return 'E2';
  if (normalized === 'L1WE') return 'L1';
  if (normalized === 'NK' || normalized === 'NS') return 'N';
  return normalized;
}

export function isShiftUnwantedByEmployeePreference(preferences, shiftCode) {
  if (!preferences) return false;
  const unwanted = new Set(
    (Array.isArray(preferences.unwanted_shifts) ? preferences.unwanted_shifts : [])
      .map(getPreferenceShiftCode)
      .filter(Boolean)
  );
  return unwanted.has(getPreferenceShiftCode(shiftCode));
}

// Weekend and short-night variants map back to the employee's base wish.
export function isShiftPreferredByEmployeePreference(preferences, shiftCode) {
  if (!preferences) return false;
  const preferred = new Set(
    (Array.isArray(preferences.preferred_shifts) ? preferences.preferred_shifts : [])
      .map(getPreferenceShiftCode)
      .filter(Boolean)
  );
  return preferred.has(getPreferenceShiftCode(shiftCode));
}

// An explicit shift selection takes precedence over staffing and target hours.
// With no selection, every shift except the unwanted ones remains eligible.
export function isShiftBlockedByEmployeePreference(preferences, shiftCode, respectWishes = true) {
  if (isShiftUnwantedByEmployeePreference(preferences, shiftCode)) return true;
  const preferred = (Array.isArray(preferences?.preferred_shifts) ? preferences.preferred_shifts : [])
    .map(getPreferenceShiftCode).filter((code) => code && code !== 'COLO');
  return respectWishes && preferred.length > 0 && !isShiftPreferredByEmployeePreference(preferences, shiftCode);
}

function getPreferenceShiftType(code) {
  const normalized = getPreferenceShiftCode(code);
  if (normalized === 'E1' || normalized === 'E2' || normalized === 'EARLY' || normalized === 'FRUEH') return 'early';
  if (normalized === 'L1' || normalized === 'L2' || normalized === 'LATE' || normalized === 'SPAET') return 'late';
  if (normalized === 'N' || normalized === 'NIGHT' || normalized === 'NACHT') return 'night';
  return null;
}

export function getExclusivePreferredShiftType(preferences) {
  const preferredTypes = new Set(
    (Array.isArray(preferences?.preferred_shifts) ? preferences.preferred_shifts : [])
      .map(getPreferenceShiftType)
      .filter(Boolean)
  );
  if (preferredTypes.size !== 1) return null;

  const [preferredType] = preferredTypes;
  const unwantedTypes = new Set(
    (Array.isArray(preferences?.unwanted_shifts) ? preferences.unwanted_shifts : [])
      .map(getPreferenceShiftType)
      .filter(Boolean)
  );
  const otherTypes = ['early', 'late', 'night'].filter((type) => type !== preferredType);
  return otherTypes.every((type) => unwantedTypes.has(type)) ? preferredType : null;
}

export function getDeterministicRotationRank({ employee, year, month, weekKey, shiftCode } = {}) {
  const seed = [year, month, weekKey, shiftCode, employee]
    .map((value) => String(value ?? '').trim().toLowerCase())
    .join('|');
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function isNightShiftRefused(preferences) {
  const unwanted = Array.isArray(preferences?.unwanted_shifts)
    ? preferences.unwanted_shifts.map((code) => String(code || '').trim().toUpperCase())
    : [];
  return unwanted.includes('N') || unwanted.includes('NIGHT') || unwanted.includes('NACHT');
}

export function rankSafeSubstituteCandidates({
  candidates = [],
  shiftType,
  shiftCode,
  coverageDays = [],
  weekendDays = [],
  limit = 3,
  rules = {},
} = {}) {
  const normalizedType = normalizePlanningShiftTypeKey(shiftType);
  const requiredDays = new Set(coverageDays.map(Number));
  const requiredWeekendDays = new Set(weekendDays.map(Number));
  const sortedCoverage = [...requiredDays].sort((left, right) => left - right);
  const firstCoverageDay = sortedCoverage[0];
  const lastCoverageDay = sortedCoverage[sortedCoverage.length - 1];
  const nightToEarlyForbidden = rules.nightToEarlyForbidden !== false;
  const lateToEarlyForbidden = rules.lateToEarlyForbidden !== false;
  const freeDaysAfterNight = Math.max(Number.parseInt(String(rules.freeDaysAfterNight ?? 0), 10) || 0, 0);
  const freeDaysAfterWeekend = Math.max(Number.parseInt(String(rules.freeDaysAfterWeekend ?? 0), 10) || 0, 0);
  const maxConsecutiveWorkdays = Math.max(Number.parseInt(String(rules.maxConsecutiveWorkdays ?? 0), 10) || 0, 0);
  const maxWeekendsPerMonth = Number.parseInt(String(rules.maxWeekendsPerMonth ?? ''), 10);
  const maxNightsPerMonth = Number.parseInt(String(rules.maxNightsPerMonth ?? ''), 10);
  const restrictedPool = rules.restrictedPool instanceof Set ? rules.restrictedPool : null;
  const shortNightSeriesDaysRaw = Number.parseInt(String(rules.shortNightSeriesDays ?? 3), 10);
  const shortNightSeriesDays = Number.isInteger(shortNightSeriesDaysRaw) && shortNightSeriesDaysRaw > 0 ? shortNightSeriesDaysRaw : 3;

  return candidates
    .map((candidate) => {
      const assignments = new Set((candidate.assignmentDays || []).map(Number));
      const absences = new Set((candidate.absenceDays || []).map(Number));
      const recoveryDays = new Set((candidate.recoveryDays || []).map(Number));
      const preferences = candidate.preferences || {};
      const fixedShiftType = normalizePlanningShiftTypeKey(candidate.fixedShiftType);
      const typesByDay = candidate.assignmentTypesByDay || {};
      const typeOnDay = (day) => normalizePlanningShiftTypeKey(typesByDay[day]);

      if (restrictedPool && !restrictedPool.has(candidate.employee)) return null;
      if ([...requiredDays].some((day) => assignments.has(day))) return null;
      if ([...requiredDays].some((day) => absences.has(day))) return null;
      if ([...requiredDays].some((day) => recoveryDays.has(day))) return null;
      if (fixedShiftType && fixedShiftType !== normalizedType) return null;
      if (isShiftBlockedByEmployeePreference(preferences, shiftCode, rules.respectEmployeeWishes !== false)) return null;
      if (normalizedType === 'night' && isNightShiftRefused(preferences)) return null;
      if (normalizedType === 'night' && normalizeNightModel(preferences.night_model) === NIGHT_MODELS.SHORT
        && requiredDays.size > shortNightSeriesDays) return null;

      // The substitute must not break a neighbouring shift: rest periods,
      // recovery after nights/weekends and the consecutive-workday limit.
      if (Number.isInteger(firstCoverageDay)) {
        const previousType = typeOnDay(firstCoverageDay - 1);
        const nextType = typeOnDay(lastCoverageDay + 1);
        if (normalizedType === 'early' && previousType === 'night' && nightToEarlyForbidden) return null;
        if (normalizedType === 'early' && previousType === 'late' && lateToEarlyForbidden) return null;
        if (normalizedType === 'night' && nextType === 'early' && nightToEarlyForbidden) return null;
        if (normalizedType === 'late' && nextType === 'early' && lateToEarlyForbidden) return null;
        if (normalizedType !== 'night' || previousType !== 'night') {
          for (let offset = 1; offset <= freeDaysAfterNight; offset++) {
            if (typeOnDay(firstCoverageDay - offset) === 'night') return null;
          }
        }
        if (normalizedType === 'night') {
          for (let offset = 1; offset <= freeDaysAfterNight; offset++) {
            if (assignments.has(lastCoverageDay + offset)) return null;
          }
        }
        if (requiredWeekendDays.size > 0 && freeDaysAfterWeekend > 0) {
          const lastWeekendDay = Math.max(...requiredWeekendDays);
          for (let offset = 1; offset <= freeDaysAfterWeekend; offset++) {
            if (assignments.has(lastWeekendDay + offset)) return null;
          }
        }
        if (maxConsecutiveWorkdays > 0) {
          let before = 0;
          for (let day = firstCoverageDay - 1; assignments.has(day); day--) before++;
          let after = 0;
          for (let day = lastCoverageDay + 1; assignments.has(day); day++) after++;
          if (before + requiredDays.size + after > Math.max(maxConsecutiveWorkdays, requiredDays.size)) return null;
        }
      }

      if (requiredWeekendDays.size > 0) {
        const workedWeekendBlocks = Math.max(Number(candidate.workedWeekendBlocks || 0), 0);
        const individualWeekendLimit = Number.parseInt(String(preferences.max_weekends_per_month ?? ''), 10);
        const weekendLimits = [individualWeekendLimit, maxWeekendsPerMonth].filter(Number.isInteger);
        if (weekendLimits.some((weekendLimit) => workedWeekendBlocks + 1 > weekendLimit)) return null;
      }
      if (normalizedType === 'night' && Number.isInteger(maxNightsPerMonth) && maxNightsPerMonth > 0
        && Number(candidate.currentNights || 0) + requiredDays.size > maxNightsPerMonth) return null;

      const maxNights = Number.parseInt(String(preferences.max_nights_per_month ?? ''), 10);
      if (normalizedType === 'night' && Number.isInteger(maxNights)) {
        const projectedNights = Number(candidate.currentNights || 0) + requiredDays.size;
        if (projectedNights > maxNights) return null;
      }

      const blockedDays = new Set(normalizePreferenceDayValues(preferences.blocked_days));
      if ([...requiredDays].some((day) => blockedDays.has(Number(candidate.dayOfWeekByDay?.[day])))) return null;
      const weekendException = false;
      const wellbeingScore = Number(candidate.wellbeingScore || 0);
      const preferred = new Set((Array.isArray(preferences.preferred_shifts) ? preferences.preferred_shifts : []).map(getPreferenceShiftCode));
      const preferredMatch = preferred.has(getPreferenceShiftCode(shiftCode)) || preferred.has(normalizedType);
      const hoursDelta = Number(candidate.currentHours || 0) - Number(candidate.targetHours || 0);
      const score = wellbeingScore * 100 + Math.max(hoursDelta, 0) * 2 + (preferredMatch ? -2500 : 0) + (weekendException ? 10000 : 0);

      return {
        employee: candidate.employee,
        score,
        wellbeingScore,
        weekendException,
        reasons: [
          'Keine bestehende Schicht wird durch den Einsatz unterbesetzt',
          `Wellbeing-Belastung: ${wellbeingScore}`,
          ...(preferredMatch ? ['Entspricht dem hinterlegten Schichtwunsch'] : []),
          hoursDelta < 0 ? `${Math.abs(hoursDelta).toFixed(1)} Stunden unter Soll` : `${hoursDelta.toFixed(1)} Stunden über Soll`,
        ],
      };
    })
    .filter(Boolean)
    .sort((left, right) => left.score - right.score || String(left.employee).localeCompare(String(right.employee), 'de'))
    .slice(0, Math.max(Number(limit) || 0, 0));
}

export function getShiftContinuityAdjustment({
  previousCode,
  previousType,
  previousDay,
  nextCode,
  nextType,
  day,
} = {}) {
  const gapDays = Number(day) - Number(previousDay);
  if (!previousCode || !previousType || !Number.isFinite(gapDays) || gapDays < 1 || gapDays > 7) {
    return { score: 0, reason: null };
  }

  if (String(previousCode).trim().toUpperCase() === String(nextCode || '').trim().toUpperCase()) {
    return { score: 100, reason: `Schichtkontinuität: ${nextCode} aus dem letzten Block fortgeführt` };
  }

  if (normalizePlanningShiftTypeKey(previousType) === normalizePlanningShiftTypeKey(nextType)) {
    return { score: 50, reason: `Schichtkontinuität: gleiche Schichtart ${nextType}` };
  }

  return { score: -50, reason: `Schichtwechsel gegenüber dem letzten Block (${previousType} -> ${nextType})` };
}

// Target-hour corrections must not create a lone shift of a different type
// inside an otherwise coherent roster. A change is still possible at a real
// block boundary; this guard only rejects isolated bridge days.
export function keepsShiftTypeCohesion({ assignmentsByDay = {}, day, shiftType, getShiftType, lookaroundDays = 3 } = {}) {
  if (typeof getShiftType !== 'function') return true;
  const normalizedType = normalizePlanningShiftTypeKey(shiftType);
  let nearbyDifferentType = false;
  let nearbySameType = false;
  const maximumGap = Math.max(Number.parseInt(String(lookaroundDays), 10) || 0, 1);

  for (let offset = 1; offset <= maximumGap; offset++) {
    for (const candidateDay of [Number(day) - offset, Number(day) + offset]) {
      const code = assignmentsByDay?.[candidateDay];
      if (!code) continue;
      const nearbyType = normalizePlanningShiftTypeKey(getShiftType(code));
      // DBS / special shifts have no early-late-night character: they never force a type.
      if (!nearbyType || nearbyType === 'special') continue;
      if (nearbyType === normalizedType) nearbySameType = true;
      else nearbyDifferentType = true;
    }
  }

  return !nearbyDifferentType || nearbySameType;
}

export function buildDailyShiftSlots({
  shiftDefinitions = [],
  staffingRules = {},
  activeEmployees = [],
  employeeHours = {},
  employeeTargetHours = {},
  monthlyTargetHours = 174,
  day = 1,
  numDays = 31,
  dayOfWeek = null,
  staffingMaximums = {},
  // One entry per employee who can only work one shift type today: the shift codes that employee
  // may take (hard wish, fixed type, DBS rule). Without this the extra places all go to the first
  // (early) definitions and these employees stay unplanned although their only possible shift is free.
  exclusiveEmployees = [],
} = {}) {
  const baseSlots = buildShiftSlots(shiftDefinitions, staffingRules, dayOfWeek, staffingMaximums);
  const baselineTotalSlots = baseSlots.reduce((sum, definition) => sum + (definition.planned_slots || 0), 0);
  const avgShiftHours = baseSlots.length > 0
    ? baseSlots.reduce((sum, definition) => sum + getShiftDurationHours(definition, dayOfWeek), 0) / baseSlots.length
    : 8;

  const targetHoursPerEmployee = Number.parseFloat(String(monthlyTargetHours ?? 174));
  const sanitizedTargetHours = Number.isFinite(targetHoursPerEmployee) && targetHoursPerEmployee >= 0
    ? targetHoursPerEmployee
    : 174;
  const targetHoursByEmployee = Object.fromEntries(activeEmployees.map((employee) => {
    const rawEmployeeTarget = Number.parseFloat(String(employeeTargetHours?.[employee] ?? ''));
    const employeeTarget = Number.isFinite(rawEmployeeTarget) && rawEmployeeTarget >= 0
      ? rawEmployeeTarget
      : sanitizedTargetHours;
    return [employee, employeeTarget];
  }));
  const remainingHours = activeEmployees.reduce((sum, employee) => {
    return sum + Math.max(targetHoursByEmployee[employee] - (employeeHours[employee] || 0), 0);
  }, 0);
  const remainingDays = Math.max(numDays - day + 1, 1);
  const isBlockStart = Number(day) === 1 || Number(dayOfWeek) === 1;
  let desiredTotalSlots = Math.ceil(remainingHours / remainingDays / avgShiftHours);

  if (isBlockStart && baseSlots.some((definition) => getShiftSeriesDays(definition) > 1)) {
    const futureBlockStartOffsets = [];
    if (Number(day) === 1 && Number(dayOfWeek) !== 1) futureBlockStartOffsets.push(0);
    for (let offset = 0; offset < remainingDays; offset++) {
      if ((Number(dayOfWeek) + offset) % 7 === 1) futureBlockStartOffsets.push(offset);
    }

    const futureBlockCapacities = futureBlockStartOffsets.map((offset) => {
      const startDay = day + offset;
      const startDayOfWeek = (Number(dayOfWeek) + offset) % 7;
      const definitionsForStart = shiftDefinitions.filter((definition) => isShiftDefinitionApplicable(definition, startDayOfWeek));
      const definitionHours = definitionsForStart.map((definition) => {
        const applicableDays = new Set(normalizeApplicableDays(definition?.applicable_days));
        const maxSeriesDays = Math.min(getShiftSeriesDays(definition), numDays - startDay + 1);
        let effectiveSeriesDays = 0;
        for (let seriesOffset = 0; seriesOffset < maxSeriesDays; seriesOffset++) {
          const seriesDayOfWeek = (startDayOfWeek + seriesOffset) % 7;
          if (!applicableDays.has(seriesDayOfWeek)) break;
          effectiveSeriesDays += 1;
        }
        let seriesHours = 0;
        for (let seriesOffset = 0; seriesOffset < Math.max(effectiveSeriesDays, 1); seriesOffset++) {
          seriesHours += getShiftDurationHours(definition, (startDayOfWeek + seriesOffset) % 7);
        }
        return seriesHours;
      });
      const averageHours = definitionHours.reduce((sum, hours) => sum + hours, 0) / Math.max(definitionHours.length, 1);
      return {
        averageHours: Math.max(averageHours, avgShiftHours),
        maximumHours: Math.max(...definitionHours, avgShiftHours),
      };
    });
    const futureBlockHourCapacity = futureBlockCapacities.reduce((sum, entry) => sum + entry.averageHours, 0);

    desiredTotalSlots = Math.ceil(remainingHours / Math.max(futureBlockHourCapacity, avgShiftHours));

    const maximumHoursAfterCurrentBlock = futureBlockCapacities
      .slice(1)
      .reduce((sum, entry) => sum + entry.maximumHours, 0);
    const mandatoryStarts = activeEmployees.filter((employee) => {
      const remainingEmployeeHours = Math.max(targetHoursByEmployee[employee] - (employeeHours[employee] || 0), 0);
      return remainingEmployeeHours > maximumHoursAfterCurrentBlock;
    }).length;
    desiredTotalSlots = Math.max(desiredTotalSlots, mandatoryStarts);
  }
  const employeeCapacity = Math.max(activeEmployees.length, baselineTotalSlots);
  const clampedTargetSlots = Math.max(baselineTotalSlots, Math.min(employeeCapacity, desiredTotalSlots));
  let remainingExtraSlots = Math.max(clampedTargetSlots - baselineTotalSlots, 0);

  const slotCounts = new Map(baseSlots.map((definition) => [definition.code, definition.planned_slots || 0]));
  const typeSlotCounts = new Map();
  for (const definition of baseSlots) {
    const typeKey = normalizePlanningShiftTypeKey(definition?.shift_type);
    typeSlotCounts.set(typeKey, (typeSlotCounts.get(typeKey) || 0) + (definition.planned_slots || 0));
  }

  const canAddSlot = (definition) => {
    const typeKey = normalizePlanningShiftTypeKey(definition?.shift_type);
    return (slotCounts.get(definition.code) || 0) < Math.max(Number.parseInt(String(definition?.max_staff ?? 0), 10) || 0, 0)
      && (typeSlotCounts.get(typeKey) || 0) < getStaffingMaximum(staffingMaximums, typeKey);
  };
  const definitionByCode = new Map(baseSlots.map((definition) => [definition.code, definition]));
  const consumed = new Map();
  const constrained = (Array.isArray(exclusiveEmployees) ? exclusiveEmployees : [])
    .map((codes) => [...new Set(codes)].filter((code) => definitionByCode.has(code)))
    .filter((codes) => codes.length > 0)
    .sort((left, right) => left.length - right.length);
  for (const allowed of constrained) {
    let chosen = allowed.find((code) => (slotCounts.get(code) || 0) - (consumed.get(code) || 0) > 0);
    if (!chosen) {
      chosen = allowed
        .filter((code) => canAddSlot(definitionByCode.get(code)))
        .sort((left, right) => (consumed.get(left) || 0) - (consumed.get(right) || 0))[0];
      if (chosen) {
        const typeKey = normalizePlanningShiftTypeKey(definitionByCode.get(chosen).shift_type);
        slotCounts.set(chosen, (slotCounts.get(chosen) || 0) + 1);
        typeSlotCounts.set(typeKey, (typeSlotCounts.get(typeKey) || 0) + 1);
        remainingExtraSlots = Math.max(remainingExtraSlots - 1, 0);
      } else {
        // The shift type is at its maximum: move a free place from another definition of the
        // same type (L1 -> L2) so the employee who can only take this code gets one.
        for (const code of allowed) {
          const typeKey = normalizePlanningShiftTypeKey(definitionByCode.get(code).shift_type);
          if ((slotCounts.get(code) || 0) >= Math.max(Number.parseInt(String(definitionByCode.get(code).max_staff ?? 0), 10) || 0, 0)) continue;
          const donor = baseSlots.find((definition) => definition.code !== code
            && normalizePlanningShiftTypeKey(definition.shift_type) === typeKey
            && (slotCounts.get(definition.code) || 0) - (consumed.get(definition.code) || 0) > 0);
          if (!donor) continue;
          slotCounts.set(donor.code, (slotCounts.get(donor.code) || 0) - 1);
          slotCounts.set(code, (slotCounts.get(code) || 0) + 1);
          chosen = code;
          break;
        }
        if (!chosen) continue;
      }
    }
    consumed.set(chosen, (consumed.get(chosen) || 0) + 1);
  }

  while (remainingExtraSlots > 0) {
    let placedExtraSlot = false;

    for (const definition of baseSlots) {
      if (remainingExtraSlots <= 0) break;

      const maxStaff = Number.parseInt(String(definition?.max_staff ?? 0), 10);
      const normalizedMaxStaff = Number.isFinite(maxStaff) && maxStaff >= 0 ? maxStaff : 0;
      const currentCount = slotCounts.get(definition.code) || 0;
      const typeKey = normalizePlanningShiftTypeKey(definition?.shift_type);

      if (currentCount >= normalizedMaxStaff) continue;
      if ((typeSlotCounts.get(typeKey) || 0) >= getStaffingMaximum(staffingMaximums, typeKey)) continue;

      slotCounts.set(definition.code, currentCount + 1);
      typeSlotCounts.set(typeKey, (typeSlotCounts.get(typeKey) || 0) + 1);
      remainingExtraSlots -= 1;
      placedExtraSlot = true;
    }

    if (!placedExtraSlot) break;
  }

  return baseSlots.map((definition) => ({
    ...definition,
    planned_slots: slotCounts.get(definition.code) || 0,
  }));
}

/**
 * Weekend-spanning blocks (E1SA, E1WE, L1WE ...) are only started on Monday, so their
 * headcount has to be decided on that Monday. The global Saturday / Sunday limits are hard:
 * the number of people on the coming Saturday and Sunday ends up inside [min, max] of that
 * day, for early and late separately. The difference to the plain weekday plan is balanced
 * with the blocks that only run during the week, so the weekday total stays the same
 * (as far as the weekday maximum allows).
 *
 * saturday / sunday: { early: { min, max }, late: { min, max } } (max null = unlimited), or null
 * when that day is outside the plan. weekdayMaximums: { early, late } cap of the Monday context.
 */
export function applyWeekendBlockSlots({ slots = [], saturday = null, sunday = null, weekdayMaximums = {} } = {}) {
  const planned = new Map(slots.map((slot) => [slot.code, Math.max(Number(slot.planned_slots) || 0, 0)]));

  // Offsets from Monday: Saturday = 5, Sunday = 6.
  const coversOffset = (definition, offset) => {
    if (getShiftSeriesDays(definition) <= offset) return false;
    const days = new Set(normalizeApplicableDays(definition?.applicable_days));
    for (let step = 0; step <= offset; step++) {
      if (!days.has((1 + step) % 7)) return false;
    }
    return true;
  };
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const FREE = { min: 0, max: Infinity };

  for (const type of ['early', 'late']) {
    const typeSlots = slots.filter((slot) => normalizePlanningShiftTypeKey(slot.shift_type) === type);
    const satGroup = typeSlots.filter((slot) => coversOffset(slot, 5));
    const sunGroup = typeSlots.filter((slot) => coversOffset(slot, 6));
    if (satGroup.length === 0 && sunGroup.length === 0) continue;

    const limitOf = (spec) => {
      if (!spec?.[type]) return FREE;
      const max = spec[type].max === null || spec[type].max === undefined ? Infinity : Number(spec[type].max);
      return { min: Math.max(Number(spec[type].min) || 0, 0), max };
    };
    const satSpec = saturday ? limitOf(saturday) : FREE;
    const sunSpec = sunday ? limitOf(sunday) : FREE;
    const sum = (group) => group.reduce((total, slot) => total + planned.get(slot.code), 0);
    const originalTotal = sum(typeSlots);

    // Blocks that run through Sunday also run through Saturday, Saturday-only blocks are the rest.
    const satOnly = satGroup.filter((slot) => !sunGroup.includes(slot));
    const sunOnly = sunGroup.filter((slot) => !satGroup.includes(slot));
    const throughBoth = sunGroup.filter((slot) => satGroup.includes(slot));

    // Evenly: add to the definition with the fewest slots / take from the one with the most.
    const setSum = (group, target) => {
      if (group.length === 0) return;
      let guard = 200;
      while (sum(group) < target && guard-- > 0) {
        const next = [...group].sort((left, right) => planned.get(left.code) - planned.get(right.code))[0];
        planned.set(next.code, planned.get(next.code) + 1);
      }
      while (sum(group) > target && guard-- > 0) {
        const next = [...group].sort((left, right) => planned.get(right.code) - planned.get(left.code))[0];
        if (planned.get(next.code) === 0) break;
        planned.set(next.code, planned.get(next.code) - 1);
      }
    };

    if (satOnly.length === 0) {
      // Every weekend block covers both days: one value has to satisfy both limits (max wins over min).
      const low = Math.max(satSpec.min, sunSpec.min);
      const high = Math.min(satSpec.max, sunSpec.max);
      const value = clamp(sum([...throughBoth, ...sunOnly]), low, high);
      setSum([...throughBoth, ...sunOnly], value);
    } else {
      let sunTarget = clamp(sum(sunGroup), sunSpec.min, sunSpec.max);
      // Saturday is never emptier than Sunday: the blocks through Sunday work on Saturday as well.
      sunTarget = Math.min(sunTarget, satSpec.max);
      const satTarget = clamp(Math.max(sum(satGroup), sunTarget), satSpec.min, satSpec.max);
      setSum(sunGroup, sunTarget);
      setSum(satOnly, Math.max(satTarget - sunTarget, 0));
    }

    // Weekday-only blocks balance the difference so the daily total does not change.
    const weekendCodes = new Set([...satGroup, ...sunGroup].map((slot) => slot.code));
    const weekdayOnly = typeSlots.filter((slot) => !weekendCodes.has(slot.code));
    const weekdayMax = weekdayMaximums?.[type] === null || weekdayMaximums?.[type] === undefined ? Infinity : Number(weekdayMaximums[type]);
    const difference = originalTotal - sum(typeSlots);
    if (difference > 0) setSum(weekdayOnly, Math.min(sum(weekdayOnly) + difference, Math.max(weekdayMax - sum([...weekendCodes].map((code) => ({ code }))), 0)));
    else if (difference < 0) setSum(weekdayOnly, Math.max(sum(weekdayOnly) + difference, 0));
  }

  return slots.map((slot) => ({ ...slot, planned_slots: planned.get(slot.code) ?? slot.planned_slots }));
}
/* ================================================ */
/* Variety: avoid the same block week after week     */
/* ================================================ */

export const DEFAULT_VARIETY_PRIORITY = 60;
/** From this slider value on a generation seed makes every generated draft different. */
export const VARIETY_SEED_MIN_PRIORITY = 25;

export function normalizeVarietyPriority(value) {
  const parsed = Number.parseFloat(String(value ?? ''));
  if (!Number.isFinite(parsed)) return DEFAULT_VARIETY_PRIORITY;
  return Math.min(100, Math.max(0, parsed));
}

/**
 * Score adjustment for starting a new block with `nextCode` / `nextType`, based on the last
 * blocks of the employee (`history`, oldest first, entries { code, type }).
 * - the same code again and again is penalised (strongest)
 * - the same shift type in a row is penalised (weaker)
 * - a type the employee has not had in the last blocks gets a bonus
 * `priority` 0..100 scales everything (0 = off, 60 = default).
 */
export function getVarietyAdjustment({ history = [], nextCode, nextType, nextSeriesDays = null, priority = DEFAULT_VARIETY_PRIORITY } = {}) {
  const scale = normalizeVarietyPriority(priority) / DEFAULT_VARIETY_PRIORITY;
  const recent = (Array.isArray(history) ? history : []).slice(-3);
  if (scale === 0 || recent.length === 0) return { score: 0, reason: null };

  const code = String(nextCode || '').trim().toUpperCase();
  const type = normalizePlanningShiftTypeKey(nextType);
  const sameCode = recent.filter((entry) => String(entry?.code || '').trim().toUpperCase() === code).length;
  const sameType = recent.filter((entry) => normalizePlanningShiftTypeKey(entry?.type) === type).length;
  const typeIsNew = sameType === 0;

  let raw = -(sameCode * 220) - (sameType * 160) + (typeIsNew ? 200 : 0);
  // Block shape: weekday block (Mon-Fri) vs. weekend block (6-7 days). Two weekend blocks in a row, or a strict
  // weekday/weekend/weekday/weekend alternation, is the pattern employees find too monotonous.
  const isLong = (days) => Number(days) >= 6;
  const nextIsLong = Number.isFinite(Number(nextSeriesDays)) && nextSeriesDays !== null && isLong(nextSeriesDays);
  const shapes = recent.map((entry) => (entry?.seriesDays === null || entry?.seriesDays === undefined ? null : isLong(entry.seriesDays)));
  const last = shapes[shapes.length - 1];
  const beforeLast = shapes[shapes.length - 2];
  if (nextIsLong && last === true) raw -= 1400;
  else if (nextIsLong && last === false && beforeLast === true) raw -= 700;
  const score = Math.round(raw * scale);
  if (score === 0) return { score: 0, reason: null };
  return {
    score,
    reason: score < 0
      ? `Abwechslung: ${code} / ${type} wurde zuletzt bereits ${sameCode}x bzw. ${sameType}x geplant`
      : `Abwechslung: ${type} war in den letzten Blöcken nicht dabei`,
  };
}

/**
 * Small deterministic jitter (about +-60 points at the default priority). It depends on
 * employee, month, week and shift code, so ties between similar candidates are broken
 * differently every week and month, but the same input always yields the same plan.
 */
export function getVarietyJitter({ employee, year, month, weekKey, shiftCode, priority = DEFAULT_VARIETY_PRIORITY, seed = 0 } = {}) {
  const normalized = normalizeVarietyPriority(priority);
  const scale = normalized / DEFAULT_VARIETY_PRIORITY;
  if (scale === 0) return 0;
  // Above the default the slider gets a much stronger say: the jitter grows up to 2.5x at 100 %, and a generation seed
  // (different for every generated draft) makes the same input produce a different, equally valid pattern. Without a
  // seed (or at 60 % and below) the result stays reproducible.
  const boost = normalized > DEFAULT_VARIETY_PRIORITY ? 1 + ((normalized - DEFAULT_VARIETY_PRIORITY) / 40) * 1.5 : 1;
  // From 25 % on every generated draft carries its own seed (regenerating gives another valid pattern) and the jitter is wider,
  // so equally good candidates are no longer always decided the same way.
  const seeded = normalized >= VARIETY_SEED_MIN_PRIORITY && seed ? `${shiftCode}#${seed}` : shiftCode;
  const amplitude = seeded !== shiftCode ? 110 : 60;
  const rank = getDeterministicRotationRank({ employee, year, month, weekKey, shiftCode: seeded });
  return Math.round(((rank % 2001) / 1000 - 1) * amplitude * scale * boost);
}

/** A full seven-day early or late block: the night shift must not start on the day right after it. */
export const LONG_BLOCK_DAYS = 7;

/**
 * True when a night shift may not start directly after the given day type.
 * Early or late days that form a seven-day block (or longer) are followed by a break, never by night.
 */
export function isNightStartForbiddenAfterRun({ previousType = null, previousRunDays = 0 } = {}) {
  if (previousType !== 'early' && previousType !== 'late') return false;
  return Number(previousRunDays) >= LONG_BLOCK_DAYS;
}
