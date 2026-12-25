import { createDefaultPlanContext } from '../../services/planningContext.js';
import { parseOptimizationSettings } from '../../lib/optimizationSettings.js';

/** Options for generateShiftPlan with the admin setting "everybody can be planned on public holidays". */
export const holidaysForAll = () => ({ planContext: createDefaultPlanContext({ settings: parseOptimizationSettings({ holidays: { mode: 'all' } }).value }) });
