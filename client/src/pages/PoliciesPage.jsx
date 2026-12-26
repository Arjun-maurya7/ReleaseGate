import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Edit2, History } from 'lucide-react';
import { getErrorMessage, policiesApi, projectsApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  ConfirmDialog,
  EmptyState,
  EnvBadge,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
} from '../components/ui';
import { formatDateTime } from '../utils/formatters';

const DEFAULT_CONDITIONS = [
  { metric: 'latencyP95', operator: 'lessThan', threshold: 300, severity: 'critical' },
  { metric: 'errorRate', operator: 'lessThan', threshold: 2, severity: 'critical' },
  { metric: 'memoryUsage', operator: 'lessThan', threshold: 85, severity: 'warning' },
];

export const PoliciesPage = () => {
  const [policies, setPolicies] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    projectId: '',
    environment: 'production',
    minSampleCount: 10,
    windowMinutes: 15,
    warningBehavior: 'hold',
    active: true,
    conditions: DEFAULT_CONDITIONS,
  });
  const { notify } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [polRes, projRes] = await Promise.all([
        policiesApi.list({ limit: 100 }),
        projectsApi.list({ limit: 100 }),
      ]);
      setPolicies(polRes.data || []);
      setProjects(projRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      description: '',
      projectId: projects[0]?._id || '',
      environment: 'production',
      minSampleCount: 10,
      windowMinutes: 15,
      warningBehavior: 'hold',
      active: true,
      conditions: DEFAULT_CONDITIONS.map((c) => ({ ...c })),
    });
    setModalOpen(true);
  };

  const openEdit = (policy) => {
    setEditing(policy);
    setForm({
      name: policy.name,
      description: policy.description || '',
      projectId: policy.projectId || '',
      environment: policy.environment,
      minSampleCount: policy.minSampleCount,
      windowMinutes: policy.windowMinutes,
      warningBehavior: policy.warningBehavior || 'hold',
      active: policy.active,
      conditions: (policy.conditions || []).map((c) => ({ ...c })),
    });
    setModalOpen(true);
  };

  const updateCondition = (idx, field, value) => {
    setForm((prev) => ({
      ...prev,
      conditions: prev.conditions.map((c, i) =>
        i === idx ? { ...c, [field]: field === 'threshold' ? Number(value) : value } : c
      ),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      projectId: form.projectId || null,
      environment: form.environment,
      minSampleCount: Number(form.minSampleCount),
      windowMinutes: Number(form.windowMinutes),
      warningBehavior: form.warningBehavior,
      active: Boolean(form.active),
      conditions: form.conditions,
    };
    try {
      if (editing) {
        const { projectId: _ignored, ...updatePayload } = payload;
        await policiesApi.update(editing._id, {
          ...updatePayload,
          expectedVersion: editing.version,
        });
        notify('Policy updated (new version saved).', 'success');
      } else {
        await policiesApi.create(payload);
        notify('Policy created.', 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await policiesApi.remove(deleteTarget._id);
      notify('Policy deleted.', 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Release Policies"
        description="Configure environment-specific acceptance thresholds. At most one active policy is permitted per scope."
        actions={
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus className="w-4 h-4" />
            New Policy
          </button>
        }
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : policies.length === 0 ? (
        <EmptyState title="No release policies defined" description="Create a policy to evaluate deployments deterministically." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {policies.map((pol) => (
            <div key={pol._id} className="card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-semibold text-slate-100">{pol.name}</h3>
                    <span className="text-[11px] font-mono text-slate-400">v{pol.version}</span>
                    <EnvBadge environment={pol.environment} />
                    <span className={`text-[11px] px-2 py-0.5 rounded-full ${pol.active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
                      {pol.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{pol.description || 'No description.'}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setHistoryTarget(pol)} className="p-1.5 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800" title="Version history">
                    <History className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => openEdit(pol)} className="p-1.5 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800" title="Edit">
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setDeleteTarget(pol)} className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-red-500/10" title="Delete">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="text-xs text-slate-400 flex flex-wrap gap-3">
                <span>Window: <strong className="text-slate-200">{pol.windowMinutes}m</strong></span>
                <span>Min samples: <strong className="text-slate-200">{pol.minSampleCount}</strong></span>
                <span>Warning behavior: <strong className="text-slate-200">{pol.warningBehavior}</strong></span>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                {(pol.conditions || []).map((c, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-mono">{c.metric} {c.operator} {c.threshold}</span>
                    <span className={`uppercase text-[10px] font-semibold ${c.severity === 'critical' ? 'text-red-400' : 'text-amber-400'}`}>{c.severity}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit Policy (v${editing.version})` : 'Create Policy'} maxWidth="max-w-2xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Policy name</label>
              <input type="text" className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <label className="label-text">Environment</label>
              <select className="input-field" value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })}>
                <option value="development">Development</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label-text">Project (blank = Global)</label>
              <select className="input-field" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} disabled={Boolean(editing)}>
                <option value="">Global</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Window (minutes)</label>
              <input type="number" min={1} max={1440} className="input-field" value={form.windowMinutes} onChange={(e) => setForm({ ...form, windowMinutes: e.target.value })} required />
            </div>
            <div>
              <label className="label-text">Min samples</label>
              <input type="number" min={1} max={10000} className="input-field" value={form.minSampleCount} onChange={(e) => setForm({ ...form, minSampleCount: e.target.value })} required />
            </div>
          </div>

          <div>
            <label className="label-text">Description</label>
            <input type="text" className="input-field" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-blue-500" />
              Active policy
            </label>
            <select className="input-field max-w-[220px]" value={form.warningBehavior} onChange={(e) => setForm({ ...form, warningBehavior: e.target.value })}>
              <option value="hold">Warning → HOLD</option>
              <option value="promote_with_warning">Warning → PROMOTE w/ warning</option>
            </select>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-800">
            <p className="text-xs font-semibold text-slate-300">Conditions</p>
            {form.conditions.map((c, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-2">
                <select className="input-field" value={c.metric} onChange={(e) => updateCondition(idx, 'metric', e.target.value)}>
                  <option value="latencyP95">latencyP95</option>
                  <option value="latencyP99">latencyP99</option>
                  <option value="avgLatency">avgLatency</option>
                  <option value="errorRate">errorRate</option>
                  <option value="cpuUsage">cpuUsage</option>
                  <option value="memoryUsage">memoryUsage</option>
                  <option value="throughput">throughput</option>
                </select>
                <select className="input-field" value={c.operator} onChange={(e) => updateCondition(idx, 'operator', e.target.value)}>
                  <option value="lessThan">lessThan</option>
                  <option value="lessThanOrEqual">lessThanOrEqual</option>
                  <option value="greaterThan">greaterThan</option>
                  <option value="greaterThanOrEqual">greaterThanOrEqual</option>
                </select>
                <input type="number" step="any" className="input-field" value={c.threshold} onChange={(e) => updateCondition(idx, 'threshold', e.target.value)} />
                <select className="input-field" value={c.severity} onChange={(e) => updateCondition(idx, 'severity', e.target.value)}>
                  <option value="critical">critical</option>
                  <option value="warning">warning</option>
                </select>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : editing ? 'Save Version' : 'Create Policy'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(historyTarget)} onClose={() => setHistoryTarget(null)} title={`Version History — ${historyTarget?.name || ''}`}>
        {(historyTarget?.history || []).length === 0 ? (
          <p className="text-xs text-slate-400">No prior versions recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {[...historyTarget.history].reverse().map((h) => (
              <div key={h.version} className="p-3 rounded-lg bg-[#0b0f17] border border-slate-800 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-200">v{h.version} — {h.name}</span>
                  <span className="text-slate-500">{formatDateTime(h.savedAt)}</span>
                </div>
                <p className="text-slate-400">Description: {h.description || '—'}</p>
                <p className="text-slate-400">Status: {h.active ? 'Active' : 'Inactive'} · Window: {h.windowMinutes}m · Min samples: {h.minSampleCount}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Policy"
        message={`Delete policy '${deleteTarget?.name}'? Existing evaluation snapshots remain immutable and unaffected.`}
        confirmLabel="Delete"
        loading={saving}
      />
    </div>
  );
};
