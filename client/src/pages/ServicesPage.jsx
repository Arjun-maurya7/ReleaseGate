import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Server } from 'lucide-react';
import { getErrorMessage, projectsApi, servicesApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
} from '../components/ui';

export const ServicesPage = () => {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', repositoryUrl: '' });
  const { notify } = useToast();

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await projectsApi.list({ limit: 100 });
      const list = res.data || [];
      setProjects(list);
      if (list.length > 0 && !selectedProjectId) {
        setSelectedProjectId(list[0]._id);
      } else if (list.length === 0) {
        setLoading(false);
      }
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  }, [selectedProjectId]);

  const loadServices = useCallback(async (projId) => {
    if (!projId) return;
    setLoading(true);
    setError('');
    try {
      const res = await servicesApi.listByProject(projId);
      setServices(res.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!selectedProjectId) return undefined;
    let active = true;
    setServices([]);
    setLoading(true);
    setError('');
    servicesApi
      .listByProject(selectedProjectId)
      .then((res) => {
        if (active) setServices(res.data || []);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedProjectId]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    setSaving(true);
    try {
      await servicesApi.create(selectedProjectId, form);
      notify('Service registered.', 'success');
      setModalOpen(false);
      setForm({ name: '', description: '', repositoryUrl: '' });
      await loadServices(selectedProjectId);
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
      const res = await servicesApi.remove(deleteTarget._id);
      notify(res.message || 'Service removed.', 'success');
      setDeleteTarget(null);
      await loadServices(selectedProjectId);
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Services"
        description="Manage services belonging to each project. Historical deployments remain intact if a service is removed."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            disabled={!selectedProjectId}
            className="btn-primary"
          >
            <Plus className="w-4 h-4" />
            Add Service
          </button>
        }
      />

      {projects.length > 0 && (
        <div className="mb-4 max-w-xs">
          <label className="label-text">Project</label>
          <select
            className="input-field"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
          >
            {projects.map((p) => (
              <option key={p._id} value={p._id}>{p.name}</option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadServices(selectedProjectId)} />
      ) : projects.length === 0 ? (
        <EmptyState title="No projects available" description="Create a project first before registering services." />
      ) : services.length === 0 ? (
        <EmptyState title="No services registered" description="Add your first service for this project." />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-900/60 text-xs text-slate-400">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Service</th>
                <th className="text-left px-4 py-2.5 font-medium">Description</th>
                <th className="text-left px-4 py-2.5 font-medium">Repository</th>
                <th className="text-right px-4 py-2.5 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {services.map((svc) => (
                <tr key={svc._id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium text-slate-200 flex items-center gap-2">
                    <Server className="w-4 h-4 text-blue-400" />
                    {svc.name}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{svc.description || '—'}</td>
                  <td className="px-4 py-3 text-xs text-blue-400">
                    {svc.repositoryUrl ? (
                      <a href={svc.repositoryUrl} target="_blank" rel="noreferrer" className="hover:underline">{svc.repositoryUrl}</a>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(svc)}
                      className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Service">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="label-text">Service name</label>
            <input type="text" className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="user-service" required />
          </div>
          <div>
            <label className="label-text">Description</label>
            <input type="text" className="input-field" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div>
            <label className="label-text">Repository URL (optional)</label>
            <input type="url" className="input-field" value={form.repositoryUrl} onChange={(e) => setForm({ ...form, repositoryUrl: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : 'Create Service'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Remove Service"
        message={`Remove '${deleteTarget?.name}' from the registry? Historical deployments and metrics are retained.`}
        confirmLabel="Remove"
        loading={saving}
      />
    </div>
  );
};
