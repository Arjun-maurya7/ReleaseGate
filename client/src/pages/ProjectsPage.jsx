import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trash2, Edit2, FolderKanban } from 'lucide-react';
import { getErrorMessage, projectsApi } from '../services/api';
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

const ALL_ENVS = ['development', 'staging', 'production'];

export const ProjectsPage = () => {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', environments: [...ALL_ENVS] });
  const { notify } = useToast();

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await projectsApi.list({ limit: 100 });
      setProjects(res.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', description: '', environments: [...ALL_ENVS] });
    setModalOpen(true);
  };

  const openEdit = (project) => {
    setEditing(project);
    setForm({
      name: project.name,
      description: project.description || '',
      environments: project.environments || [...ALL_ENVS],
    });
    setModalOpen(true);
  };

  const toggleEnv = (env) => {
    setForm((prev) => {
      const exists = prev.environments.includes(env);
      return {
        ...prev,
        environments: exists
          ? prev.environments.filter((e) => e !== env)
          : [...prev.environments, env],
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return notify('Project name is required.', 'warning');
    if (form.environments.length === 0) return notify('Select at least one environment.', 'warning');
    setSaving(true);
    try {
      if (editing) {
        await projectsApi.update(editing._id, form);
        notify('Project updated.', 'success');
      } else {
        await projectsApi.create(form);
        notify('Project created.', 'success');
      }
      setModalOpen(false);
      await loadProjects();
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
      await projectsApi.remove(deleteTarget._id);
      notify('Project and associated records deleted.', 'success');
      setDeleteTarget(null);
      await loadProjects();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Register applications and define their deployment environments."
        actions={
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus className="w-4 h-4" />
            New Project
          </button>
        }
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadProjects} />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects registered"
          description="Create your first project to register services, deployments, and release policies."
          action={
            <button type="button" onClick={openCreate} className="btn-primary">
              <Plus className="w-4 h-4" />
              Create Project
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => (
            <div key={project._id} className="card p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/projects/${project._id}`}
                    className="flex items-center gap-2 text-base font-semibold text-slate-100 hover:text-blue-400"
                  >
                    <FolderKanban className="w-4 h-4 text-blue-400" />
                    {project.name}
                  </Link>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(project)}
                      className="p-1.5 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800"
                      aria-label={`Edit ${project.name}`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(project)}
                      className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                      aria-label={`Delete ${project.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-400 mt-2 line-clamp-2">
                  {project.description || 'No description provided.'}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {(project.environments || []).map((env) => (
                    <EnvBadge key={env} environment={env} />
                  ))}
                </div>
              </div>
              <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <span>Created {formatDateTime(project.createdAt)}</span>
                <Link to={`/projects/${project._id}`} className="text-blue-400 hover:text-blue-300 font-medium">
                  Open →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Project' : 'Create Project'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label-text">Project name</label>
            <input
              type="text"
              className="input-field"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="ShopEase"
              required
            />
          </div>
          <div>
            <label className="label-text">Description</label>
            <textarea
              className="input-field"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="E-commerce platform monitored by ReleaseGate"
            />
          </div>
          <div>
            <label className="label-text">Environments</label>
            <div className="flex gap-2 flex-wrap">
              {ALL_ENVS.map((env) => (
                <label
                  key={env}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer capitalize ${
                    form.environments.includes(env)
                      ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                      : 'bg-[#0b0f17] border-slate-700 text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={form.environments.includes(env)}
                    onChange={() => toggleEnv(env)}
                    className="accent-blue-500"
                  />
                  {env}
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Project"
        message={`Delete '${deleteTarget?.name}' and all associated services, deployments, metrics, evaluations, approvals, and project policies? This action cannot be undone.`}
        confirmLabel="Delete Project"
        loading={saving}
      />
    </div>
  );
};
