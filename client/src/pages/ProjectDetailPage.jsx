import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Server } from 'lucide-react';
import {
  deploymentsApi,
  getErrorMessage,
  projectsApi,
  servicesApi,
} from '../services/api';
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

export const ProjectDetailPage = () => {
  const { id } = useParams();
  const [project, setProject] = useState(null);
  const [deployments, setDeployments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [svcModalOpen, setSvcModalOpen] = useState(false);
  const [deleteSvc, setDeleteSvc] = useState(null);
  const [svcForm, setSvcForm] = useState({ name: '', description: '', repositoryUrl: '' });
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [projRes, depRes] = await Promise.all([
        projectsApi.get(id),
        deploymentsApi.list({ projectId: id, limit: 50 }),
      ]);
      setProject(projRes.data);
      setDeployments(depRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddService = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await servicesApi.create(id, svcForm);
      notify('Service registered.', 'success');
      setSvcModalOpen(false);
      setSvcForm({ name: '', description: '', repositoryUrl: '' });
      await loadData();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteService = async () => {
    if (!deleteSvc) return;
    setSaving(true);
    try {
      const res = await servicesApi.remove(deleteSvc._id);
      notify(res.message || 'Service deleted.', 'success');
      setDeleteSvc(null);
      await loadData();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;
  if (!project) return null;

  return (
    <div>
      <Link to="/projects" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 mb-3">
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Projects
      </Link>

      <PageHeader
        title={project.name}
        description={project.description || 'No description provided.'}
        actions={
          <button type="button" onClick={() => setSvcModalOpen(true)} className="btn-primary">
            <Plus className="w-4 h-4" />
            Add Service
          </button>
        }
      />

      <div className="flex flex-wrap gap-2 mb-6">
        {(project.environments || []).map((env) => (
          <EnvBadge key={env} environment={env} />
        ))}
        <span className="text-xs text-slate-500 self-center ml-2">
          {project.services?.length || 0} service(s) · {project.deploymentCount || 0} deployment(s)
        </span>
      </div>

      {/* Services */}
      <div className="card overflow-hidden mb-6">
        <div className="px-5 py-4 border-b border-slate-800">
          <h2 className="text-sm font-semibold text-slate-100">Services</h2>
        </div>
        {(project.services || []).length === 0 ? (
          <div className="p-6">
            <EmptyState title="No services yet" description="Register a service before recording deployments." />
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {project.services.map((svc) => (
              <div key={svc._id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-800/30">
                <div className="flex items-start gap-3">
                  <Server className="w-4 h-4 text-blue-400 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-slate-200">{svc.name}</p>
                    <p className="text-xs text-slate-400">{svc.description || 'No description'}</p>
                    {svc.repositoryUrl && (
                      <a href={svc.repositoryUrl} target="_blank" rel="noreferrer" className="text-[11px] text-blue-400 hover:underline">
                        {svc.repositoryUrl}
                      </a>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteSvc(svc)}
                  className="p-1.5 rounded text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                  aria-label={`Delete ${svc.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Deployments */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Deployment History</h2>
          <Link to="/deployments" className="text-xs text-blue-400 hover:text-blue-300">Manage deployments →</Link>
        </div>
        {deployments.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No deployments for this project" description="Register a deployment on the Deployments page." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900/60 text-xs text-slate-400">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Code</th>
                  <th className="text-left px-4 py-2.5 font-medium">Service</th>
                  <th className="text-left px-4 py-2.5 font-medium">Version</th>
                  <th className="text-left px-4 py-2.5 font-medium">Environment</th>
                  <th className="text-left px-4 py-2.5 font-medium">Deployed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {deployments.map((dep) => (
                  <tr key={dep._id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <Link to={`/deployments/${dep._id}`} className="text-blue-400 hover:underline font-mono text-xs">
                        {dep.deploymentCode}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-200">{dep.serviceName}</td>
                    <td className="px-4 py-3 text-slate-300">v{dep.version} (#{dep.redeploymentNumber})</td>
                    <td className="px-4 py-3"><EnvBadge environment={dep.environment} /></td>
                    <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(dep.deployedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={svcModalOpen} onClose={() => setSvcModalOpen(false)} title="Register Service">
        <form onSubmit={handleAddService} className="space-y-4">
          <div>
            <label className="label-text">Service name</label>
            <input
              type="text"
              className="input-field"
              value={svcForm.name}
              onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })}
              placeholder="payment-service"
              required
            />
          </div>
          <div>
            <label className="label-text">Description</label>
            <input
              type="text"
              className="input-field"
              value={svcForm.description}
              onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })}
              placeholder="Processes checkout payments"
            />
          </div>
          <div>
            <label className="label-text">Repository URL (optional)</label>
            <input
              type="url"
              className="input-field"
              value={svcForm.repositoryUrl}
              onChange={(e) => setSvcForm({ ...svcForm, repositoryUrl: e.target.value })}
              placeholder="https://github.com/org/payment-service"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSvcModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Adding...' : 'Add Service'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteSvc)}
        onClose={() => setDeleteSvc(null)}
        onConfirm={handleDeleteService}
        title="Delete Service"
        message={`Remove '${deleteSvc?.name}' from the service registry? Historical deployments, metrics, and evaluations are intentionally retained for auditability.`}
        confirmLabel="Remove Service"
        loading={saving}
      />
    </div>
  );
};
