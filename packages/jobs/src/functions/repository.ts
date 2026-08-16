import { analyzeRepository } from '@shipflow/ai';
import { assertCanUseCredits, recordUsage } from '@shipflow/billing';
import { db } from '@shipflow/db';
import { fetchRepositoryContext, installationClient } from '@shipflow/github';
import { events, inngest } from '../client';
import { errorMessage, finishRun, startRun, tracker } from '../tracking';

export const analyzeRepositoryWorkflow = inngest.createFunction(
  {
    id: 'analyze-repository',
    name: 'Analyze repository',
    retries: 2,
    triggers: [events.repoAnalyze],
  },
  async ({ event, step }) => {
    const { repositoryId, organizationId } = event.data;
    const runId = await startRun({
      organizationId,
      kind: 'REPO_ANALYSIS',
      eventId: event.id,
      entityLabel: 'Analyzing repository',
    });
    const tracked = tracker(step, runId);

    try {
      const context = await tracked('fetch-repository', async () => {
        await assertCanUseCredits(organizationId, 'REPO_ANALYSIS');
        const repository = await db.repository.findUniqueOrThrow({
          where: { id: repositoryId },
          select: {
            owner: true,
            name: true,
            fullName: true,
            defaultBranch: true,
            installation: { select: { installationId: true } },
          },
        });
        await db.repository.update({
          where: { id: repositoryId },
          data: { analysisStatus: 'RUNNING' },
        });
        const octokit = await installationClient(repository.installation.installationId);
        const { tree, files } = await fetchRepositoryContext(
          octokit,
          { owner: repository.owner, repo: repository.name },
          repository.defaultBranch,
        );
        return { fullName: repository.fullName, tree, files };
      });

      const analysis = await tracked('summarize-codebase', async () => {
        const { data, usage } = await analyzeRepository({
          fullName: context.fullName,
          tree: context.tree,
          files: context.files,
        });
        await recordUsage(organizationId, 'REPO_ANALYSIS', { repositoryId, model: usage.model });
        return data;
      });

      await tracked('persist-analysis', async () => {
        await db.$transaction([
          db.repository.update({
            where: { id: repositoryId },
            data: {
              analysisStatus: 'READY',
              analysisSummary: analysis.summary,
              primaryLanguage: analysis.primaryLanguage,
              conventions: analysis.conventions,
              analyzedAt: new Date(),
            },
          }),
          db.repoFileSummary.deleteMany({ where: { repositoryId } }),
          db.repoFileSummary.createMany({
            data: analysis.capabilities.map((capability) => ({
              repositoryId,
              path: capability.where,
              summary: capability.summary,
              capabilities: [capability.name],
            })),
            skipDuplicates: true,
          }),
        ]);
        return { capabilities: analysis.capabilities.length };
      });

      await finishRun(runId, 'COMPLETED');
      return { status: 'READY' };
    } catch (error) {
      await db.repository.update({
        where: { id: repositoryId },
        data: { analysisStatus: 'FAILED' },
      });
      await finishRun(runId, 'FAILED', errorMessage(error));
      throw error;
    }
  },
);
