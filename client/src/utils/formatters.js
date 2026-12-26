export const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const formatNumber = (value, decimals = 2) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '—';
  }
  return Number(value).toFixed(decimals).replace(/\.00$/, '');
};

export const formatPercentChange = (value) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'N/A (zero baseline)';
  }
  const num = Number(value);
  return `${num > 0 ? '+' : ''}${num.toFixed(1)}%`;
};

export const decisionStyles = {
  PROMOTE: {
    badge: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
    dot: 'bg-emerald-400',
    text: 'text-emerald-400',
    color: '#10b981',
  },
  HOLD: {
    badge: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
    dot: 'bg-amber-400',
    text: 'text-amber-400',
    color: '#f59e0b',
  },
  REJECT: {
    badge: 'bg-red-500/15 text-red-400 border border-red-500/30',
    dot: 'bg-red-400',
    text: 'text-red-400',
    color: '#ef4444',
  },
};

export const METRIC_LABELS = {
  avgLatency: 'Avg Latency (ms)',
  p50Latency: 'P50 Latency (ms)',
  p95Latency: 'P95 Latency (ms)',
  p99Latency: 'P99 Latency (ms)',
  latencyP95: 'P95 Latency (ms)',
  latencyP99: 'P99 Latency (ms)',
  errorRate: 'Error Rate (%)',
  avgCpuUsage: 'Avg CPU (%)',
  maxCpuUsage: 'Max CPU (%)',
  cpuUsage: 'Avg CPU (%)',
  avgMemoryUsage: 'Avg Memory (%)',
  maxMemoryUsage: 'Max Memory (%)',
  memoryUsage: 'Avg Memory (%)',
  avgThroughput: 'Avg Throughput (req/s)',
  throughput: 'Avg Throughput (req/s)',
};
