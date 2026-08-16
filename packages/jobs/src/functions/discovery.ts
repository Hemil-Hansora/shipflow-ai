import { generatePrd, triageRequest } from '@shipflow/ai';
import { assertCanUseCredits, recordUsage } from '@shipflow/billing';
import { db, type RequestStatus } from '@shipflow/db';
import { events, inngest } from '../client';
import { existingCapabilities, projectRepoContext, shippedFeatureTitles } from '../context';
import { errorMessage, finishRun, startRun, tracker } from '../tracking';

const STATUS_BY_RECOMMENDATION: Record<string, RequestStatus> = {
  BUILD: 'PRD_DRAFTING',
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  NEEDS_CLARIFICATION: 'NEEDS_CLARIFICATION',
  DO_NOT_BUILD: 'DECLINED',
};

export const triageFeatureRequest = inngest.createFunction(
  {
    id: 'triage-feature-request',
    name: 'Triage feature request',
    retries: 2,
    triggers: [events.requestSubmitted],
  },
  async ({ event, step }) => {
    const { requestId, organizationId } = event.data;
    const runId = await startRun({
      organizationId,
      kind: 'REQUEST_TRIAGE',
      eventId: event.id,
      requestId,
      entityLabel: 'Understanding the request',
    });
    const tracked = tracker(step, runId);

    try {
      const context = await tracked('load-context', async () => {
        await assertCanUseCredits(organizationId, 'CLARIFICATION');
        const request = await db.featureRequest.findUniqueOrThrow({
          where: { id: requestId },
          select: {
            title: true,
            rawContent: true,
            source: true,
            projectId: true,
            clarifications: {
              select: { role: true, content: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        });
        await db.featureRequest.update({ where: { id: requestId }, data: { status: 'TRIAGING' } });
        const [capabilities, openRequests, repoContext] = await Promise.all([
          existingCapabilities(request.projectId),
          shippedFeatureTitles(request.projectId),
          projectRepoContext(request.projectId),
        ]);
        return { request, capabilities, openRequests, repoContext };
      });

      const triage = await tracked('product-thinking', async () => {
        const { data, usage } = await triageRequest({
          request: {
            title: context.request.title,
            content: context.request.rawContent,
            source: context.request.source,
          },
          clarifications: context.request.clarifications,
          existingCapabilities: context.capabilities,
          openRequests: context.openRequests,
        });
        await recordUsage(organizationId, 'CLARIFICATION', { requestId, model: usage.model });
        return data;
      });

      await tracked('persist-decision', async () => {
        await db.$transaction([
          db.featureRequest.update({
            where: { id: requestId },
            data: {
              title: triage.normalizedTitle,
              problemSummary: triage.problemSummary,
              impactedPersonas: triage.impactedPersonas,
              recommendation: triage.recommendation,
              recommendationWhy: triage.recommendationWhy,
              confidence: triage.confidence,
              status: STATUS_BY_RECOMMENDATION[triage.recommendation] ?? 'TRIAGING',
              triagedAt: new Date(),
            },
          }),
          db.duplicateFinding.deleteMany({ where: { requestId } }),
          db.duplicateFinding.createMany({
            data: triage.existingSolutions.map((solution) => ({
              requestId,
              kind: solution.kind,
              title: solution.title,
              explanation: solution.explanation,
              similarity: solution.similarity,
              reference: solution.reference,
            })),
          }),
          db.clarificationMessage.createMany({
            data: [
              {
                requestId,
                role: 'AGENT' as const,
                content:
                  triage.recommendation === 'ALREADY_EXISTS'
                    ? `This already looks possible today. ${triage.recommendationWhy}`
                    : triage.recommendationWhy,
                reason: `Recommendation: ${triage.recommendation}`,
              },
              ...triage.clarifyingQuestions.map((question) => ({
                requestId,
                role: 'AGENT' as const,
                content: question.question,
                reason: question.why,
              })),
            ],
          }),
        ]);
        return { recommendation: triage.recommendation };
      });

      if (triage.recommendation === 'BUILD') {
        await step.sendEvent(
          'generate-prd',
          events.prdGenerate.create({ requestId, organizationId }),
        );
      }

      await finishRun(runId, 'COMPLETED');
      return { recommendation: triage.recommendation };
    } catch (error) {
      await finishRun(runId, 'FAILED', errorMessage(error));
      await db.featureRequest.update({ where: { id: requestId }, data: { status: 'NEW' } });
      throw error;
    }
  },
);

export const generatePrdWorkflow = inngest.createFunction(
  { id: 'generate-prd', name: 'Generate PRD', retries: 2, triggers: [events.prdGenerate] },
  async ({ event, step }) => {
    const { requestId, organizationId } = event.data;
    const runId = await startRun({
      organizationId,
      kind: 'PRD_GENERATION',
      eventId: event.id,
      requestId,
      entityLabel: 'Writing the PRD',
    });
    const tracked = tracker(step, runId);

    try {
      const context = await tracked('load-request', async () => {
        await assertCanUseCredits(organizationId, 'PRD_GENERATION');
        const request = await db.featureRequest.findUniqueOrThrow({
          where: { id: requestId },
          select: {
            title: true,
            rawContent: true,
            problemSummary: true,
            projectId: true,
            clarifications: {
              select: { role: true, content: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        });
        await db.featureRequest.update({
          where: { id: requestId },
          data: { status: 'PRD_DRAFTING' },
        });
        return { request, repoContext: await projectRepoContext(request.projectId) };
      });

      const draft = await tracked('draft-prd', async () => {
        const { data, usage } = await generatePrd({
          request: {
            title: context.request.title,
            content: context.request.rawContent,
            problemSummary: context.request.problemSummary,
          },
          clarifications: context.request.clarifications,
          repoContext: context.repoContext,
        });
        await recordUsage(organizationId, 'PRD_GENERATION', { requestId, model: usage.model });
        return data;
      });

      const prdId = await tracked('persist-prd', async () => {
        const existing = await db.prd.findUnique({
          where: { requestId },
          select: { id: true, version: true },
        });

        let criterionIndex = 0;
        const stories = draft.userStories.map((story, storyIndex) => ({
          story,
          storyIndex,
          criteria: story.acceptanceCriteria.map((statement) => ({
            key: `AC-${++criterionIndex}`,
            statement,
          })),
        }));

        const prd = await db.$transaction(async (tx) => {
          if (existing) {
            await tx.userStory.deleteMany({ where: { prdId: existing.id } });
            await tx.acceptanceCriterion.deleteMany({ where: { prdId: existing.id } });
          }

          const saved = existing
            ? await tx.prd.update({
                where: { id: existing.id },
                data: {
                  title: draft.title,
                  problemStatement: draft.problemStatement,
                  goals: draft.goals,
                  nonGoals: draft.nonGoals,
                  successMetrics: draft.successMetrics,
                  edgeCases: draft.edgeCases,
                  openQuestions: draft.openQuestions,
                  status: 'IN_REVIEW',
                  version: existing.version + 1,
                },
              })
            : await tx.prd.create({
                data: {
                  organizationId,
                  projectId: context.request.projectId,
                  requestId,
                  title: draft.title,
                  problemStatement: draft.problemStatement,
                  goals: draft.goals,
                  nonGoals: draft.nonGoals,
                  successMetrics: draft.successMetrics,
                  edgeCases: draft.edgeCases,
                  openQuestions: draft.openQuestions,
                  status: 'IN_REVIEW',
                },
              });

          for (const { story, storyIndex, criteria } of stories) {
            const created = await tx.userStory.create({
              data: {
                prdId: saved.id,
                persona: story.persona,
                want: story.want,
                soThat: story.soThat,
                priority: story.priority,
                order: storyIndex,
              },
            });
            await tx.acceptanceCriterion.createMany({
              data: criteria.map((criterion, index) => ({
                prdId: saved.id,
                userStoryId: created.id,
                key: criterion.key,
                statement: criterion.statement,
                order: index,
              })),
            });
          }

          await tx.prdVersion.create({
            data: {
              prdId: saved.id,
              version: saved.version,
              snapshot: draft as unknown as object,
              changeNote: existing ? 'Regenerated from updated request context' : 'Initial draft',
            },
          });

          await tx.featureRequest.update({
            where: { id: requestId },
            data: { status: 'PRD_READY' },
          });

          return saved;
        });

        return prd.id;
      });

      await finishRun(runId, 'COMPLETED');
      return { prdId };
    } catch (error) {
      await finishRun(runId, 'FAILED', errorMessage(error));
      throw error;
    }
  },
);
