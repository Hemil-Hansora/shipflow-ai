import { assessReleaseReadiness } from '@shipflow/ai';
import { assertCanUseCredits, assertPremiumWorkflows, recordUsage } from '@shipflow/billing';
import { db } from '@shipflow/db';
import { events, inngest } from '../client';
import { errorMessage, finishRun, startRun, tracker } from '../tracking';

export const checkReleaseReadiness = inngest.createFunction(
  {
    id: 'check-release-readiness',
    name: 'Check release readiness',
    retries: 2,
    triggers: [events.releaseCheck],
  },
  async ({ event, step }) => {
    const { organizationId, releaseId } = event.data;
    const runId = await startRun({
      organizationId,
      kind: 'RELEASE_READINESS',
      eventId: event.id,
      entityLabel: 'Release readiness check',
    });
    const tracked = tracker(step, runId);

    try {
      const context = await tracked('load-release', async () => {
        await assertPremiumWorkflows(organizationId);
        await assertCanUseCredits(organizationId, 'RELEASE_CHECK');
        const release = await db.release.findUniqueOrThrow({
          where: { id: releaseId },
          select: {
            prd: {
              select: {
                id: true,
                title: true,
                acceptanceCriteria: { select: { key: true, statement: true } },
                tasks: { select: { title: true, status: true } },
              },
            },
            pullRequest: {
              select: {
                id: true,
                number: true,
                title: true,
                state: true,
                reviews: {
                  orderBy: { round: 'asc' },
                  select: { round: true, verdict: true, summary: true },
                },
              },
            },
          },
        });
        const openFindings = release.pullRequest
          ? await db.reviewFinding.findMany({
              where: { review: { pullRequestId: release.pullRequest.id }, status: 'OPEN' },
              select: { severity: true, category: true, title: true },
            })
          : [];
        return { release, openFindings };
      });

      const readiness = await tracked('assess-readiness', async () => {
        const { data, usage } = await assessReleaseReadiness({
          prd: {
            title: context.release.prd.title,
            acceptanceCriteria: context.release.prd.acceptanceCriteria,
          },
          tasks: context.release.prd.tasks,
          pr: context.release.pullRequest
            ? {
                number: context.release.pullRequest.number,
                state: context.release.pullRequest.state,
                title: context.release.pullRequest.title,
              }
            : null,
          reviews: context.release.pullRequest?.reviews ?? [],
          openFindings: context.openFindings,
        });
        await recordUsage(organizationId, 'RELEASE_CHECK', { releaseId, model: usage.model });
        return data;
      });

      await tracked('persist-readiness', async () => {
        const hasBlocking = context.openFindings.some((f) => f.severity === 'BLOCKING');
        await db.release.update({
          where: { id: releaseId },
          data: {
            readinessScore: readiness.score,
            readinessReport: readiness as unknown as object,
            status: readiness.ready && !hasBlocking ? 'READY_FOR_APPROVAL' : 'PENDING_REVIEW',
          },
        });
        return { ready: readiness.ready && !hasBlocking };
      });

      await finishRun(runId, 'COMPLETED');
      return { ready: readiness.ready, score: readiness.score };
    } catch (error) {
      await finishRun(runId, 'FAILED', errorMessage(error));
      throw error;
    }
  },
);
