import { Loader2, AlertCircle, Inbox, X } from 'lucide-react';
import { decisionStyles } from '../utils/formatters';

export const DecisionBadge = ({ decision, size = 'sm' }) => {
  const style = decisionStyles[decision] || {
    badge: 'bg-slate-700/40 text-slate-300 border border-slate-600/40',
    dot: 'bg-slate-400',
  };
  const sizing = size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-0.5 text-xs';
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium rounded-full ${style.badge} ${sizing}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {decision || 'UNKNOWN'}
    </span>
  );
};

export const EnvBadge = ({ environment }) => {
  const styles = {
    production: 'bg-purple-500/15 text-purple-300 border border-purple-500/30',
    staging: 'bg-blue-500/15 text-blue-300 border border-blue-500/30',
    development: 'bg-slate-700/50 text-slate-300 border border-slate-600/50',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium capitalize ${styles[environment] || styles.development}`}>
      {environment}
    </span>
  );
};

export const StatCard = ({ title, value, subtitle, icon: Icon, valueClass = 'text-slate-100' }) => (
  <div className="card p-5">
    <div className="flex items-start justify-between gap-2">
      <div>
        <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">{title}</p>
        <p className={`text-2xl font-semibold mt-2 tabular-nums ${valueClass}`}>{value}</p>
        {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {Icon && (
        <div className="p-2 rounded-lg bg-slate-800/80 border border-slate-700/60 text-slate-400">
          <Icon className="w-4 h-4" />
        </div>
      )}
    </div>
  </div>
);

export const LoadingState = ({ label = 'Loading data...' }) => (
  <div className="flex items-center justify-center gap-2.5 py-16 text-slate-400 text-sm">
    <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
    <span>{label}</span>
  </div>
);

export const ErrorState = ({ message, onRetry }) => (
  <div className="card p-6 border-red-500/30 bg-red-500/5 flex items-start gap-3">
    <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
    <div className="flex-1">
      <p className="text-sm font-medium text-red-300">Unable to load data</p>
      <p className="text-xs text-slate-400 mt-1">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary mt-3 text-xs py-1.5 px-3">
          Retry
        </button>
      )}
    </div>
  </div>
);

export const EmptyState = ({ title, description, action }) => (
  <div className="card py-14 px-6 text-center flex flex-col items-center">
    <div className="p-3 rounded-full bg-slate-800/70 border border-slate-700/60 text-slate-500 mb-3">
      <Inbox className="w-6 h-6" />
    </div>
    <h3 className="text-sm font-medium text-slate-200">{title}</h3>
    {description && <p className="text-xs text-slate-400 mt-1 max-w-md">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Modal = ({ open, onClose, title, children, maxWidth = 'max-w-lg' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className={`card w-full ${maxWidth} max-h-[90vh] overflow-y-auto shadow-2xl`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-300 p-1 rounded-md hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog = ({
  open,
  onClose,
  onConfirm,
  title = 'Confirm action',
  message,
  confirmLabel = 'Confirm',
  loading = false,
}) => (
  <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
    <p className="text-sm text-slate-300 leading-relaxed">{message}</p>
    <div className="flex items-center justify-end gap-2 mt-6">
      <button type="button" onClick={onClose} className="btn-secondary" disabled={loading}>
        Cancel
      </button>
      <button type="button" onClick={onConfirm} className="btn-danger" disabled={loading}>
        {loading ? 'Processing...' : confirmLabel}
      </button>
    </div>
  </Modal>
);

export const PageHeader = ({ title, description, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
    <div>
      <h1 className="text-xl font-semibold text-slate-100 tracking-tight">{title}</h1>
      {description && <p className="text-sm text-slate-400 mt-0.5">{description}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
  </div>
);
