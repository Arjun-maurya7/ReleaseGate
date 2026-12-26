import { describe, expect, it } from 'vitest';
import {
  calculateMetricDelta,
  compareDeployments,
} from '../../src/services/baseline.service.js';
import { aggregateMetrics } from '../../src/services/metrics.service.js';

const makeAgg = (overrides = {}, { start = '2026-12-20T10:00:00.000Z', durationMinutes = 15, count = 10 } = {}) => {
  const samples = Array.from({ length: count }, (_, i) => ({
    timestamp: new Date(new Date(start).getTime() + i * 60 * 1000).toISOString(),
    latencyMs: 120,
    errorRate: 0.5,
    cpuUsage: 35,
    memoryUsage: 42,
    throughput: 200,
    ...overrides,
  }));

  return aggregateMetrics(samples, {
    anchorTime: start,
    durationMinutes,
    minSampleCount: 1,
  });
};

describe('baseline.service.js (pure baseline comparison)', () => {
  it('computes percentage change and absolute difference for degraded latency & error rate', () => {
    const baseline = makeAgg({ latencyMs: 120, errorRate: 0.5, cpuUsage: 35, memoryUsage: 42, throughput: 200 });
    const current = makeAgg(
      { latencyMs: 480, errorRate: 8.2, cpuUsage: 78, memoryUsage: 81, throughput: 150 },
      { start: '2026-12-21T10:00:00.000Z' }
    );

    const result = compareDeployments(baseline, current, {
      minSampleCount: 10,
      expectedDurationMinutes: 15,
    });

    expect(result.comparable).toBe(true);
    expect(result.reason).toBe('ok');

    const byMetric = Object.fromEntries(result.comparisons.map((c) => [c.metric, c]));
    expect(byMetric.avgLatency.percentageChange).toBe(300);
    expect(byMetric.avgLatency.absoluteDiff).toBe(360);
    expect(byMetric.errorRate.percentageChange).toBe(1540);
    expect(byMetric.avgThroughput.direction).toBe('higher_is_better');
    expect(byMetric.avgThroughput.percentageChange).toBe(-25);
  });

  it('reports improved throughput correctly', () => {
    const delta = calculateMetricDelta('avgThroughput', 200, 260);
    expect(delta.comparable).toBe(true);
    expect(delta.direction).toBe('higher_is_better');
    expect(delta.absoluteDiff).toBe(60);
    expect(delta.percentageChange).toBe(30);
    expect(delta.note).toMatch(/improved/i);
  });

  it('handles zero baseline error rate with absolute diff and no Infinity/NaN', () => {
    const delta = calculateMetricDelta('errorRate', 0, 2);
    expect(delta.comparable).toBe(true);
    expect(delta.comparisonMethod).toBe('absolute_and_policy_threshold');
    expect(delta.absoluteDiff).toBe(2);
    expect(delta.percentageChange).toBeNull();
    expect(delta.note).toMatch(/\+2 percentage points/i);
    expect(delta.note).toMatch(/absolute policy thresholds/i);
  });

  it('handles missing baseline and insufficient samples explicitly', () => {
    const current = makeAgg();
    const missing = compareDeployments(null, current);
    expect(missing.comparable).toBe(false);
    expect(missing.reason).toBe('missing_baseline');

    const baseline = makeAgg({}, { count: 10 });
    const smallCurrent = makeAgg({}, { count: 3 });
    const insufficient = compareDeployments(baseline, smallCurrent, { minSampleCount: 10 });
    expect(insufficient.comparable).toBe(false);
    expect(insufficient.reason).toBe('insufficient_current_samples');
  });

  it('rejects unequal observation window durations', () => {
    const base15 = makeAgg({}, { durationMinutes: 15, count: 10 });
    const curr30 = makeAgg({}, { durationMinutes: 30, count: 10 });

    const result = compareDeployments(base15, curr30, { minSampleCount: 10 });
    expect(result.comparable).toBe(false);
    expect(result.reason).toBe('unequal_observation_windows');
  });

  it('handles null and non-finite metric values gracefully', () => {
    const nullDelta = calculateMetricDelta('avgLatency', 120, null);
    expect(nullDelta.comparable).toBe(false);
    expect(nullDelta.comparisonMethod).toBe('missing_value');

    const nanDelta = calculateMetricDelta('avgLatency', Number.NaN, 150);
    expect(nanDelta.comparable).toBe(false);
    expect(nanDelta.absoluteDiff).toBeNull();
  });
});
