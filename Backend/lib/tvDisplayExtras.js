/* ------------------------------------------------ */
/* TV display helpers (pure, no I/O)                 */
/*  - statusBarConfig: persistent top bar settings   */
/*  - buildShiftGroups: Früh / Spät / Nacht blocks   */
/* ------------------------------------------------ */

export const STATUS_BAR_DEFAULTS = Object.freeze({
  enabled: false,
  showClock: true,
  showWeather: true,
  showStock: true,
});

export function normalizeStatusBarConfig(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const pick = (key) => (typeof src[key] === "boolean" ? src[key] : STATUS_BAR_DEFAULTS[key]);
  return {
    enabled: pick("enabled"),
    showClock: pick("showClock"),
    showWeather: pick("showWeather"),
    showStock: pick("showStock"),
  };
}

export const SHIFT_GROUP_ORDER = ["early", "late", "night", "special"];

export const SHIFT_GROUP_LABELS = {
  early: "Frühschicht",
  late: "Spätschicht",
  night: "Nachtschicht",
  special: "Sonderschicht",
};

/**
 * Groups the active and upcoming shift entries by shift type, so the TV shows
 * one block per shift with all its employees and a single countdown.
 *
 * Countdown target per group:
 *  - status "active":   time left until the latest end of the running members
 *  - status "upcoming": time until the earliest start of the upcoming members
 */
export function buildShiftGroups(entries) {
  const byType = new Map();
  for (const entry of entries) {
    if (entry.status !== "active" && entry.status !== "upcoming") continue;
    const type = entry.shiftType || "special";
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type).push(entry);
  }

  const orderedTypes = [
    ...SHIFT_GROUP_ORDER.filter((type) => byType.has(type)),
    ...[...byType.keys()].filter((type) => !SHIFT_GROUP_ORDER.includes(type)),
  ];

  return orderedTypes.map((type) => {
    const members = byType.get(type);
    const active = members.filter((m) => m.status === "active");
    const upcoming = members.filter((m) => m.status === "upcoming");
    const status = active.length ? "active" : "upcoming";
    const targetAt = status === "active"
      ? latestIso(active.map((m) => m.endsAt))
      : earliestIso(upcoming.map((m) => m.startsAt));
    const first = members[0];
    return {
      shiftType: type,
      label: SHIFT_GROUP_LABELS[type] || first.shiftName || type,
      colorHex: first.colorHex || null,
      status,
      targetKind: status === "active" ? "end" : "start",
      targetAt,
      windowStart: earliestIso(members.map((m) => m.startsAt)),
      windowEnd: latestIso(members.map((m) => m.endsAt)),
      members: members
        .slice()
        .sort((a, b) => a.employeeName.localeCompare(b.employeeName, "de"))
        .map((m) => ({
          employeeName: m.employeeName,
          shiftCode: m.shiftCode,
          shiftName: m.shiftName,
          status: m.status,
          roles: m.roles || [],
        })),
    };
  });
}

/** The three shift slides the TV can show on their own. */
export const SINGLE_SHIFT_CATEGORY_TYPES = Object.freeze({
  shift_early: "early",
  shift_late: "late",
  shift_night: "night",
});

/**
 * One slot per single-shift slide (Früh, Spät, Nacht):
 *  - the running or upcoming group of today, if there is one (isNext: false);
 *  - otherwise the next group of that type from tomorrow's plan (isNext: true),
 *    so the countdown shows the time until the next shift start;
 *  - null if nothing is planned for that type.
 */
export function buildSingleShiftSlots(currentGroups, nextDayEntries) {
  const nextGroups = buildShiftGroups(
    (nextDayEntries || []).map((entry) => ({ ...entry, status: "upcoming" })),
  );
  const slots = {};
  for (const [category, type] of Object.entries(SINGLE_SHIFT_CATEGORY_TYPES)) {
    const current = currentGroups.find((group) => group.shiftType === type);
    const next = nextGroups.find((group) => group.shiftType === type);
    if (current) slots[category] = { group: current, isNext: false };
    else if (next) slots[category] = { group: next, isNext: true };
    else slots[category] = null;
  }
  return slots;
}

function earliestIso(values) {
  return values.filter(Boolean).sort()[0] || null;
}

function latestIso(values) {
  return values.filter(Boolean).sort().at(-1) || null;
}
