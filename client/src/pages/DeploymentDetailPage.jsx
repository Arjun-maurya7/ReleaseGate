import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Play, Upload, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import {
  deploymentsApi,
  evaluationsApi,
  getErrorMessage,
  metricsApi,
} from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  DecisionBadge,
  EnvBadge,
  ErrorState,
  LoadingState,
  PageHeader,
  StatCard,
} from '../components/ui';
import {
  METRIC_LABELS,
  formatDateTime,
  formatNumber,
  formatPercentChange,
} from '../utils/formatters';

export const DeploymentDetailPage = () => {
  const { id } = useParams();
  const [deployment, setDeployment] = useState(null);
  const [aggregate, setAggregate] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [latestEval, setLatestEval] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [runningEval, setRunningEval] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { notify } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [depRes, aggRes, evalRes] = await Promise.all([
        deploymentsApi.get(id),
        metricsApi.aggregate(id, { windowMinutes: 15, minSampleCount: 1 }).catch(() => null),
        evaluationsApi.list({ deploymentId: id, limit: 20 }),
      ]);
      setDeployment(depRes.data);
      setAggregate(aggRes?.data || null);
      const list = evalRes.data || [];
      setEvaluations(list);
      setLatestEval(list[0] || null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRunEvaluation = async () => {
    setRunningEval(true);
    try {
      const res = await evaluationsApi.run(id, {});
      notify(`Evaluation complete: ${res.data.decision}`, res.data.decision === 'PROMOTE' ? 'success' : res.data.decision === 'REJECT' ? 'error' : 'warning');
      await loadData();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setRunningEval(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await metricsApi.upload(id, file);
      notify(`Uploaded ${res.data.insertedCount} metric sample(s) from ${res.data.source.toUpperCase()}.`, 'success');
      await loadData();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  if (loading) return <LoadingState label="Loading deployment details..." />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;
  if (!deployment) return null;

  const currentMetrics = aggregate?.metrics || latestEval?.metricsSnapshot?.current;

  return (
    <div>
      <Link to="/deployments" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 mb-3">
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Deployments
      </Link>

      <PageHeader
        title={`${deployment.serviceName} v${deployment.version}`}
        description={`${deployment.deploymentCode} · Redeployment #${deployment.redeploymentNumber} · Commit ${deployment.commitHash.slice(0, 7)}`}
        actions={
          <>
            <label className="btn-secondary cursor-pointer">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload CSV/JSON'}
              <input type="file" accept=".csv,.json" className="hidden" onChange={handleFileUpload} disabled={uploading} />
            </label>
            <button type="button" onClick={handleRunEvaluation} disabled={runningEval} className="btn-primary">
              <Play className="w-4 h-4" />
              {runningEval ? 'Evaluating...' : 'Run Evaluation'}
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3 mb-6 text-xs text-slate-400">
        <EnvBadge environment={deployment.environment} />
        <span>Project: <strong className="text-slate-200">{deployment.projectId?.name || '—'}</strong></span>
        <span>Deployed: <strong className="text-slate-200">{formatDateTime(deployment.deployedAt)}</strong></span>
        <span>
          Baseline:{' '}
          {deployment.baselineDeploymentId ? (
            <Link to={`/deployments/${deployment.baselineDeploymentId._id}`} className="text-blue-400 hover:underline">
              v{deployment.baselineDeploymentId.version} ({deployment.baselineDeploymentId.deploymentCode})
            </Link>
          ) : (
            <span className="text-amber-400">None linked</span>
          )}
        </span>
      </div>

      {/* Aggregated Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <StatCard title="Samples (15m)" value={aggregate?.sampleCount ?? 0} subtitle={aggregate?.status || '—'} />
        <StatCard title="P95 Latency" value={`${formatNumber(currentMetrics?.p95Latency)} ms`} />
        <StatCard title="P99 Latency" value={`${formatNumber(currentMetrics?.p99Latency)} ms`} />
        <StatCard title="Error Rate" value={`${formatNumber(currentMetrics?.errorRate)}%`} />
        <StatCard title="Avg Throughput" value={`${formatNumber(currentMetrics?.avgThroughput)}/s`} />
      </div>

      {/* Latest Evaluation Evidence */}
      {latestEval && (
        <div className="card p-5 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-base font-semibold text-slate-100">Latest Evaluation Decision</h2>
                <DecisionBadge decision={latestEval.decision} size="lg" />
              </div>
              <p className="text-sm text-slate-300 mt-2">{latestEval.decisionReason}</p>
            </div>
            <Link to={`/evaluations/${latestEval._id}`} className="btn-secondary text-xs shrink-0">
              Full Report →
            </Link>
          </div>

          {latestEval.warnings?.length > 0 && (
            <div className="mt-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1">
              <p className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Advisory Regression & Warning Findings
              </p>
              {latestEval.warnings.map((w, idx) => (
                <p key={idx} className="text-xs text-amber-200/80 pl-5">• {w}</p>
              ))}
            </div>
          )}

          {/* Baseline vs Current Comparison */}
          {latestEval.comparison?.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                Baseline vs Current Metrics
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-900/60 text-xs text-slate-400">
                    <tr>
                      <th className="text-left px-3 py-2">Metric</th>
                      <th className="text-right px-3 py-2">Baseline</th>
                      <th className="text-right px-3 py-2">Current</th>
                      <th className="text-right px-3 py-2">Abs Diff</th>
                      <th className="text-right px-3 py-2">% Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {latestEval.comparison.map((row) => (
                      <tr key={row.metric}>
                        <td className="px-3 py-2 text-slate-200">{METRIC_LABELS[row.metric] || row.metric}</td>
                        <td className="px-3 py-2 text-right text-slate-400 tabular-nums">{formatNumber(row.baselineValue)}</td>
                        <td className="px-3 py-2 text-right text-slate-100 font-medium tabular-nums">{formatNumber(row.currentValue)}</td>
                        <td className="px-3 py-2 text-right text-slate-300 tabular-nums">{formatNumber(row.absoluteDiff)}</td>
                        <td className="px-3 py-2 text-right text-xs text-slate-300 tabular-nums">{formatPercentChange(row.percentageChange)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Policy Checks */}
          {latestEval.policyResults?.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                Policy Condition Checks
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {latestEval.policyResults.map((pr, idx) => (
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
                    {pr.passed ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                    <div>
                      <p className="font-medium">{pr.reason}</p>
                      <p className="text-[11px] opacity-75 mt-0.5 uppercase">Severity: {pr.severity}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Evaluation History */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800">
          <h2 className="text-sm font-semibold text-slate-100">Evaluation History for this Deployment</h2>
        </div>
        {evaluations.length === 0 ? (
          <p className="p-6 text-xs text-slate-400">No evaluations run yet. Click &ldquo;Run Evaluation&rdquo; above.</p>
        ) : (
          <div className="divide-y divide-slate-800">
            {evaluations.map((ev) => (
              <Link
                key={ev._id}
                to={`/evaluations/${ev._id}`}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-800/40"
              >
                <div>
                  <p className="text-sm text-slate-200">{ev.decisionReason}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {formatDateTime(ev.evaluatedAt)} · Policy v{ev.policyVersion ?? '—'}
                  </p>
                </div>
                <DecisionBadge decision={ev.decision} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
