import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, Lock, AlertTriangle } from 'lucide-react';
import { evaluationsApi, getErrorMessage } from '../services/api';
import { DecisionBadge, EnvBadge, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { METRIC_LABELS, formatDateTime, formatNumber, formatPercentChange } from '../utils/formatters';

export const EvaluationDetailPage = () => {
  const { id } = useParams();
  const [ev, setEv] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await evaluationsApi.get(id);
      setEv(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <LoadingState label="Loading evaluation evidence..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;
  if (!ev) return null;

  return (
    <div>
      <Link to="/evaluations" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 mb-3">
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Evaluations
      </Link>

      <PageHeader
        title={`Evaluation Report — ${ev.deploymentId?.serviceName || 'Service'} v${ev.deploymentId?.version || '?'}`}
        description={`Evaluated ${formatDateTime(ev.evaluatedAt)} · Immutable snapshot`}
        actions={<DecisionBadge decision={ev.decision} size="lg" />}
      />

      <div className="card p-5 mb-5 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <p className="text-sm text-slate-100 font-medium">{ev.decisionReason}</p>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-slate-800 px-2.5 py-1 rounded-full">
            <Lock className="w-3 h-3" />
            Immutable Snapshot
          </span>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-slate-400 pt-2 border-t border-slate-800">
          {ev.deploymentId?.environment && <EnvBadge environment={ev.deploymentId.environment} />}
          <span>Policy: <strong className="text-slate-200">{ev.policySnapshot?.name || 'None'} {ev.policyVersion ? `(v${ev.policyVersion})` : ''}</strong></span>
          <span>Window: <strong className="text-slate-200">{ev.observationWindow?.durationMinutes} min</strong></span>
          <span>Samples: <strong className="text-slate-200">{ev.metricsSnapshot?.currentSampleCount ?? 0} current / {ev.metricsSnapshot?.baselineSampleCount ?? 0} baseline</strong></span>
        </div>
      </div>

      {ev.warnings?.length > 0 && (
        <div className="card p-4 mb-5 border-amber-500/30 bg-amber-500/5 space-y-1">
          <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            Advisory Regression & Warning Findings
          </p>
          {ev.warnings.map((w, i) => (
            <p key={i} className="text-xs text-amber-200/80 pl-5">• {w}</p>
          ))}
        </div>
      )}

      {/* Regression Findings */}
      {ev.regressionResults?.length > 0 && (
        <div className="card overflow-hidden mb-5">
          <div className="px-5 py-3.5 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-100">Regression Findings (Advisory)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900/60 text-xs text-slate-400">
                <tr>
                  <th className="text-left px-4 py-2">Metric</th>
                  <th className="text-right px-4 py-2">Baseline</th>
                  <th className="text-right px-4 py-2">Current</th>
                  <th className="text-right px-4 py-2">Change</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th className="text-left px-4 py-2">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {ev.regressionResults.map((r) => (
                  <tr key={r.metric}>
                    <td className="px-4 py-2.5 text-slate-200">{METRIC_LABELS[r.metric] || r.metric}</td>
                    <td className="px-4 py-2.5 text-right text-slate-400 tabular-nums">{formatNumber(r.baselineValue)}</td>
                    <td className="px-4 py-2.5 text-right text-slate-200 tabular-nums">{formatNumber(r.currentValue)}</td>
                    <td className="px-4 py-2.5 text-right text-xs text-slate-300 tabular-nums">{formatPercentChange(r.changePercentage)}</td>
                    <td className="px-4 py-2.5 text-xs">
                      <span className={r.regressionDetected ? 'text-amber-400 font-medium' : 'text-slate-400'}>
                        {r.regressionDetected ? 'Regressed' : 'OK'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-400">{r.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Policy Checks */}
      <div className="card p-5">
        <h2 className="text-sm font-semibold text-slate-100 mb-3">Policy Condition Results</h2>
        {ev.policyResults?.length === 0 ? (
          <p className="text-xs text-slate-400">No policy conditions evaluated.</p>
        ) : (
          <div className="space-y-2">
            {ev.policyResults.map((pr, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                  pr.passed
                    ? 'bg-emerald-500/5 border-emerald-500/25 text-emerald-300'
                    : pr.severity === 'critical'
                      ? 'bg-red-500/5 border-red-500/25 text-red-300'
                      : 'bg-amber-500/5 border-amber-500/25 text-amber-300'
                }`}
              >
                {pr.passed ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                <div>
                  <p className="font-medium">{pr.reason}</p>
                  <p className="text-[11px] opacity-75 mt-0.5 uppercase">Severity: {pr.severity}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
