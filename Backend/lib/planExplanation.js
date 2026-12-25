/* ================================================ */
/* How was this plan created?                        */
/* Turns the report that the generator stores with     */
/* every draft into an ordered story in plain words.     */
/* Used by the admin view of a draft and by the Excel.    */
/* Only stored facts are told; what an older draft did     */
/* not store is left out.                                   */
/* ================================================ */

import { formatDecimal } from './numberFormat.js';

const MONTHS = ['', 'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const monthName = (key) => (key ? `${MONTHS[Number(key.slice(5))]} ${key.slice(0, 4)}` : '');
const yes = (value) => (value ? 'ja' : 'nein');
const people = (count) => (count === 1 ? '1 Person' : `${count} Personen`);
const days = (count) => (count === 1 ? '1 Tag' : `${count} Tage`);
const listOf = (value) => (Array.isArray(value) ? value : []);

/** Where does a shift come from? First match wins; the texts are the reasons the generator writes. */
const ORIGINS = [
  ['manual', /von Hand geändert|Manuell gesetzte Schicht/i, 'Von Hand gesetzt', 'Jemand hat diese Schicht selbst eingetragen oder geändert.'],
  ['fixed', /^Feste Planungsregel/i, 'Feste Sonderregel', 'Eine verbindliche Regel für diese Person gibt die Schicht vor.'],
  ['exchange', /^Gesamtoptimierung/i, 'Wochentausch', 'Zwei Personen haben ganze Wochen getauscht, damit der Plan gerechter wird. Die Besetzung bleibt dabei gleich.'],
  ['night', /^Nachtbesetzung aufgefüllt/i, 'Nachtschicht aufgefüllt', 'Ohne diese Schicht wären nachts zu wenige Personen da gewesen.'],
  ['colo', /^Colo-Kompetenz/i, 'Colo aufgefüllt', 'Für die Colo-Aufgaben hat noch jemand gefehlt.'],
  ['gap', /^Lücke im Block geschlossen/i, 'Lücke geschlossen', 'Ein einzelner freier Tag mitten in einer Arbeitswoche wurde gefüllt.'],
  ['hours', /Sollzeitausgleich|Zusatzdienst|Wochenend-Ausgleich|^Blockregel|Fallback Frühschicht|Überstunden erlaubt|^Tausch:|zugunsten der Stunden/i, 'Stunden ausgeglichen', 'Der Person haben Stunden zum Monatssoll gefehlt.'],
  ['colleague', /^Wunschkollege/i, 'Mit Wunschkollegen getauscht', 'So arbeiten zwei Personen zusammen, die sich das gewünscht haben.'],
  ['continued', /Blockfortsetzung/i, 'Laufender Block', 'Der Block hat schon vorher begonnen und läuft an diesem Tag weiter.'],
];
const DAILY = ['daily', null, 'Tag für Tag eingeteilt', 'Beim Durchgehen der Tage hat diese Person am besten gepasst.'];

export function originOf(reasons) {
  const text = listOf(reasons).map(String);
  return ORIGINS.find(([, pattern]) => text.some((reason) => pattern.test(reason))) || DAILY;
}

function staffingText(limits) {
  const names = { early: 'Früh', late: 'Spät', night: 'Nacht' };
  return Object.entries(names).filter(([type]) => limits?.[type]).map(([type, label]) => {
    const { min, max, overflow } = limits[type];
    return `${label} ${min ?? 0}${overflow || max === null || max === undefined ? ' oder mehr' : ` bis ${max}`}`;
  }).join(', ');
}

/** @param draft row of shiftplan_drafts (month, shifts_json, explanations, conflicts, config_snapshot, fairness) */
export function explainPlan(draft) {
  const snapshot = draft.config_snapshot || {};
  const report = snapshot.planReport || {};
  const settings = snapshot.planningSettings || {};
  const optimization = snapshot.optimization || {};
  const rotation = snapshot.rotationRules || {};
  const definitions = new Set(listOf(snapshot.shiftDefinitions).map((definition) => String(definition.code || '').toUpperCase()));
  const shifts = listOf(draft.shifts_json).filter((shift) => definitions.has(String(shift.shift_code || '').toUpperCase()));
  const steps = [];
  const step = (title, text, facts = []) => steps.push({ title, text, facts: facts.filter(Boolean) });

  /* 1 – start */
  const carry = report.previousMonthCarry;
  const batch = snapshot.planningBatch;
  step('Ausgangslage', 'Zuerst lädt der Generator, wer geplant werden darf, alle Abwesenheiten, Wünsche und Regeln.', [
    `${people(report.activeEmployees ?? Object.keys(draft.fairness || {}).length)} wurden eingeplant${report.excludedEmployees ? `, ${report.excludedEmployees} sind von der Planung ausgenommen` : ''}.`,
    batch?.type && batch.type !== 'month' ? 'Dieser Monat wurde zusammen mit weiteren Monaten als ein durchgehender Plan erstellt.' : null,
    listOf(report.adoptedAbsences).length > 0 ? `${days(report.adoptedAbsences.length)} Abwesenheit aus dem bestehenden Plan übernommen.` : null,
  ]);

  /* 2 – month before */
  if (carry) {
    const source = { plan: 'dem gültigen Schichtplan', draft: 'dem neuesten Entwurf', run: 'der gleichen Planerstellung' }[carry.source];
    step('Übergang aus dem Vormonat', carry.employees > 0
      ? `Der Plan schließt an ${monthName(carry.month)} an. Laufende Blöcke gehen weiter, und freie Tage nach Nacht- oder Wochenendarbeit werden eingehalten.`
      : `Für ${monthName(carry.month)} lag kein Plan vor. Der Monat beginnt deshalb ohne Übergang.`, [
      carry.employees > 0 ? `Übernommen: ${people(carry.employees)}${source ? ` aus ${source}` : ''}.` : null,
      listOf(carry.unknownCodes).length > 0 ? `Unbekannte Kürzel im Vormonat, als frei gezählt: ${carry.unknownCodes.join(', ')}.` : null,
      listOf(carry.unknownNames).length > 0 ? `Namen ohne Zuordnung im Vormonat: ${carry.unknownNames.join(', ')}.` : null,
    ]);
  }

  /* 3 – fixed things first */
  const rules = listOf(report.specialRules);
  const kept = listOf(report.keptManualShifts);
  if (rules.length + kept.length > 0 || snapshot.dbsPlanningConfig?.enabled) {
    step('Feste Vorgaben zuerst', 'Was verbindlich ist, steht vor allem anderen im Plan und wird später nicht mehr verschoben.', [
      rules.length > 0 ? `Feste Sonderregeln: ${rules.map((rule) => rule.employee || rule.name || rule.label).filter(Boolean).join(', ') || rules.length}.` : null,
      kept.length > 0 ? `${days(kept.length)} von Hand gesetzt und beibehalten.` : null,
      snapshot.dbsPlanningConfig?.enabled ? `${snapshot.dbsPlanningConfig.shiftCode || 'DBS'}: Der wöchentliche Wechsel im festen Personenkreis wird vor den normalen Schichten verteilt.` : null,
    ]);
  }

  /* 4 – day by day */
  const weekday = staffingText(settings.staffing?.weekday);
  step('Tag für Tag einteilen', 'Der Generator geht den Monat vom ersten bis zum letzten Tag durch. Neue Blöcke beginnen am Montag. Für jeden Platz vergleicht er alle Personen, die dürfen: Wer Wünsche dafür hat, wem Stunden fehlen und wer bisher weniger belastet war, kommt zuerst.', [
    weekday ? `Besetzung Montag bis Freitag: ${weekday}.` : null,
    settings.staffing?.saturday ? `Samstag: ${staffingText(settings.staffing.saturday)}. Sonntag: ${staffingText(settings.staffing.sunday)}.` : null,
    rotation.max_consecutive_workdays ? `Höchstens ${rotation.max_consecutive_workdays} Arbeitstage in Folge (ein Block über die ganze Woche: 7), mindestens ${rotation.min_hours_between_shifts || 11} Stunden Ruhe zwischen zwei Schichten.` : null,
    settings.varietyPriority !== undefined ? `Abwechslung: ${settings.varietyPriority} %${settings.varietySeed ? `, Startzahl ${settings.varietySeed}` : ''}.` : null,
  ]);

  /* 5 – holidays */
  if (optimization.holidays) {
    const rule = optimization.holidays;
    const open = listOf(report.openHolidays);
    const long = rule.mode === 'long_blocks';
    step('Feiertage', long
      ? `Am Feiertag arbeitet nur, wer ${rule.min_days === 7 ? 'die ganze Woche arbeitet' : 'in dieser Woche sieben Tage oder sechs Tage mit Samstag arbeitet'}. Für alle anderen bleibt der Tag frei, weil die Vorgesetzten ihn selbst planen.`
      : 'Am Feiertag können alle eingeplant werden. Es gilt die Besetzung für Feiertage.', long ? open.map((entry) => {
      const missing = [...listOf(entry.open).map((item) => `${{ early: 'Früh', late: 'Spät', night: 'Nacht' }[item.type]} ${item.missing}`), ...(entry.colo > 0 ? [`Colo ${entry.colo}`] : [])];
      const planned = entry.planned.early + entry.planned.late + entry.planned.night;
      return `${entry.name} (${entry.date.slice(8)}.${entry.date.slice(5, 7)}.): ${people(planned)} eingeplant${missing.length > 0 ? `, noch offen: ${missing.join(', ')}` : ', Mindestbesetzung erreicht'}.`;
    }) : []);
  }

  /* 6 – closing gaps */
  const extra = (list, text) => (listOf(list).length > 0 ? text(list.length) : null);
  step('Stunden und Lücken ausgleichen', 'Danach bekommen Personen mit fehlenden Stunden weitere Schichten, solange Regeln und Besetzung das zulassen. Fehlt noch jemand in der Nacht oder bei Colo, wird nachbesetzt.', [
    settings.monthlyTargetHours ? `Monatssoll im Durchschnitt: ${formatDecimal(settings.monthlyTargetHours)} Stunden.` : null,
    extra(report.nightTopUp, (count) => `Nachtschicht: ${count} ${count === 1 ? 'Block' : 'Blöcke'} ergänzt.`),
    extra(report.coloRepair, (count) => `Colo: ${days(count)} ergänzt.`),
    extra(report.holeRepair, (count) => `${days(count)} mitten in einer Arbeitswoche geschlossen.`),
    extra(report.balanceOverstaff, (count) => `${days(count)} bewusst über der üblichen Besetzung, damit Stunden aufgeholt werden.`),
    extra(report.neverTogether, (count) => `${count}-mal eingegriffen, weil zwei Personen nicht zusammen arbeiten sollen.`),
  ]);

  /* 7 – exchange */
  const exchange = report.optimization;
  if (exchange) {
    const goals = exchange.enabled && exchange.before?.byGoal ? Object.entries(exchange.before.byGoal)
      .map(([key, before]) => ({ key, gain: before - (exchange.after?.byGoal?.[key] ?? before) })).filter((entry) => GOALS[entry.key] && entry.gain > 0.5)
      .sort((left, right) => right.gain - left.gain).slice(0, 4).map((entry) => GOALS[entry.key]) : [];
    step('Wochen tauschen', exchange.enabled
      ? 'Zum Schluss betrachtet ODIN GO den ganzen Zeitraum auf einmal und tauscht ganze Wochen zwischen zwei Personen. Ein Tausch bleibt nur, wenn der Plan insgesamt besser wird und keine Regel verletzt.'
      : `Dieser Schritt wurde nicht ausgeführt. ${exchange.reason || ''}`.trim(), exchange.enabled ? [
      `${exchange.attempts ?? 0} Tauschmöglichkeiten geprüft, ${exchange.accepted ?? 0} übernommen. Dadurch haben sich ${days(exchange.changedCells ?? 0)} bei ${people(exchange.changedPeople ?? 0)} geändert.`,
      goals.length > 0 ? `Am meisten verbessert: ${goals.join(', ')}.` : null,
    ] : []);
  }

  /* 8 – check */
  const conflicts = listOf(draft.conflicts);
  const critical = conflicts.filter((conflict) => conflict.severity === 'critical').length;
  step('Prüfen', 'Der fertige Plan wird noch einmal vollständig gegen alle Regeln geprüft. Was nicht erfüllt werden konnte, steht als Hinweis im Entwurf.', [
    critical > 0 ? `${critical} wichtige ${critical === 1 ? 'Stelle ist' : 'Stellen sind'} offen geblieben.` : 'Es ist keine wichtige Stelle offen geblieben.',
    `${conflicts.filter((conflict) => conflict.severity === 'warning').length} weitere Hinweise.`,
  ]);

  /* where the shifts come from, and the reason of every single one */
  const explanations = draft.explanations || {};
  const origins = new Map();
  const cells = shifts.map((shift) => {
    const reasons = listOf(explanations[`${shift.employee_name}_${shift.day}`]?.reasons).map(String);
    const [key, , label, text] = shift.manual_override ? ORIGINS[0] : originOf(reasons);
    if (!origins.has(key)) origins.set(key, { key, label, text, count: 0 });
    origins.get(key).count += 1;
    return { employee: shift.employee_name, day: Number(shift.day), code: String(shift.shift_code).toUpperCase(), origin: label, reasons };
  }).sort((left, right) => left.employee.localeCompare(right.employee, 'de') || left.day - right.day);

  const generator = optimization.generator;
  const usedSettings = [
    ['Abwechslung', settings.varietyPriority !== undefined ? `${settings.varietyPriority} %` : null],
    ['Überstunden', settings.overtimeUnlimited ? 'unbegrenzt' : settings.maxOvertimeHours !== undefined ? `höchstens ${formatDecimal(settings.maxOvertimeHours ?? 0)} Stunden` : null],
    ['Fehlende Stunden aufholen', settings.maxCatchupHours !== undefined ? `höchstens ${settings.maxCatchupHours} Stunden pro Monat` : null],
    ['Freie Tage nach Nachtschicht', rotation.free_days_after_night ?? null],
    ['Freie Tage nach Wochenendarbeit', rotation.free_days_after_weekend ?? null],
    ['Wochenenden pro Monat', rotation.max_weekends_per_month ? `höchstens ${rotation.max_weekends_per_month}` : null],
    ['Stundenausgleich am Wochenende', generator ? yes(generator.fill_weekends) : null],
    ['Gewünschte freie Wochentage im Notfall nutzen', generator ? yes(generator.use_blocked_weekdays) : null],
    ['Frühschicht als Ausweichschicht', generator ? yes(generator.early_fallback) : null],
    ['Gründlichkeit der Suche', generator ? { quick: 'schnell', normal: 'normal', thorough: 'gründlich' }[generator.thoroughness] : null],
  ].filter(([, value]) => value !== null && value !== undefined).map(([label, value]) => ({ label, value: String(value) }));

  return {
    month: draft.month, version: draft.version, createdAt: snapshot.generatedAt || draft.created_at || null, createdBy: draft.created_by || null,
    steps, settings: usedSettings, origins: [...origins.values()].sort((left, right) => right.count - left.count), cells, total: cells.length,
  };
}

const GOALS = {
  weekend_fairness: 'gerechtere Wochenenden', consecutive_weekends: 'weniger Wochenenden in Folge', free_weekends: 'mehr freie Wochenenden',
  holiday_fairness: 'gerechtere Feiertage', night_fairness: 'gerechtere Nachtschichten', late_fairness: 'gerechtere Spätschichten',
  workload: 'gleichmäßigere Arbeitszeit', general_wishes: 'mehr erfüllte Schichtwünsche', week_exceptions: 'mehr erfüllte Wochenwünsche',
  quotas: 'gewünschte Anzahl an Nacht- und Spätwochen', weekend_late: 'Spätschicht am Wochenende', bad_changes: 'weniger ungünstige Schichtwechsel',
  blocks: 'bessere Schichtblöcke', limits: 'Grenzwerte',
};
