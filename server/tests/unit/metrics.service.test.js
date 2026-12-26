import { describe, expect, it } from 'vitest';
import {
  aggregateMetrics,
  buildObservationWindow,
  calculatePercentile,
} from '../../src/services/metrics.service.js';

describe('metrics.service.js (pure aggregation)', () => {
  describe('calculatePercentile (linear interpolation)', () => {
    it('computes P50, P95, P99 correctly on unsorted values', () => {
      // Sorted: [100, 120, 140, 160, 200] (n = 5, indices 0..4)
      // P50: r = 0.50 * 4 = 2.0 -> 140
      // P95: r = 0.95 * 4 = 3.8 -> 160 + 0.8 * (200 - 160) = 192
      // P99: r = 0.99 * 4 = 3.96 -> 160 + 0.96 * (200 - 160) = 198.4
      const values = [200, 100, 160, 120, 140];
      expect(calculatePercentile(values, 50)).toBe(140);
      expect(calculatePercentile(values, 95)).toBe(192);
      expect(calculatePercentile(values, 99)).toBe(198.4);
    });

    it('handles single value and empty arrays', () => {
      expect(calculatePercentile([125], 95)).toBe(125);
      expect(calculatePercentile([], 50)).toBeNull();
      expect(calculatePercentile([10, Number.NaN], 50)).toBeNull();
    });
  });

  describe('aggregateMetrics', () => {
    it('aggregates normal samples with arithmetic mean error rate when requestCount is absent', () => {
      const start = '2026-12-20T10:00:00.000Z';
      const samples = [
        { timestamp: '2026-12-20T10:05:00.000Z', latencyMs: 140, errorRate: 1.0, cpuUsage: 40, memoryUsage: 50, throughput: 200 },
        { timestamp: '2026-12-20T10:01:00.000Z', latencyMs: 100, errorRate: 0.5, cpuUsage: 30, memoryUsage: 40, throughput: 220 },
        { timestamp: '2026-12-20T10:03:00.000Z', latencyMs: 120, errorRate: 0.0, cpuUsage: 50, memoryUsage: 45, throughput: 210 },
      ];

      const result = aggregateMetrics(samples, {
        anchorTime: start,
        durationMinutes: 15,
        minSampleCount: 3,
      });

      expect(result.status).toBe('ok');
      expect(result.sampleCount).toBe(3);
      expect(result.errorRateMethod).toBe('arithmetic_mean');
      expect(result.window.durationMinutes).toBe(15);
      expect(result.metrics).toEqual({
        avgLatency: 120,
        p50Latency: 120,
        p95Latency: 138,
        p99Latency: 139.6,
        errorRate: 0.5,
        avgCpuUsage: 40,
        maxCpuUsage: 50,
        avgMemoryUsage: 45,
        maxMemoryUsage: 50,
        avgThroughput: 210,
      });
    });

    it('calculates weighted error rate when requestCount is provided on all samples', () => {
      // Weighted: (1 * 900 + 10 * 100) / 1000 = 1900 / 1000 = 1.9% (vs arithmetic mean 5.5%)
      const samples = [
        { timestamp: '2026-12-20T10:01:00.000Z', latencyMs: 100, errorRate: 1, cpuUsage: 30, memoryUsage: 40, throughput: 100, requestCount: 900 },
        { timestamp: '2026-12-20T10:02:00.000Z', latencyMs: 150, errorRate: 10, cpuUsage: 40, memoryUsage: 50, throughput: 100, requestCount: 100 },
      ];

      const result = aggregateMetrics(samples, {
        anchorTime: '2026-12-20T10:00:00.000Z',
        durationMinutes: 10,
        minSampleCount: 2,
      });

      expect(result.status).toBe('ok');
      expect(result.errorRateMethod).toBe('weighted_by_request_count');
      expect(result.totalRequests).toBe(1000);
      expect(result.metrics.errorRate).toBe(1.9);
    });

    it('filters samples outside the observation window', () => {
      const window = buildObservationWindow('2026-12-20T10:00:00.000Z', 10);
      const samples = [
        { timestamp: '2026-12-20T09:59:59.000Z', latencyMs: 999, errorRate: 50, cpuUsage: 99, memoryUsage: 99, throughput: 1 },
        { timestamp: '2026-12-20T10:00:00.000Z', latencyMs: 100, errorRate: 0.5, cpuUsage: 30, memoryUsage: 40, throughput: 200 },
        { timestamp: '2026-12-20T10:10:00.000Z', latencyMs: 120, errorRate: 0.5, cpuUsage: 32, memoryUsage: 42, throughput: 210 },
        { timestamp: '2026-12-20T10:10:01.000Z', latencyMs: 888, errorRate: 40, cpuUsage: 95, memoryUsage: 95, throughput: 2 },
      ];

      const result = aggregateMetrics(samples, {
        windowStart: window.start,
        windowEnd: window.end,
        minSampleCount: 2,
      });

      expect(result.status).toBe('ok');
      expect(result.sampleCount).toBe(2);
      expect(result.excludedOutOfWindowCount).toBe(2);
      expect(result.metrics.avgLatency).toBe(110);
    });

    it('handles empty samples, single sample, and insufficient samples explicitly', () => {
      const empty = aggregateMetrics([], {
        anchorTime: '2026-12-20T10:00:00.000Z',
        durationMinutes: 15,
      });
      expect(empty.status).toBe('empty');
      expect(empty.metrics).toBeNull();

      const single = aggregateMetrics(
        [{ timestamp: '2026-12-20T10:01:00.000Z', latencyMs: 130, errorRate: 1, cpuUsage: 35, memoryUsage: 42, throughput: 180 }],
        {
          anchorTime: '2026-12-20T10:00:00.000Z',
          durationMinutes: 15,
          minSampleCount: 5,
        }
      );
      expect(single.status).toBe('insufficient_samples');
      expect(single.sampleCount).toBe(1);
      expect(single.metrics.p95Latency).toBe(130);
    });

    it('rejects missing or non-finite metric values without coercing them to zero', () => {
      const samples = [
        { timestamp: '2026-12-20T10:01:00.000Z', latencyMs: 120, errorRate: 0.5, cpuUsage: 35, memoryUsage: 42, throughput: 200 },
        { timestamp: '2026-12-20T10:02:00.000Z', latencyMs: Number.POSITIVE_INFINITY, errorRate: null, cpuUsage: 35, memoryUsage: 42, throughput: 200 },
      ];

      const result = aggregateMetrics(samples, {
        anchorTime: '2026-12-20T10:00:00.000Z',
        durationMinutes: 15,
      });

      expect(result.status).toBe('invalid');
      expect(result.invalidSampleCount).toBe(1);
      expect(result.metrics).toBeNull();
    });
  });
});
