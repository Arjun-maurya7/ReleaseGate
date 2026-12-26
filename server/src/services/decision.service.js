/**
 * Deterministic release decision engine.
 *
 * Precedence (never treats missing data as healthy):
 * 1. Missing/invalid policy -> HOLD
 * 2. Missing baseline -> HOLD
 * 3. Non-comparable data (insufficient samples, unequal windows, invalid data) -> HOLD
 * 4. Missing policy-required metrics -> HOLD
 * 5. Any critical policy failure -> REJECT
 * 6. Any warning policy failure -> HOLD (default) or PROMOTE with warning
 * 7. Otherwise -> PROMOTE
 */
export const makeReleaseDecision = ({
  policy,
  comparisonResult,
  policyEvaluation,
  hasBaseline,
  regressionResults = [],
}) => {
  const warnings = [];
  const activeRegressions = regressionResults.filter((r) => r.regressionDetected);

  if (!policy || !policyEvaluation || !policyEvaluation.valid) {
    return {
      decision: 'HOLD',
      decisionReason: 'No active valid release policy was available for evaluation.',
      warnings,
      criticalFailures: [],
      warningFailures: [],
    };
  }

  if (!hasBaseline) {
    return {
      decision: 'HOLD',
      decisionReason:
        'Baseline deployment is missing. Cannot verify release health without a healthy baseline.',
      warnings,
      criticalFailures: policyEvaluation.criticalFailures,
      warningFailures: policyEvaluation.warningFailures,
    };
  }

  if (!comparisonResult || !comparisonResult.comparable) {
    return {
      decision: 'HOLD',
      decisionReason:
        comparisonResult?.detail ||
        `Insufficient or non-comparable evidence (${comparisonResult?.reason || 'unknown'}).`,
      warnings,
      criticalFailures: policyEvaluation.criticalFailures,
      warningFailures: policyEvaluation.warningFailures,
    };
  }

  if (policyEvaluation.hasMissingMetrics) {
    return {
      decision: 'HOLD',
      decisionReason:
        'One or more metrics required by the release policy are missing or non-finite.',
      warnings,
      criticalFailures: policyEvaluation.criticalFailures,
      warningFailures: policyEvaluation.warningFailures,
    };
  }

  if (activeRegressions.length > 0) {
    warnings.push(
      ...activeRegressions.map(
        (r) =>
          `${r.metric} regressed (${r.changePercentage > 0 ? '+' : ''}${r.changePercentage}% vs threshold ${r.threshold}%).`
      )
    );
  }

  if (policyEvaluation.criticalFailures.length > 0) {
    const failedNames = policyEvaluation.criticalFailures
      .map((f) => `${f.resolvedMetric} (${f.actualValue})`)
      .join(', ');
    return {
      decision: 'REJECT',
      decisionReason: `Critical release policy check(s) failed: ${failedNames}. Rollback or remediation recommended.`,
      warnings,
      criticalFailures: policyEvaluation.criticalFailures,
      warningFailures: policyEvaluation.warningFailures,
    };
  }

  if (policyEvaluation.warningFailures.length > 0) {
    const warningNames = policyEvaluation.warningFailures
      .map((f) => `${f.resolvedMetric} (${f.actualValue})`)
      .join(', ');
    warnings.push(
      ...policyEvaluation.warningFailures.map((f) => f.reason)
    );

    if (policyEvaluation.warningBehavior === 'promote_with_warning') {
      return {
        decision: 'PROMOTE',
        decisionReason: `All critical checks passed. Warning condition(s) triggered (${warningNames}), allowed by policy 'promote_with_warning'.`,
        warnings,
        criticalFailures: [],
        warningFailures: policyEvaluation.warningFailures,
      };
    }

    return {
      decision: 'HOLD',
      decisionReason: `Warning-level policy check(s) failed: ${warningNames}. Manual review required before promotion.`,
      warnings,
      criticalFailures: [],
      warningFailures: policyEvaluation.warningFailures,
    };
  }

  return {
    decision: 'PROMOTE',
    decisionReason:
      activeRegressions.length > 0
        ? 'All required policy checks passed, though minor percentage regressions were noted for awareness.'
        : 'All required release policy checks passed with sufficient comparable evidence.',
    warnings,
    criticalFailures: [],
    warningFailures: [],
  };
};
