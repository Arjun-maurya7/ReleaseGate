import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import {
  deploymentsApi,
  getErrorMessage,
  projectsApi,
  servicesApi,
} from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  EmptyState,
  EnvBadge,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
} from '../components/ui';
import { formatDateTime } from '../utils/formatters';

export const DeploymentsPage = () => {
  const [deployments, setDeployments] = useState([]);
  const [allDeployments, setAllDeployments] = useState([]);
  const [projects, setProjects] = useState([]);
  const [services, setServices] = useState([]);
  const [envFilter, setEnvFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    projectId: '',
    serviceId: '',
    version: '',
    commitHash: '',
    environment: 'production',
    status: 'completed',
    baselineDeploymentId: '',
    releaseNotes: '',
  });
  const { notify } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [depRes, allDepRes, projRes] = await Promise.all([
        deploymentsApi.list({
          limit: 100,
          ...(envFilter ? { environment: envFilter } : {}),
        }),
        // RG-F06: Fetch unfiltered deployment list for compatible baseline dropdown
        deploymentsApi.list({ limit: 100 }),
        projectsApi.list({ limit: 100 }),
      ]);
      setDeployments(depRes.data || []);
      setAllDeployments(allDepRes.data || []);
      const projList = projRes.data || [];
      setProjects(projList);
      if (projList.length > 0 && !form.projectId) {
        setForm((f) => ({ ...f, projectId: projList[0]._id }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [envFilter, form.projectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!form.projectId) return undefined;
    // RG-F07: Discard stale service responses when switching projects rapidly
    let active = true;
    setServices([]);
    setForm((f) => ({ ...f, serviceId: '', baselineDeploymentId: '' }));
    servicesApi
      .listByProject(form.projectId)
      .then((res) => {
        if (!active) return;
        const list = res.data || [];
        setServices(list);
        setForm((f) => ({
          ...f,
          serviceId: list[0]?._id || '',
        }));
      })
      .catch(() => {
        if (active) setServices([]);
      });
    return () => {
      active = false;
    };
  }, [form.projectId]);

  const selectedService = services.find((s) => s._id === form.serviceId);
  const eligibleBaselines = allDeployments.filter(
    (d) =>
      d.projectId?._id === form.projectId &&
      d.serviceName === selectedService?.name &&
      d.environment === form.environment
  );

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.projectId || !form.serviceId) {
      return notify('Select a project and service.', 'warning');
    }
    setSaving(true);
    try {
      await deploymentsApi.create({
        projectId: form.projectId,
        serviceId: form.serviceId,
        version: form.version.trim(),
        commitHash: form.commitHash.trim(),
        environment: form.environment,
        status: form.status,
        baselineDeploymentId: form.baselineDeploymentId || null,
        releaseNotes: form.releaseNotes.trim(),
      });
      notify('Deployment registered.', 'success');
      setModalOpen(false);
      setForm((f) => ({
        ...f,
        version: '',
        commitHash: '',
        baselineDeploymentId: '',
        releaseNotes: '',
      }));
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
        title="Deployments"
        description="Register deployments, track redeployments, and link compatible baselines."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            disabled={projects.length === 0}
            className="btn-primary"
          >
            <Plus className="w-4 h-4" />
            Register Deployment
          </button>
        }
      />

      <div className="flex items-center gap-3 mb-4">
        <select
          className="input-field max-w-[180px]"
          value={envFilter}
          onChange={(e) => setEnvFilter(e.target.value)}
        >
          <option value="">All environments</option>
          <option value="development">Development</option>
          <option value="staging">Staging</option>
          <option value="production">Production</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : deployments.length === 0 ? (
        <EmptyState
          title="No deployments found"
          description="Register a deployment to ingest performance metrics and run evaluations."
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-900/60 text-xs text-slate-400">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Code</th>
                <th className="text-left px-4 py-2.5 font-medium">Project / Service</th>
                <th className="text-left px-4 py-2.5 font-medium">Version</th>
                <th className="text-left px-4 py-2.5 font-medium">Commit</th>
                <th className="text-left px-4 py-2.5 font-medium">Environment</th>
                <th className="text-left px-4 py-2.5 font-medium">Deployed</th>
                <th className="text-right px-4 py-2.5 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {deployments.map((dep) => (
                <tr key={dep._id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono text-xs text-blue-400">
                    <Link to={`/deployments/${dep._id}`} className="hover:underline">
                      {dep.deploymentCode}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-200">{dep.serviceName}</p>
                    <p className="text-[11px] text-slate-500">{dep.projectId?.name || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    v{dep.version} <span className="text-xs text-slate-500">#{dep.redeploymentNumber}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-400">{dep.commitHash.slice(0, 7)}</td>
                  <td className="px-4 py-3"><EnvBadge environment={dep.environment} /></td>
                  <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(dep.deployedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <Link to={`/deployments/${dep._id}`} className="text-xs text-blue-400 hover:text-blue-300 font-medium">
                      Details →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Register Deployment">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Project</label>
              <select
                className="input-field"
                value={form.projectId}
                onChange={(e) => setForm({ ...form, projectId: e.target.value, baselineDeploymentId: '' })}
              >
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Service</label>
              <select
                className="input-field"
                value={form.serviceId}
                onChange={(e) => setForm({ ...form, serviceId: e.target.value, baselineDeploymentId: '' })}
                required
              >
                {services.length === 0 ? (
                  <option value="">No services registered</option>
                ) : (
                  services.map((s) => (
                    <option key={s._id} value={s._id}>{s.name}</option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Version</label>
              <input type="text" className="input-field" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} placeholder="1.2.0" required />
            </div>
            <div>
              <label className="label-text">Git commit hash (7–40 hex)</label>
              <input type="text" className="input-field font-mono" value={form.commitHash} onChange={(e) => setForm({ ...form, commitHash: e.target.value })} placeholder="a82f91c" required />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Environment</label>
              <select
                className="input-field"
                value={form.environment}
                onChange={(e) => setForm({ ...form, environment: e.target.value, baselineDeploymentId: '' })}
              >
                <option value="development">Development</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </select>
            </div>
            <div>
              <label className="label-text">Baseline deployment (optional)</label>
              <select
                className="input-field"
                value={form.baselineDeploymentId}
                onChange={(e) => setForm({ ...form, baselineDeploymentId: e.target.value })}
              >
                <option value="">None</option>
                {eligibleBaselines.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.serviceName} v{b.version} #{b.redeploymentNumber} ({b.deploymentCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label-text">Release notes (optional)</label>
            <textarea className="input-field" rows={2} value={form.releaseNotes} onChange={(e) => setForm({ ...form, releaseNotes: e.target.value })} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving || services.length === 0} className="btn-primary">
              {saving ? 'Registering...' : 'Register'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
