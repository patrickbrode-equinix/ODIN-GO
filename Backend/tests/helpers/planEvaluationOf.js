import { evaluatePlans } from '../../lib/planEvaluation.js';

/** The evaluation people see in the draft, for a run of runPlanning(). change(settings) tries other admin settings on the same cells. */
export function evaluationOf(run, change = (settings) => settings) {
  const context = run.plans[0].result.planReport.evaluationContext;
  return evaluatePlans({ ...context, settings: change(context.settings) }, run.plans.map(({ month, result }) => ({ month, shifts: result.shifts, conflicts: result.conflicts })));
}
