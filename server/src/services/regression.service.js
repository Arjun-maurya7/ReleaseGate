import {
  METRIC_UNITS,
  getMetricDirection,
  isFiniteNumber,
  roundNumber,
} from './metricsConfig.js';

export const DEFAULT_REGRESSION_THRESHOLDS = Object.freeze({
  avgLatency: 25,
  p50Latency: 25,
  p95Latency: 30,
  p99Latency: 35,
  errorRate: 20,
  avgCpuUsage: 25,
  maxCpuUsage: 25,
  avgMemoryUsage: 20,
  maxMemoryUsage: 20,
  avgThroughput: 20,
});

/**
 * Pure, deterministic direction-aware regression detection.
 * Never uses ML/LLMs or arbitrary code execution.
 */
export const detectMetricRegression = (comparison, thresholdOverride = null) => {
  const metric = comparison?.metric;
  const direction = comparison?.direction || getMetricDirection(metric) || 'lower_is_better';
  const threshold = isFiniteNumber(thresholdOverride)
    ? thresholdOverride
    : DEFAULT_REGRESSION_THRESHOLDS[metric] ?? 25;
  const unit = METRIC_UNITS[metric] || '';

  if (!comparison || !comparison.comparable) {
    return {
      metric,
      direction,
      baselineValue: comparison?.baselineValue ?? null,
      currentValue: comparison?.currentValue ?? null,
      absoluteDiff: comparison?.absoluteDiff ?? null,
      changePercentage: null,
      threshold,
      evaluationMode: 'insufficient_data',
      regressionDetected: false,
      explanation: `Insufficient data to evaluate percentage regression for '${metric}'.`,
    };
  }

  // Zero-baseline metrics are deferred to absolute policy threshold evaluation.
  if (comparison.comparisonMethod === 'absolute_and_policy_threshold') {
    const diff = comparison.absoluteDiff ?? 0;
    const sign = diff > 0 ? '+' : '';
    return {
      metric,
      direction,
      baselineValue: 0,
      currentValue: comparison.currentValue,
      absoluteDiff: diff,
      changePercentage: null,
      threshold,
      evaluationMode: 'absolute_threshold_zero_baseline',
      regressionDetected: false,
      explanation: `Baseline '${metric}' is 0 (absolute change: ${sign}${diff}${unit ? ` ${unit}` : ''}). Percentage regression skipped; evaluated via absolute policy thresholds.`,
    };
  }

  const pct = comparison.percentageChange;
  if (!isFiniteNumber(pct)) {
    return {
      metric,
      direction,
      baselineValue: comparison.baselineValue ?? null,
      currentValue: comparison.currentValue ?? null,
      absoluteDiff: comparison.absoluteDiff ?? null,
      changePercentage: null,
      threshold,
      evaluationMode: 'insufficient_data',
      regressionDetected: false,
      explanation: `Percentage change unavailable for '${metric}'.`,
    };
  }

  const regressionDetected =
    direction === 'higher_is_better' ? pct < -threshold : pct > threshold;

  const roundedPct = roundNumber(pct);
  let explanation;
  if (regressionDetected) {
    explanation =
      direction === 'higher_is_better'
        ? `Regression detected: '${metric}' dropped by ${Math.abs(roundedPct)}% (threshold: -${threshold}%).`
        : `Regression detected: '${metric}' increased by ${roundedPct}% (threshold: +${threshold}%).`;
  } else {
    explanation =
      direction === 'higher_is_better'
        ? `No regression: '${metric}' change (${roundedPct}%) is within allowed drop threshold (-${threshold}%).`
        : `No regression: '${metric}' change (${roundedPct}%) is within allowed increase threshold (+${threshold}%).`;
  }

  return {
    metric,
    direction,
    baselineValue: comparison.baselineValue,
    currentValue: comparison.currentValue,
    absoluteDiff: comparison.absoluteDiff,
    changePercentage: roundedPct,
    threshold,
    evaluationMode: 'percentage_change',
    regressionDetected,
    explanation,
  };
};

export const detectRegressions = (comparisonResult, regressionThresholds = {}) => {
  if (!comparisonResult || !Array.isArray(comparisonResult.comparisons)) {
    return [];
  }

  return comparisonResult.comparisons.map((item) => {
    const threshold = regressionThresholds?.[item.metric];
    return detectMetricRegression(item, threshold);
  });
};
