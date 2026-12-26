import { isFiniteNumber, roundNumber } from './metricsConfig.js';

const REQUIRED_NUMERIC_FIELDS = [
  'latencyMs',
  'errorRate',
  'cpuUsage',
  'memoryUsage',
  'throughput',
];

const toValidDate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * Computes a linear-interpolated percentile (0-100) from an array of numbers.
 * Caller may pass unsorted values; the array is copied and sorted ascending.
 */
export const calculatePercentile = (values, percentile) => {
  if (!Array.isArray(values) || values.length === 0) return null;
  if (!isFiniteNumber(percentile) || percentile < 0 || percentile > 100) return null;
  if (values.some((v) => !isFiniteNumber(v))) return null;

  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) {
    return roundNumber(sorted[0]);
  }

  const rank = (percentile / 100) * (sorted.length - 1);
  const lowerIndex = Math.floor(rank);
  const upperIndex = Math.ceil(rank);
  const fraction = rank - lowerIndex;

  if (lowerIndex === upperIndex || upperIndex >= sorted.length) {
    return roundNumber(sorted[lowerIndex]);
  }

  const interpolated =
    sorted[lowerIndex] + fraction * (sorted[upperIndex] - sorted[lowerIndex]);
  return roundNumber(interpolated);
};

/**
 * Builds an observation window [anchorTime, anchorTime + durationMinutes].
 */
export const buildObservationWindow = (anchorTime, durationMinutes) => {
  const start = toValidDate(anchorTime);
  if (!start || !isFiniteNumber(durationMinutes) || durationMinutes <= 0) {
    return null;
  }
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    durationMinutes: roundNumber(durationMinutes, 2),
  };
};

/**
 * Filters raw metric samples to those whose valid timestamps fall inside
 * [windowStart, windowEnd] (inclusive). Tracks invalid timestamps explicitly.
 */
export const filterSamplesByWindow = (samples, windowStart, windowEnd) => {
  if (!Array.isArray(samples)) {
    return { filtered: [], invalidTimestampCount: 0, excludedOutOfWindowCount: 0 };
  }

  const startDate = toValidDate(windowStart);
  const endDate = toValidDate(windowEnd);
  const startMs = startDate ? startDate.getTime() : null;
  const endMs = endDate ? endDate.getTime() : null;

  const filtered = [];
  let invalidTimestampCount = 0;
  let excludedOutOfWindowCount = 0;

  for (const sample of samples) {
    const ts = toValidDate(sample?.timestamp);
    if (!ts) {
      invalidTimestampCount += 1;
      continue;
    }

    const ms = ts.getTime();
    if ((startMs !== null && ms < startMs) || (endMs !== null && ms > endMs)) {
      excludedOutOfWindowCount += 1;
      continue;
    }

    filtered.push({ ...sample, _parsedTimestamp: ts });
  }

  return { filtered, invalidTimestampCount, excludedOutOfWindowCount };
};

const validateNumericSample = (sample) => {
  const errors = [];

  for (const field of REQUIRED_NUMERIC_FIELDS) {
    const value = sample?.[field];
    if (!isFiniteNumber(value)) {
      errors.push(`${field} must be a finite number`);
      continue;
    }
    if ((field === 'latencyMs' || field === 'throughput') && value < 0) {
      errors.push(`${field} cannot be negative`);
    }
    if (
      (field === 'errorRate' || field === 'cpuUsage' || field === 'memoryUsage') &&
      (value < 0 || value > 100)
    ) {
      errors.push(`${field} must be between 0 and 100`);
    }
  }

  if (
    sample?.requestCount !== undefined &&
    sample?.requestCount !== null &&
    (!isFiniteNumber(sample.requestCount) ||
      !Number.isInteger(sample.requestCount) ||
      sample.requestCount < 0)
  ) {
    errors.push('requestCount must be a non-negative integer when provided');
  }

  return errors;
};

/**
 * Pure deterministic metrics aggregation service.
 *
 * Accepts raw sample objects and optional observation window configuration.
 * Never coerces missing/invalid values into zeros.
 */
