import { isFiniteNumber, resolveCanonicalMetric } from './metricsConfig.js';

const OPERATOR_SYMBOLS = Object.freeze({
  lessThan: '<',
  lessThanOrEqual: '<=',
  greaterThan: '>',
  greaterThanOrEqual: '>=',
});

/**
 * Safely compares a numeric value against a policy threshold using a strict
 * switch over whitelisted operators. Never executes arbitrary code.
 */
export const evaluateConditionOperator = (actualValue, operator, threshold) => {
  switch (operator) {
    case 'lessThan':
      return actualValue < threshold;
    case 'lessThanOrEqual':
      return actualValue <= threshold;
    case 'greaterThan':
      return actualValue > threshold;
    case 'greaterThanOrEqual':
      return actualValue >= threshold;
    default:
      return null;
  }
};

/**
 * Evaluates all conditions of a release policy against aggregated current metrics.
 */
export const evaluatePolicy = (policy, aggregatedMetrics) => {
  if (!policy || !Array.isArray(policy.conditions) || policy.conditions.length === 0) {
    return {
      valid: false,
      policyId: policy?._id?.toString?.() ?? null,
      policyName: policy?.name ?? null,
      policyVersion: policy?.version ?? null,
      warningBehavior: policy?.warningBehavior ?? 'hold',
      results: [],
      criticalFailures: [],
      warningFailures: [],
      hasMissingMetrics: false,
      reason: 'Policy is missing or defines no conditions',
    };
  }

  const results = policy.conditions.map((condition) => {
    const resolvedMetric = resolveCanonicalMetric(condition.metric);
    const actualValue = aggregatedMetrics?.[resolvedMetric];
    const symbol = OPERATOR_SYMBOLS[condition.operator] || condition.operator;

    if (!isFiniteNumber(actualValue)) {
      return {
        metric: condition.metric,
        resolvedMetric,
        operator: condition.operator,
        threshold: condition.threshold,
        severity: condition.severity,
        actualValue: null,
        passed: false,
        missing: true,
        reason: `Required metric '${resolvedMetric}' is missing or non-finite`,
      };
    }

    const passed = evaluateConditionOperator(
      actualValue,
      condition.operator,
      condition.threshold
    );

    if (passed === null) {
      return {
        metric: condition.metric,
        resolvedMetric,
        operator: condition.operator,
        threshold: condition.threshold,
        severity: condition.severity,
        actualValue,
        passed: false,
        missing: false,
        reason: `Unsupported operator '${condition.operator}'`,
      };
    }

    return {
      metric: condition.metric,
      resolvedMetric,
      operator: condition.operator,
      threshold: condition.threshold,
      severity: condition.severity,
      actualValue,
      passed,
      missing: false,
      reason: passed
        ? `PASSED: ${resolvedMetric} (${actualValue}) ${symbol} ${condition.threshold}`
        : `FAILED (${condition.severity}): ${resolvedMetric} (${actualValue}) is not ${symbol} ${condition.threshold}`,
    };
  });

  const hasMissingMetrics = results.some((r) => r.missing);
  const criticalFailures = results.filter((r) => !r.passed && !r.missing && r.severity === 'critical');
  const warningFailures = results.filter((r) => !r.passed && !r.missing && r.severity === 'warning');

  return {
    valid: true,
    policyId: policy._id?.toString?.() ?? null,
    policyName: policy.name,
    policyVersion: policy.version ?? 1,
    warningBehavior: policy.warningBehavior || 'hold',
    results: results.map(({ missing: _missing, ...clean }) => clean),
    criticalFailures,
    warningFailures,
    hasMissingMetrics,
    reason: 'Policy evaluation complete',
  };
};
