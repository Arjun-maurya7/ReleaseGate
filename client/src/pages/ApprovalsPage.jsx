import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { approvalsApi, evaluationsApi, getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  DecisionBadge,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
} from '../components/ui';
import { formatDateTime } from '../utils/formatters';

export const ApprovalsPage = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const [approvals, setApprovals] = useState([]);
  const [evaluations, setEvaluations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reviewTarget, setReviewTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    action: 'approved',
    comment: '',
    overrideJustification: '',
  });

  const isReviewer = ['admin', 'reviewer'].includes(user?.role);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [appRes, evalRes] = await Promise.all([
        approvalsApi.list({ limit: 100 }),
        evaluationsApi.list({ limit: 50 }),
      ]);
      setApprovals(appRes.data || []);
      setEvaluations(evalRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openReview = (ev) => {
    setReviewTarget(ev);
    setForm({
      action: ev.decision === 'REJECT' ? 'override_approved' : 'approved',
      comment: '',
      overrideJustification: '',
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSubmitting(true);
    try {
      await approvalsApi.create({
        evaluationId: reviewTarget._id,
        action: form.action,
        comment: form.comment.trim(),
        overrideJustification:
          form.action === 'override_approved' ? form.overrideJustification.trim() : null,
      });
      notify('Approval decision recorded in audit log.', 'success');
      setReviewTarget(null);
      await loadData();
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Approvals & Audit History"
        description="Human release dispositions and override records. Backend strictly enforces reviewer/admin authorization."
      />

      {!isReviewer && (
        <div className="card p-4 mb-5 border-amber-500/30 bg-amber-500/5 flex items-start gap-2.5 text-xs text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            You are signed in as <strong className="capitalize">{user?.role}</strong>. Developers cannot approve, reject, or override releases (enforced by backend RBAC — submissions return HTTP 403).
          </span>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <div className="space-y-6">
          {/* Evaluations eligible for review */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h2 className="text-sm font-semibold text-slate-100">Evaluations for Review</h2>
            </div>
            {evaluations.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No evaluations yet" description="Run evaluations to review release decisions here." />
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {evaluations.map((ev) => (
                  <div key={ev._id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-800/30">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-sm font-medium text-slate-200">
                          {ev.deploymentId?.serviceName || 'Service'} v{ev.deploymentId?.version || '?'}
                        </span>
                        <DecisionBadge decision={ev.decision} />
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{ev.decisionReason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openReview(ev)}
                      disabled={!isReviewer}
                      title={!isReviewer ? 'Reviewer or admin role required' : 'Record approval decision'}
                      className="btn-secondary text-xs shrink-0"
                    >
                      {isReviewer ? 'Record Decision' : 'Reviewer Only'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit History */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h2 className="text-sm font-semibold text-slate-100">Approval Audit Log</h2>
            </div>
            {approvals.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No approval records yet" description="Recorded approvals, rejections, and overrides appear here immutably." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-900/60 text-xs text-slate-400">
                    <tr>
                      <th className="text-left px-4 py-2.5">Release</th>
                      <th className="text-left px-4 py-2.5">Reviewer</th>
                      <th className="text-left px-4 py-2.5">Action</th>
                      <th className="text-left px-4 py-2.5">Comment / Justification</th>
                      <th className="text-left px-4 py-2.5">Recorded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {approvals.map((a) => (
                      <tr key={a._id}>
                        <td className="px-4 py-3 text-slate-200">
                          {a.deploymentId?.serviceName || 'Service'} v{a.deploymentId?.version || '?'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">
                          {a.reviewerName} <span className="text-slate-500 capitalize">({a.reviewerRole})</span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className={`px-2 py-0.5 rounded-full font-medium ${a.isOverride ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30' : a.action === 'approved' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                            {a.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">
                          <p>{a.comment}</p>
                          {a.overrideJustification && (
                            <p className="text-amber-300/90 mt-1">Override: {a.overrideJustification}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(a.decidedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={Boolean(reviewTarget)} onClose={() => setReviewTarget(null)} title="Record Release Decision">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3 rounded-lg bg-[#0b0f17] border border-slate-800 text-xs flex items-center justify-between">
            <span className="text-slate-300">
              {reviewTarget?.deploymentId?.serviceName} v{reviewTarget?.deploymentId?.version}
            </span>
            <DecisionBadge decision={reviewTarget?.decision} />
          </div>

          <div>
            <label className="label-text">Action</label>
            <select
              className="input-field"
              value={form.action}
              onChange={(e) => setForm({ ...form, action: e.target.value })}
            >
              <option value="approved">Approve</option>
              <option value="rejected">Reject</option>
              <option value="override_approved">Override Approve (requires justification)</option>
            </select>
          </div>

          <div>
            <label className="label-text">Reviewer comment (min 3 chars)</label>
            <textarea
              className="input-field"
              rows={2}
              value={form.comment}
              onChange={(e) => setForm({ ...form, comment: e.target.value })}
              required
            />
          </div>

          {form.action === 'override_approved' && (
            <div>
              <label className="label-text">Mandatory override justification (min 10 chars)</label>
              <textarea
                className="input-field"
                rows={3}
                value={form.overrideJustification}
                onChange={(e) => setForm({ ...form, overrideJustification: e.target.value })}
                placeholder="Incident ticket, approver context, and rollback plan..."
                required
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReviewTarget(null)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Recording...' : 'Submit Decision'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
