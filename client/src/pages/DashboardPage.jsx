import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  FolderKanban,
  PauseCircle,
  Rocket,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { dashboardApi, getErrorMessage } from '../services/api';
import {
  DecisionBadge,
  EmptyState,
  EnvBadge,
  ErrorState,
  LoadingState,
  PageHeader,
  StatCard,
} from '../components/ui';
import { formatDateTime, formatNumber } from '../utils/formatters';

export const DashboardPage = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await dashboardApi.summary();
      setData(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  if (loading) return <LoadingState label="Loading dashboard metrics..." />;
  if (error) return <ErrorState message={error} onRetry={fetchSummary} />;

  const decisionChartData = [
    { name: 'PROMOTE', count: data?.promotedCount ?? 0, color: '#10b981' },
    { name: 'HOLD', count: data?.holdCount ?? 0, color: '#f59e0b' },
    { name: 'REJECT', count: data?.rejectedCount ?? 0, color: '#ef4444' },
  ];

  const trendSeries = data?.trendSeries || [];

  return (
    <div>
      <PageHeader
        title="Release Health Dashboard"
        description="Live verification metrics aggregated directly from MongoDB evaluations and deployments."
        actions={
          <>
            <Link to="/deployments" className="btn-secondary">
              View Deployments
            </Link>
            <Link to="/evaluations" className="btn-primary">
              Evaluation History
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
        <StatCard
          title="Projects"
          value={data?.totalProjects ?? 0}
          icon={FolderKanban}
        />
        <StatCard
          title="Deployments"
          value={data?.totalDeployments ?? 0}
          icon={Rocket}
        />
        <StatCard
          title="Promoted"
          value={data?.promotedCount ?? 0}
          icon={CheckCircle2}
          valueClass="text-emerald-400"
        />
        <StatCard
          title="On Hold"
          value={data?.holdCount ?? 0}
          icon={PauseCircle}
          valueClass="text-amber-400"
        />
        <StatCard
          title="Rejected"
          value={data?.rejectedCount ?? 0}
          icon={XCircle}
          valueClass="text-red-400"
        />
        <StatCard
          title="Decision Ratio"
          value={`${data?.releaseSuccessRate ?? 0}%`}
          subtitle="Lifetime promoted / evaluated"
          icon={TrendingUp}
          valueClass="text-blue-400"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className="card p-5 lg:col-span-2">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-100">Latency Trend (ms)</h2>
            <p className="text-xs text-slate-500">
              Average and P95 latency across recent evaluations (may include multiple runs per deployment)
            </p>
          </div>
          {trendSeries.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500">
              No evaluated deployments yet. Run an evaluation to populate trends.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111827',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Line type="monotone" dataKey="avgLatency" name="Avg Latency" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="p95Latency" name="P95 Latency" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-100">Decision Distribution</h2>
            <p className="text-xs text-slate-500">Latest decision per deployment (lifetime)</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={decisionChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111827',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {decisionChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Error Rate Trend */}
      {trendSeries.length > 0 && (
        <div className="card p-5 mb-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-100">Error Rate Trend (%)</h2>
            <p className="text-xs text-slate-500">Observed error rate across recent evaluations</p>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111827',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Line type="monotone" dataKey="errorRate" name="Error Rate %" stroke="#ef4444" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Recent Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Recent Deployments</h2>
            <Link to="/deployments" className="text-xs text-blue-400 hover:text-blue-300">View all</Link>
          </div>
          {(data?.recentDeployments || []).length === 0 ? (
            <div className="p-6">
              <EmptyState title="No deployments yet" description="Create a project, service, and deployment to begin verifying releases." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-900/60 text-xs text-slate-400">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Service / Version</th>
                    <th className="text-left px-4 py-2.5 font-medium">Env</th>
                    <th className="text-left px-4 py-2.5 font-medium">Deployed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {data.recentDeployments.map((dep) => (
                    <tr key={dep._id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <Link to={`/deployments/${dep._id}`} className="text-slate-200 hover:text-blue-400 font-medium">
                          {dep.serviceName} v{dep.version}
                        </Link>
                        <p className="text-[11px] text-slate-500">{dep.projectId?.name || '—'} · {dep.deploymentCode}</p>
                      </td>
                      <td className="px-4 py-3"><EnvBadge environment={dep.environment} /></td>
                      <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(dep.deployedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Latest Evaluations</h2>
            <Link to="/evaluations" className="text-xs text-blue-400 hover:text-blue-300">View all</Link>
          </div>
          {(data?.latestEvaluations || []).length === 0 ? (
            <div className="p-6">
              <EmptyState title="No evaluations yet" description="Run a release evaluation from any deployment detail page." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-900/60 text-xs text-slate-400">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Release</th>
                    <th className="text-left px-4 py-2.5 font-medium">P95</th>
                    <th className="text-left px-4 py-2.5 font-medium">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {data.latestEvaluations.map((ev) => (
                    <tr key={ev._id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <Link to={`/evaluations/${ev._id}`} className="text-slate-200 hover:text-blue-400 font-medium">
                          {ev.deploymentId?.serviceName || 'Service'} v{ev.deploymentId?.version || '?'}
                        </Link>
                        <p className="text-[11px] text-slate-500">{formatDateTime(ev.evaluatedAt)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300 tabular-nums">
                        {formatNumber(ev.metricsSnapshot?.current?.p95Latency)} ms
                      </td>
                      <td className="px-4 py-3"><DecisionBadge decision={ev.decision} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <p className="text-[11px] text-slate-500 mt-4">
        Note: Decision Ratio reflects the lifetime count of promoted deployments divided by the latest decision per evaluated deployment (no fixed time window).
      </p>
    </div>
  );
};
