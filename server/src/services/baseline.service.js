import {
  COMPARABLE_METRICS,
  METRIC_UNITS,
  getMetricDirection,
  isFiniteNumber,
  roundNumber,
} from './metricsConfig.js';

/**
 * Compares a single metric between baseline and current deployments.
 *
 * Zero-baseline handling:
 * - Never divides by zero or returns Infinity / NaN.
 * - Reports absoluteDiff explicitly and marks comparisonMethod as
 *   'absolute_and_policy_threshold' so Phase 6 evaluates it against absolute policy rules.
 */
export const calculateMetricDelta = (metric, baselineValue, currentValue) => {
  const direction = getMetricDirection(metric) || 'lower_is_better';
  const unit = METRIC_UNITS[metric] || '';

  if (!isFiniteNumber(baselineValue) || !isFiniteNumber(currentValue)) {
    return {
      metric,
      direction,
      baselineValue: isFiniteNumber(baselineValue) ? roundNumber(baselineValue) : null,
      currentValue: isFiniteNumber(currentValue) ? roundNumber(currentValue) : null,
      absoluteDiff: null,
      percentageChange: null,
      comparisonMethod: 'missing_value',
      comparable: false,
      note: `Missing or non-finite value for metric '${metric}'`,
    };
  }

  const absoluteDiff = roundNumber(currentValue - baselineValue);

  if (baselineValue === 0) {
    const sign = absoluteDiff > 0 ? '+' : '';
    const note =
      currentValue === 0
        ? `Both baseline and current '${metric}' are 0${unit ? ` ${unit}` : ''}; no change.`
        : `Baseline '${metric}' is 0; absolute change is ${sign}${absoluteDiff}${unit ? ` ${unit}` : ''}. Evaluate using absolute policy thresholds.`;

    return {
      metric,
      direction,
      baselineValue: 0,
      currentValue: roundNumber(currentValue),
      absoluteDiff,
      percentageChange: null,
      comparisonMethod: 'absolute_and_policy_threshold',
      comparable: true,
      note,
    };
  }

  const percentageChange = roundNumber(
    ((currentValue - baselineValue) / baselineValue) * 100
  );
  const improved =
    direction === 'higher_is_better' ? absoluteDiff > 0 : absoluteDiff < 0;
  const degraded =
    direction === 'higher_is_better' ? absoluteDiff < 0 : absoluteDiff > 0;

  let note = `No change in '${metric}'.`;
  if (improved) {
    note = `'${metric}' improved by ${Math.abs(percentageChange)}% (${absoluteDiff > 0 ? '+' : ''}${absoluteDiff}${unit ? ` ${unit}` : ''}).`;
  } else if (degraded) {
    note = `'${metric}' worsened by ${Math.abs(percentageChange)}% (${absoluteDiff > 0 ? '+' : ''}${absoluteDiff}${unit ? ` ${unit}` : ''}).`;
  }

  return {
    metric,
    direction,
    baselineValue: roundNumber(baselineValue),
    currentValue: roundNumber(currentValue),
    absoluteDiff,
    percentageChange,
    comparisonMethod: 'percentage_change',
    comparable: true,
    note,
  };
};

/**
 * Compares two aggregated deployment metric snapshots over equivalent
 * observation window durations.
 */
export const compareDeployments = (baselineAgg, currentAgg, options = {}) => {
  const {
    minSampleCount = 10,
    expectedDurationMinutes = null,
    metrics = COMPARABLE_METRICS,
  } = options;

  const baseResult = {
    comparable: false,
    reason: null,
    detail: null,
    observationWindow: {
      durationMinutes: expectedDurationMinutes ?? currentAgg?.window?.durationMinutes ?? null,
      baselineStart: baselineAgg?.window?.start ?? null,
      baselineEnd: baselineAgg?.window?.end ?? null,
      baselineDurationMinutes: baselineAgg?.window?.durationMinutes ?? null,
      currentStart: currentAgg?.window?.start ?? null,
      currentEnd: currentAgg?.window?.end ?? null,
      currentDurationMinutes: currentAgg?.window?.durationMinutes ?? null,
    },
    baselineSampleCount: baselineAgg?.sampleCount ?? 0,
    currentSampleCount: currentAgg?.sampleCount ?? 0,
    comparisons: [],
  };

  if (!baselineAgg) {
    return {
      ...baseResult,
      reason: 'missing_baseline',
      detail: 'No baseline deployment aggregation was provided',
    };
  }

  if (!currentAgg) {
    return {
      ...baseResult,
      reason: 'missing_current',
      detail: 'No current deployment aggregation was provided',
    };
  }

  if (baselineAgg.status === 'invalid') {
    return {
      ...baseResult,
      reason: 'invalid_baseline_data',
      detail: baselineAgg.reason || 'Baseline metrics contain invalid data',
    };
  }

  if (currentAgg.status === 'invalid') {
    return {
      ...baseResult,
      reason: 'invalid_current_data',
      detail: currentAgg.reason || 'Current deployment metrics contain invalid data',
    };
  }

  const baseDur = baselineAgg.window?.durationMinutes;
  const currDur = currentAgg.window?.durationMinutes;

  if (!isFiniteNumber(baseDur) || !isFiniteNumber(currDur)) {
    return {
      ...baseResult,
      reason: 'missing_observation_window',
      detail: 'Both baseline and current aggregations must specify observation window duration',
    };
  }

  if (Math.abs(baseDur - currDur) > 0.01) {
    return {
      ...baseResult,
      reason: 'unequal_observation_windows',
      detail: `Baseline window (${baseDur} min) does not match current window (${currDur} min). Equivalent observation durations are required.`,
    };
  }

  if (
    expectedDurationMinutes !== null &&
    Math.abs(currDur - expectedDurationMinutes) > 0.01
  ) {
    return {
      ...baseResult,
      reason: 'unequal_observation_windows',
      detail: `Observation window (${currDur} min) does not match required duration (${expectedDurationMinutes} min).`,
    };
  }

  if (baselineAgg.sampleCount < minSampleCount) {
    return {
      ...baseResult,
      reason: 'insufficient_baseline_samples',
      detail: `Baseline has ${baselineAgg.sampleCount} sample(s); at least ${minSampleCount} required`,
    };
  }

  if (currentAgg.sampleCount < minSampleCount) {
    return {
      ...baseResult,
      reason: 'insufficient_current_samples',
      detail: `Current deployment has ${currentAgg.sampleCount} sample(s); at least ${minSampleCount} required`,
    };
  }

  if (!baselineAgg.metrics || !currentAgg.metrics) {
    return {
      ...baseResult,
      reason: 'missing_metrics',
      detail: 'Aggregated metric objects are missing for baseline or current deployment',
    };
  }

  const comparisons = metrics.map((metric) =>
    calculateMetricDelta(
      metric,
      baselineAgg.metrics[metric],
      currentAgg.metrics[metric]
    )
  );

  const hasMissingMetric = comparisons.some((c) => !c.comparable);

  return {
    ...baseResult,
    comparable: !hasMissingMetric,
    reason: hasMissingMetric ? 'missing_metrics' : 'ok',
    detail: hasMissingMetric
      ? 'One or more required metrics are missing or non-finite'
      : 'Equivalent observation window comparison complete',
    comparisons,
  };
};