export const aggregateMetrics = (samples, options = {}) => {
  const {
    windowStart = null,
    windowEnd = null,
    anchorTime = null,
    durationMinutes = null,
    minSampleCount = 1,
  } = options;

  let resolvedWindow = null;
  if (windowStart && windowEnd) {
    const s = toValidDate(windowStart);
    const e = toValidDate(windowEnd);
    if (!s || !e || e < s) {
      return {
        status: 'invalid',
        reason: 'Invalid observation window boundaries',
        sampleCount: 0,
        invalidSampleCount: 0,
        excludedOutOfWindowCount: 0,
        window: null,
        metrics: null,
        errorRateMethod: 'unavailable',
      };
    }
    resolvedWindow = {
      start: s.toISOString(),
      end: e.toISOString(),
      durationMinutes: roundNumber((e.getTime() - s.getTime()) / (60 * 1000), 2),
    };
  } else if (anchorTime && durationMinutes !== null) {
    resolvedWindow = buildObservationWindow(anchorTime, durationMinutes);
    if (!resolvedWindow) {
      return {
        status: 'invalid',
        reason: 'Invalid anchorTime or durationMinutes for observation window',
        sampleCount: 0,
        invalidSampleCount: 0,
        excludedOutOfWindowCount: 0,
        window: null,
        metrics: null,
        errorRateMethod: 'unavailable',
      };
    }
  }

  if (!Array.isArray(samples)) {
    return {
      status: 'invalid',
      reason: 'Samples must be an array',
      sampleCount: 0,
      invalidSampleCount: 0,
      excludedOutOfWindowCount: 0,
      window: resolvedWindow,
      metrics: null,
      errorRateMethod: 'unavailable',
    };
  }

  const { filtered, invalidTimestampCount, excludedOutOfWindowCount } =
    filterSamplesByWindow(
      samples,
      resolvedWindow?.start ?? null,
      resolvedWindow?.end ?? null
    );

  const validSamples = [];
  let invalidSampleCount = invalidTimestampCount;
  const validationIssues = [];

  for (const sample of filtered) {
    const errs = validateNumericSample(sample);
    if (errs.length > 0) {
      invalidSampleCount += 1;
      validationIssues.push(...errs);
      continue;
    }
    validSamples.push(sample);
  }

  // If no explicit window was supplied, derive observed bounds from valid samples
  if (!resolvedWindow && validSamples.length > 0) {
    const sortedMs = validSamples
      .map((s) => s._parsedTimestamp.getTime())
      .sort((a, b) => a - b);
    const startMs = sortedMs[0];
    const endMs = sortedMs[sortedMs.length - 1];
    resolvedWindow = {
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      durationMinutes: roundNumber((endMs - startMs) / (60 * 1000), 2),
    };
  }

  const sampleCount = validSamples.length;

  if (sampleCount === 0) {
    return {
      status: invalidSampleCount > 0 ? 'invalid' : 'empty',
      reason:
        invalidSampleCount > 0
          ? `No valid metric samples found (${invalidSampleCount} invalid sample(s))`
          : 'No metric samples found in the observation window',
      sampleCount: 0,
      invalidSampleCount,
      excludedOutOfWindowCount,
      validationIssues: [...new Set(validationIssues)],
      window: resolvedWindow,
      metrics: null,
      errorRateMethod: 'unavailable',
    };
  }

  if (invalidSampleCount > 0) {
    return {
      status: 'invalid',
      reason: `Dataset contains ${invalidSampleCount} invalid metric sample(s); refusing to coerce invalid data`,
      sampleCount,
      invalidSampleCount,
      excludedOutOfWindowCount,
      validationIssues: [...new Set(validationIssues)],
      window: resolvedWindow,
      metrics: null,
      errorRateMethod: 'unavailable',
    };
  }

  const latencies = validSamples.map((s) => s.latencyMs);
  const cpus = validSamples.map((s) => s.cpuUsage);
  const memories = validSamples.map((s) => s.memoryUsage);
  const throughputs = validSamples.map((s) => s.throughput);

  const avg = (arr) => arr.reduce((sum, v) => sum + v, 0) / arr.length;
  // RG-10: Loop-based max avoids call-stack overflow from Math.max(...arr) on large datasets
  const computeMax = (arr) => {
    let max = -Infinity;
    for (let i = 0; i < arr.length; i += 1) {
      if (arr[i] > max) max = arr[i];
    }
    return max;
  };

  // Weighted error rate when requestCount is provided on all samples and total > 0
  const allHaveRequestCount = validSamples.every(
    (s) => isFiniteNumber(s.requestCount) && s.requestCount >= 0
  );
  const totalRequests = allHaveRequestCount
    ? validSamples.reduce((sum, s) => sum + s.requestCount, 0)
    : 0;

  let errorRate;
  let errorRateMethod;
  if (allHaveRequestCount && totalRequests > 0) {
    const weightedErrors = validSamples.reduce(
      (sum, s) => sum + s.errorRate * s.requestCount,
      0
    );
    errorRate = roundNumber(weightedErrors / totalRequests);
    errorRateMethod = 'weighted_by_request_count';
  } else {
    errorRate = roundNumber(avg(validSamples.map((s) => s.errorRate)));
    errorRateMethod = 'arithmetic_mean';
  }

  const metrics = {
    avgLatency: roundNumber(avg(latencies)),
    p50Latency: calculatePercentile(latencies, 50),
    p95Latency: calculatePercentile(latencies, 95),
    p99Latency: calculatePercentile(latencies, 99),
    errorRate,
    avgCpuUsage: roundNumber(avg(cpus)),
    maxCpuUsage: roundNumber(computeMax(cpus)),
    avgMemoryUsage: roundNumber(avg(memories)),
    maxMemoryUsage: roundNumber(computeMax(memories)),
    avgThroughput: roundNumber(avg(throughputs)),
  };

  const hasEnoughSamples = sampleCount >= minSampleCount;

  return {
    status: hasEnoughSamples ? 'ok' : 'insufficient_samples',
    reason: hasEnoughSamples
      ? 'Aggregation complete'
      : `Insufficient metric samples: found ${sampleCount}, required at least ${minSampleCount}`,
    sampleCount,
    invalidSampleCount: 0,
    excludedOutOfWindowCount,
    totalRequests: allHaveRequestCount ? totalRequests : null,
    window: resolvedWindow,
    metrics,
    errorRateMethod,
  };
};
