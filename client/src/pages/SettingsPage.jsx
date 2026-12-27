import { useEffect, useState } from 'react';
import { ExternalLink, CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { healthApi } from '../services/api';
import { PageHeader } from '../components/ui';
import { formatDateTime } from '../utils/formatters';

export const SettingsPage = () => {
  const { user } = useAuth();
  const [health, setHealth] = useState(null);
  const [healthErr, setHealthErr] = useState(false);

  useEffect(() => {
    healthApi
      .check()
      .then((res) => setHealth(res))
      .catch(() => setHealthErr(true));
  }, []);

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Account profile, role permissions, and live API connectivity status."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">User Profile</h2>
          <div className="text-sm space-y-2 pt-2 border-t border-slate-800">
            <div className="flex justify-between">
              <span className="text-slate-400">Name</span>
              <span className="text-slate-100 font-medium">{user?.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Email</span>
              <span className="text-slate-200">{user?.email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Role</span>
              <span className="capitalize text-blue-400 font-medium">{user?.role}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Account Created</span>
              <span className="text-slate-300 text-xs">{formatDateTime(user?.createdAt)}</span>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 pt-2">
            Public registration always assigns the developer role. Reviewer and admin privileges must be provisioned through an administrative database/seed path.
          </p>
        </div>

        <div className="card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">System Status & API Docs</h2>
          <div className="text-sm space-y-2 pt-2 border-t border-slate-800">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">API Health</span>
              {healthErr ? (
                <span className="inline-flex items-center gap-1 text-red-400 text-xs"><XCircle className="w-3.5 h-3.5" /> Offline</span>
              ) : health ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 text-xs"><CheckCircle2 className="w-3.5 h-3.5" /> {health.status}</span>
              ) : (
                <span className="text-xs text-slate-500">Checking...</span>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">MongoDB</span>
              <span className="text-slate-200 text-xs capitalize">{health?.database?.state || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Database Name</span>
              <span className="text-slate-300 text-xs font-mono">{health?.database?.name || '—'}</span>
            </div>
          </div>
          <div className="pt-2">
            <a
              href={`${(import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')}/docs`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs inline-flex items-center gap-1.5"
            >
              Open Swagger API Docs
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
