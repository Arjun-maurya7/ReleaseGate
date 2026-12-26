import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { evaluationsApi, getErrorMessage } from '../services/api';
import { DecisionBadge, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { formatDateTime, formatNumber } from '../utils/formatters';

export const EvaluationsPage = () => {
  const [evaluations, setEvaluations] = useState([]);
  const [decisionFilter, setDecisionFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await evaluationsApi.list({
        limit: 100,
        ...(decisionFilter ? { decision: decisionFilter } : {}),
      });
      setEvaluations(res.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [decisionFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div>
      <PageHeader
        title="Release Evaluations"
        description="Immutable evaluation snapshots preserving exact metrics, policy versions, and decision evidence."
      />

      <div className="mb-4">
        <select
          className="input-field max-w-[180px]"
          value={decisionFilter}
          onChange={(e) => setDecisionFilter(e.target.value)}
        >
          <option value="">All decisions</option>
          <option value="PROMOTE">PROMOTE</option>
          <option value="HOLD">HOLD</option>
          <option value="REJECT">REJECT</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : evaluations.length === 0 ? (
        <EmptyState
          title="No evaluations found"
          description="Run an evaluation from a deployment detail page to generate immutable release evidence."
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-900/60 text-xs text-slate-400">
              <tr>
                <th className="text-left px-4 py-2.5">Release</th>
                <th className="text-left px-4 py-2.5">Policy</th>
                <th className="text-right px-4 py-2.5">P95 (ms)</th>
                <th className="text-right px-4 py-2.5">Error %</th>
                <th className="text-left px-4 py-2.5">Decision</th>
                <th className="text-left px-4 py-2.5">Evaluated</th>
                <th className="text-right px-4 py-2.5">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {evaluations.map((ev) => (
                <tr key={ev._id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-200">
                      {ev.deploymentId?.serviceName || 'Service'} v{ev.deploymentId?.version || '?'}
                    </p>
                    <p className="text-[11px] text-slate-500">{ev.projectId?.name || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    {ev.policySnapshot?.name || '—'} {ev.policyVersion ? `v${ev.policyVersion}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-slate-300 tabular-nums">
                    {formatNumber(ev.metricsSnapshot?.current?.p95Latency)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-slate-300 tabular-nums">
                    {formatNumber(ev.metricsSnapshot?.current?.errorRate)}%
                  </td>
                  <td className="px-4 py-3"><DecisionBadge decision={ev.decision} /></td>
                  <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(ev.evaluatedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <Link to={`/evaluations/${ev._id}`} className="text-xs text-blue-400 hover:text-blue-300 font-medium">
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
