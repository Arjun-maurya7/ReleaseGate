import { useCallback, useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { deploymentsApi, getErrorMessage, metricsApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from '../components/ui';
import { formatNumber } from '../utils/formatters';

export const MetricsPage = () => {
  const [deployments, setDeployments] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [samples, setSamples] = useState([]);
  const [totalSamples, setTotalSamples] = useState(0);
  const [aggregate, setAggregate] = useState(null);
  const [aggError, setAggError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const { notify } = useToast();

  const loadDeployments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await deploymentsApi.list({ limit: 100 });
      const list = res.data || [];
      setDeployments(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0]._id);
      } else if (list.length === 0) {
        setLoading(false);
      }
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  }, [selectedId]);

  const loadMetrics = useCallback(async (depId) => {
    if (!depId) return;
    setLoading(true);
    setError('');
    setAggError('');
    try {
      const [listResult, aggResult] = await Promise.allSettled([
        metricsApi.list(depId, { limit: 100 }),
        metricsApi.aggregate(depId, { windowMinutes: 60, minSampleCount: 1 }),
      ]);
      if (listResult.status === 'rejected') {
        throw listResult.reason;
      }
      setSamples(
        (listResult.value.data || []).map((s) => ({
          ...s,
          timeLabel: new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }))
      );
      setTotalSamples(listResult.value.pagination?.total ?? (listResult.value.data?.length || 0));
      if (aggResult.status === 'fulfilled') {
        setAggregate(aggResult.value.data || null);
      } else {
        setAggregate(null);
        // RG-F08: Surface partial aggregate failure instead of hiding it
        setAggError(getErrorMessage(aggResult.reason, 'Failed to load aggregated metrics.'));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeployments();
  }, [loadDeployments]);

  useEffect(() => {
    if (selectedId) loadMetrics(selectedId);
  }, [selectedId, loadMetrics]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedId) return;
    setUploading(true);
    try {
      const res = await metricsApi.upload(selectedId, file);
      notify(`Uploaded ${res.data.insertedCount} samples.`, 'success');
      await loadMetrics(selectedId);
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div>
      <PageHeader
        title="Metrics Explorer"
        description="Inspect timestamped telemetry, aggregated P50/P95/P99 latency, and upload CSV/JSON metric files."
        actions={
          selectedId && (
            <label className="btn-primary cursor-pointer">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload CSV/JSON'}
              <input type="file" accept=".csv,.json" className="hidden" onChange={handleUpload} disabled={uploading} />
            </label>
          )
        }
      />

      {deployments.length > 0 && (
        <div className="mb-5 max-w-md">
          <label className="label-text">Select Deployment</label>
          <select className="input-field" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
            {deployments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.serviceName} v{d.version} ({d.environment}) — {d.deploymentCode}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadMetrics(selectedId)} />
      ) : deployments.length === 0 ? (
        <EmptyState title="No deployments found" description="Register a deployment first to ingest and view metrics." />
      ) : samples.length === 0 ? (
        <EmptyState title="No metric samples yet" description="Upload a CSV/JSON file or POST samples to /api/metrics/ingest." />
      ) : (
        <>
          {aggError && (
            <div className="card p-3 mb-4 border-amber-500/30 bg-amber-500/5 text-xs text-amber-300">
              Aggregate summary unavailable: {aggError}
            </div>
          )}
          {totalSamples > samples.length && (
            <div className="card p-3 mb-4 border-blue-500/30 bg-blue-500/5 text-xs text-blue-300">
              Showing first {samples.length} of {totalSamples} stored metric samples (oldest-first).
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
            <StatCard title="Avg Latency" value={`${formatNumber(aggregate?.metrics?.avgLatency)} ms`} />
            <StatCard title="P95 Latency" value={`${formatNumber(aggregate?.metrics?.p95Latency)} ms`} />
            <StatCard title="P99 Latency" value={`${formatNumber(aggregate?.metrics?.p99Latency)} ms`} />
            <StatCard title="Error Rate" value={`${formatNumber(aggregate?.metrics?.errorRate)}%`} />
            <StatCard title="Avg Throughput" value={`${formatNumber(aggregate?.metrics?.avgThroughput)}/s`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-100 mb-3">Latency (ms)</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={samples}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#111827', border: '1px solid #334155', fontSize: '12px' }} />
                    <Line type="monotone" dataKey="latencyMs" name="Latency (ms)" stroke="#3b82f6" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-slate-100 mb-3">CPU & Memory Utilization (%)</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={samples}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                    <XAxis dataKey="timeLabel" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#111827', border: '1px solid #334155', fontSize: '12px' }} />
                    <Line type="monotone" dataKey="cpuUsage" name="CPU %" stroke="#f59e0b" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="memoryUsage" name="Memory %" stroke="#10b981" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 mt-4">
            Percentiles reflect linear interpolation across the ingested latencyMs sample values (sample-level summaries if rows are interval aggregates).
          </p>
        </>
      )}
    </div>
  );
};
