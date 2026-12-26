import { describe, expect, it } from 'vitest';
import { compareDeployments } from '../../src/services/baseline.service.js';
import { makeReleaseDecision } from '../../src/services/decision.service.js';
import { aggregateMetrics } from '../../src/services/metrics.service.js';
import { evaluatePolicy } from '../../src/services/policy.service.js';
import { detectRegressions } from '../../src/services/regression.service.js';

const buildAgg = (overrides = {}, { start = '2026-12-20T10:00:00.000Z', count = 10, durationMinutes = 15 } = {}) => {
  const samples = Array.from({ length: count }, (_, i) => ({
    timestamp: new Date(new Date(start).getTime() + i * 60 * 1000).toISOString(),
    latencyMs: 120,
    errorRate: 0.5,
    cpuUsage: 35,
    memoryUsage: 42,
    throughput: 200,
    ...overrides,
  }));
  return aggregateMetrics(samples, { anchorTime: start, durationMinutes, minSampleCount: 1 });
};

const prodPolicy = {
  _id: 'pol-1',
  name: 'Production Release Policy',
  version: 1,
  warningBehavior: 'hold',
  minSampleCount: 10,
  windowMinutes: 15,
  conditions: [
    { metric: 'latencyP95', operator: 'lessThan', threshold: 300, severity: 'critical' },
    { metric: 'errorRate', operator: 'lessThan', threshold: 2, severity: 'critical' },
    { metric: 'memoryUsage', operator: 'lessThan', threshold: 85, severity: 'warning' },
  ],
};

describe('Phase 6 Pure Engines (regression, policy, decision)', () => {
  it('detects direction-aware regressions and defers zero-baseline metrics to absolute policy checks', () => {
    const base = buildAgg({ latencyMs: 120, errorRate: 0, throughput: 200 });
    const curr = buildAgg(
      { latencyMs: 480, errorRate: 3, throughput: 120 },
      { start: '2026-12-21T10:00:00.000Z' }
    );
    const comp = compareDeployments(base, curr, { minSampleCount: 10, expectedDurationMinutes: 15 });
    const regs = detectRegressions(comp, { avgLatency: 25, avgThroughput: 20 });
    const byMetric = Object.fromEntries(regs.map((r) => [r.metric, r]));

    expect(byMetric.avgLatency.regressionDetected).toBe(true);
    expect(byMetric.avgThroughput.regressionDetected).toBe(true);
    expect(byMetric.errorRate.evaluationMode).toBe('absolute_threshold_zero_baseline');
    expect(byMetric.errorRate.regressionDetected).toBe(false);
  });

  it('produces PROMOTE when all checks pass with valid baseline and samples', () => {
    const base = buildAgg({ latencyMs: 120, errorRate: 0.5, memoryUsage: 42 });
    const curr = buildAgg({ latencyMs: 130, errorRate: 0.6, memoryUsage: 45 }, { start: '2026-12-21T10:00:00.000Z' });
    const comparisonResult = compareDeployments(base, curr, { minSampleCount: 10, expectedDurationMinutes: 15 });
    const regressionResults = detectRegressions(comparisonResult);
    const policyEvaluation = evaluatePolicy(prodPolicy, curr.metrics);
    const outcome = makeReleaseDecision({ policy: prodPolicy, comparisonResult, policyEvaluation, hasBaseline: true, regressionResults });

    expect(outcome.decision).toBe('PROMOTE');
  });

  it('produces REJECT on critical policy failure even when baseline is zero', () => {
    const base = buildAgg({ latencyMs: 120, errorRate: 0 });
    const curr = buildAgg({ latencyMs: 480, errorRate: 8.2, memoryUsage: 81 }, { start: '2026-12-21T10:00:00.000Z' });
    const comparisonResult = compareDeployments(base, curr, { minSampleCount: 10, expectedDurationMinutes: 15 });
    const policyEvaluation = evaluatePolicy(prodPolicy, curr.metrics);
    const outcome = makeReleaseDecision({ policy: prodPolicy, comparisonResult, policyEvaluation, hasBaseline: true });

    expect(outcome.decision).toBe('REJECT');
    expect(outcome.criticalFailures.length).toBeGreaterThanOrEqual(2);
  });

  it('produces HOLD for warning failure by default, and PROMOTE with warningBehavior=promote_with_warning', () => {
    const base = buildAgg({ latencyMs: 120, errorRate: 0.5, memoryUsage: 50 });
    const curr = buildAgg({ latencyMs: 140, errorRate: 0.8, memoryUsage: 90 }, { start: '2026-12-21T10:00:00.000Z' });
    const comparisonResult = compareDeployments(base, curr, { minSampleCount: 10, expectedDurationMinutes: 15 });

    const holdEval = evaluatePolicy(prodPolicy, curr.metrics);
    expect(
      makeReleaseDecision({ policy: prodPolicy, comparisonResult, policyEvaluation: holdEval, hasBaseline: true }).decision
    ).toBe('HOLD');

    const permissivePolicy = { ...prodPolicy, warningBehavior: 'promote_with_warning' };
    const promoEval = evaluatePolicy(permissivePolicy, curr.metrics);
    const promoOutcome = makeReleaseDecision({
      policy: permissivePolicy,
      comparisonResult,
      policyEvaluation: promoEval,
      hasBaseline: true,
    });
    expect(promoOutcome.decision).toBe('PROMOTE');
    expect(promoOutcome.warnings.length).toBeGreaterThan(0);
  });

  it('produces HOLD when baseline is missing, samples are insufficient, or required metrics are missing', () => {
    const curr = buildAgg({ latencyMs: 120, errorRate: 0.5 });
    const policyEvaluation = evaluatePolicy(prodPolicy, curr.metrics);
    expect(
      makeReleaseDecision({ policy: prodPolicy, comparisonResult: { comparable: false }, policyEvaluation, hasBaseline: false }).decision
    ).toBe('HOLD');

    const smallCurr = buildAgg({ latencyMs: 120, errorRate: 0.5 }, { count: 3 });
    const smallComp = compareDeployments(curr, smallCurr, { minSampleCount: 10, expectedDurationMinutes: 15 });
    expect(
      makeReleaseDecision({ policy: prodPolicy, comparisonResult: smallComp, policyEvaluation, hasBaseline: true }).decision
    ).toBe('HOLD');

    const missingEval = evaluatePolicy(prodPolicy, { errorRate: 0.5 });
    expect(missingEval.hasMissingMetrics).toBe(true);
    expect(
      makeReleaseDecision({
        policy: prodPolicy,
        comparisonResult: { comparable: true },
        policyEvaluation: missingEval,
        hasBaseline: true,
      }).decision
    ).toBe('HOLD');
  });
});
