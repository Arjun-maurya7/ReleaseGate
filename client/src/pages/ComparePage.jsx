import { useCallback, useEffect, useState } from 'react';
import { BarChart, Bar, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { evaluationsApi, getErrorMessage } from '../services/api';
import { DecisionBadge, EmptyState, ErrorState, LoadingState, PageHeader } from '../components/ui';
import { METRIC_LABELS, formatNumber, formatPercentChange } from '../utils/formatters';

export const ComparePage = () => {
  const [evaluations, setEvaluations] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await evaluationsApi.list({ limit: 50 });
      const withComparison = (res.data || []).filter((e) => e.comparison?.length > 0);
      setEvaluations(withComparison);
      if (withComparison.length > 0 && !selectedId) {
        setSelectedId(withComparison[0]._id);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selected = evaluations.find((e) => e._id === selectedId);
  const chartData = (selected?.comparison || [])
    .filter((c) => ['avgLatency', 'p95Latency', 'p99Latency'].includes(c.metric))
    .map((c) => ({
      name: METRIC_LABELS[c.metric] || c.metric,
      Baseline: c.baselineValue,
      Current: c.currentValue,
    }));

  return (
    <div>
      <PageHeader
        title="Baseline Comparison"
        description="Side-by-side comparison of healthy baseline vs candidate deployment over equivalent observation windows."
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : evaluations.length === 0 ? (
        <EmptyState
          title="No baseline comparisons available"
          description="Link a baseline deployment and run an evaluation from the Deployments page."
        />
      ) : (
        <>
          <div className="mb-5 max-w-xl">
            <label className="label-text">Select Evaluated Comparison</label>
            <select className="input-field" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              {evaluations.map((ev) => (
                <option key={ev._id} value={ev._id}>
                  {ev.deploymentId?.serviceName} v{ev.deploymentId?.version} vs v{ev.baselineDeploymentId?.version} — {ev.decision}
                </option>
              ))}
            </select>
          </div>

          {selected && (
            <div className="space-y-5">
              <div className="card p-5 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    {selected.deploymentId?.serviceName} v{selected.deploymentId?.version} compared to v{selected.baselineDeploymentId?.version}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Window: {selected.observationWindow?.durationMinutes} min · Samples: {selected.metricsSnapshot?.baselineSampleCount} (baseline) vs {selected.metricsSnapshot?.currentSampleCount} (current)
                  </p>
                </div>
                <DecisionBadge decision={selected.decision} size="lg" />
              </div>

              {chartData.length > 0 && (
                <div className="card p-5">
                  <h2 className="text-sm font-semibold text-slate-100 mb-3">Latency Comparison (ms)</h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                        <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                        <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                        <Tooltip contentStyle={{ backgroundColor: '#111827', border: '1px solid #334155', fontSize: '12px' }} />
                        <Legend />
                        <Bar dataKey="Baseline" fill="#64748b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Current" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-900/60 text-xs text-slate-400">
                    <tr>
                      <th className="text-left px-4 py-2.5">Metric</th>
                      <th className="text-left px-4 py-2.5">Direction</th>
                      <th className="text-right px-4 py-2.5">Baseline</th>
                      <th className="text-right px-4 py-2.5">Current</th>
                      <th className="text-right px-4 py-2.5">Abs Diff</th>
                      <th className="text-right px-4 py-2.5">% Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {selected.comparison.map((c) => (
                      <tr key={c.metric}>
                        <td className="px-4 py-2.5 text-slate-200">{METRIC_LABELS[c.metric] || c.metric}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">{c.direction.replaceAll('_', ' ')}</td>
                        <td className="px-4 py-2.5 text-right text-slate-400 tabular-nums">{formatNumber(c.baselineValue)}</td>
                        <td className="px-4 py-2.5 text-right text-slate-100 font-medium tabular-nums">{formatNumber(c.currentValue)}</td>
                        <td className="px-4 py-2.5 text-right text-slate-300 tabular-nums">{formatNumber(c.absoluteDiff)}</td>
                        <td className="px-4 py-2.5 text-right text-xs text-slate-300 tabular-nums">{formatPercentChange(c.percentageChange)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
