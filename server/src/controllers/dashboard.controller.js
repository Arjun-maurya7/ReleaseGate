import {
  Deployment,
  Evaluation,
  Project,
} from '../models/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getDashboardSummary = asyncHandler(async (req, res) => {
  const ownerId = req.user._id;

  const [
    totalProjects,
    totalDeployments,
    decisionAgg,
    recentDeployments,
    latestEvaluations,
  ] = await Promise.all([
    Project.countDocuments({ ownerId }),
    Deployment.countDocuments({ ownerId }),
    Evaluation.aggregate([
      { $match: { ownerId } },
      { $sort: { evaluatedAt: -1 } },
      {
        $group: {
          _id: '$deploymentId',
          latestDecision: { $first: '$decision' },
        },
      },
      {
        $group: {
          _id: '$latestDecision',
          count: { $sum: 1 },
        },
      },
    ]),
    Deployment.find({ ownerId })
      .populate('projectId', 'name')
      .sort({ deployedAt: -1 })
      .limit(8)
      .lean(),
    Evaluation.find({ ownerId })
      .populate('deploymentId', 'deploymentCode serviceName version environment deployedAt')
      .populate('projectId', 'name')
      .sort({ evaluatedAt: -1 })
      .limit(12)
      .lean(),
  ]);

  const counts = { PROMOTE: 0, HOLD: 0, REJECT: 0 };
  for (const row of decisionAgg) {
    if (row._id in counts) counts[row._id] = row.count;
  }

  const evaluatedCount = counts.PROMOTE + counts.HOLD + counts.REJECT;
  const releaseSuccessRate =
    evaluatedCount > 0
      ? Number(((counts.PROMOTE / evaluatedCount) * 100).toFixed(1))
      : 0;

  const trendSeries = [...latestEvaluations]
    .reverse()
    .map((ev) => ({
      evaluationId: ev._id,
      label: ev.deploymentId
        ? `${ev.deploymentId.serviceName} v${ev.deploymentId.version}`
        : ev._id.toString().slice(-6),
      evaluatedAt: ev.evaluatedAt,
      decision: ev.decision,
      avgLatency: ev.metricsSnapshot?.current?.avgLatency ?? null,
      p95Latency: ev.metricsSnapshot?.current?.p95Latency ?? null,
      errorRate: ev.metricsSnapshot?.current?.errorRate ?? null,
      avgCpuUsage: ev.metricsSnapshot?.current?.avgCpuUsage ?? null,
      avgMemoryUsage: ev.metricsSnapshot?.current?.avgMemoryUsage ?? null,
      avgThroughput: ev.metricsSnapshot?.current?.avgThroughput ?? null,
    }));

  res.status(200).json({
    success: true,
    data: {
      totalProjects,
      totalDeployments,
      evaluatedReleases: evaluatedCount,
      promotedCount: counts.PROMOTE,
      holdCount: counts.HOLD,
      rejectedCount: counts.REJECT,
      releaseSuccessRate,
      recentDeployments,
      latestEvaluations: latestEvaluations.slice(0, 6),
      trendSeries,
    },
  });
});
