/**
 * Shared metric metadata and direction configuration.
 * Reused by baseline comparison (Phase 5) and regression detection (Phase 6).
 */
export const METRIC_DIRECTIONS = Object.freeze({
  avgLatency: 'lower_is_better',
  p50Latency: 'lower_is_better',
  p95Latency: 'lower_is_better',
  p99Latency: 'lower_is_better',
  errorRate: 'lower_is_better',
  avgCpuUsage: 'lower_is_better',
  maxCpuUsage: 'lower_is_better',
  avgMemoryUsage: 'lower_is_better',
  maxMemoryUsage: 'lower_is_better',
  avgThroughput: 'higher_is_better',
});

export const COMPARABLE_METRICS = Object.freeze(Object.keys(METRIC_DIRECTIONS));

export const METRIC_UNITS = Object.freeze({
  avgLatency: 'ms',
  p50Latency: 'ms',
  p95Latency: 'ms',
  p99Latency: 'ms',
  errorRate: 'percentage points',
  avgCpuUsage: 'percentage points',
  maxCpuUsage: 'percentage points',
  avgMemoryUsage: 'percentage points',
  maxMemoryUsage: 'percentage points',
  avgThroughput: 'req/s',
});

/**
 * Resolves policy alias names to canonical aggregated metric keys.
 */
export const METRIC_ALIASES = Object.freeze({
  latencyP95: 'p95Latency',
  latencyP99: 'p99Latency',
  cpuUsage: 'avgCpuUsage',
  memoryUsage: 'avgMemoryUsage',
  throughput: 'avgThroughput',
});

export const resolveCanonicalMetric = (metricName) =>
  METRIC_ALIASES[metricName] || metricName;

export const getMetricDirection = (metricName) => {
  const canonical = resolveCanonicalMetric(metricName);
  return METRIC_DIRECTIONS[canonical] || null;
};

export const isFiniteNumber = (value) =>
  typeof value === 'number' && Number.isFinite(value);

export const roundNumber = (value, decimals = 2) => {
  if (!isFiniteNumber(value)) return null;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
