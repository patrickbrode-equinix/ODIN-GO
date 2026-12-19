import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { evaluateKpiStatus, evaluateKpiTrend, isKpiValueStale } from '../lib/operationsKpiEvaluation.js';

describe('evaluateKpiStatus', () => {
  it('reports no_data instead of silently treating a missing value as 0', () => {
    assert.equal(evaluateKpiStatus({ evaluationDirection: 'higher_better', targetValue: 95 }, null), 'no_data');
    assert.equal(evaluateKpiStatus({ evaluationDirection: 'higher_better', targetValue: 95 }, undefined), 'no_data');
  });

  it('reports not_evaluated when no evaluation direction is configured', () => {
    assert.equal(evaluateKpiStatus({ evaluationDirection: 'none' }, 42), 'not_evaluated');
  });

  it('reports not_evaluated when the direction needs a target that is missing', () => {
    assert.equal(evaluateKpiStatus({ evaluationDirection: 'higher_better' }, 42), 'not_evaluated');
  });

  it('evaluates higher_better against target and thresholds', () => {
    const kpi = { evaluationDirection: 'higher_better', targetValue: 95, warningThreshold: 90, criticalThreshold: 80 };
    assert.equal(evaluateKpiStatus(kpi, 97), 'good');
    assert.equal(evaluateKpiStatus(kpi, 85), 'warning');
    assert.equal(evaluateKpiStatus(kpi, 75), 'critical');
  });

  it('evaluates lower_better against target and thresholds', () => {
    const kpi = { evaluationDirection: 'lower_better', targetValue: 5, warningThreshold: 10, criticalThreshold: 20 };
    assert.equal(evaluateKpiStatus(kpi, 3), 'good');
    assert.equal(evaluateKpiStatus(kpi, 12), 'warning');
    assert.equal(evaluateKpiStatus(kpi, 25), 'critical');
  });

  it('evaluates target_range', () => {
    const kpi = { evaluationDirection: 'target_range', targetRangeMin: 90, targetRangeMax: 110, warningThreshold: 5 };
    assert.equal(evaluateKpiStatus(kpi, 100), 'good');
    assert.equal(evaluateKpiStatus(kpi, 113), 'warning');
    assert.equal(evaluateKpiStatus(kpi, 130), 'critical');
  });

  it('evaluates exact_target', () => {
    const kpi = { evaluationDirection: 'exact_target', targetValue: 10, warningThreshold: 1 };
    assert.equal(evaluateKpiStatus(kpi, 10), 'good');
    assert.equal(evaluateKpiStatus(kpi, 10.5), 'warning');
    assert.equal(evaluateKpiStatus(kpi, 20), 'critical');
  });

  it('does not allow a percent KPI value above 100 to be rejected by status evaluation (values are not capped)', () => {
    const kpi = { evaluationDirection: 'higher_better', targetValue: 95 };
    assert.equal(evaluateKpiStatus(kpi, 140), 'good');
  });
});

describe('evaluateKpiTrend', () => {
  it('returns null with nothing to compare against', () => {
    assert.equal(evaluateKpiTrend(10, null, 'higher_better'), null);
    assert.equal(evaluateKpiTrend(null, 10, 'higher_better'), null);
  });

  it('flags an increase as improving for higher_better and worsening for lower_better', () => {
    assert.equal(evaluateKpiTrend(60, 50, 'higher_better').direction, 'up');
    assert.equal(evaluateKpiTrend(60, 50, 'lower_better').direction, 'down');
  });

  it('is flat when nothing changed', () => {
    assert.deepEqual(evaluateKpiTrend(50, 50, 'higher_better'), { delta: 0, direction: 'flat' });
  });
});

describe('isKpiValueStale', () => {
  it('is stale when there is no data at all', () => {
    assert.equal(isKpiValueStale(null, 'monthly'), true);
  });

  it('is not stale within the reporting interval, and stale after it', () => {
    const now = new Date('2027-02-15T00:00:00Z');
    assert.equal(isKpiValueStale('2027-02-01T00:00:00Z', 'monthly', now), false);
    assert.equal(isKpiValueStale('2026-10-01T00:00:00Z', 'monthly', now), true);
  });
});
