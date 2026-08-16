import { generateTasks } from '@shipflow/ai';
import { assertCanUseCredits, recordUsage } from '@shipflow/billing';
import { db } from '@shipflow/db';
import { events, inngest } from '../client';
import { projectRepoContext } from '../context';
import { errorMessage, finishRun, startRun, tracker } from '../tracking';

export const generateTasksWorkflow = inngest.createFunction(
  {
    id: 'generate-tasks',
    name: 'Generate engineering tasks',
    retries: 2,
    triggers: [events.tasksGenerate],
  },
  async ({ event, step }) => {
    const { prdId, organizationId } = event.data;
    const runId = await startRun({
      organizationId,
      kind: 'TASK_GENERATION',
      eventId: event.id,
      entityLabel: 'Breaking the PRD into tasks',
    });
    const tracked = tracker(step, runId);

    try {
      const context = await tracked('load-prd', async () => {
        await assertCanUseCredits(organizationId, 'TASK_GENERATION');
        const prd = await db.prd.findUniqueOrThrow({
          where: { id: prdId },
          select: {
            title: true,
            problemStatement: true,
            goals: true,
            nonGoals: true,
            edgeCases: true,
            projectId: true,
            project: { select: { key: true } },
            userStories: { select: { persona: true, want: true, soThat: true } },
            acceptanceCriteria: { select: { key: true, statement: true }, orderBy: { key: 'asc' } },
          },
        });
        const existing = await db.task.findMany({
          where: { prdId },
          select: { title: true },
        });
        return {
          prd,
          existingTitles: existing.map((task) => task.title),
          repoContext: await projectRepoContext(prd.projectId),
        };
      });

      const plan = await tracked('plan-tasks', async () => {
        const { data, usage } = await generateTasks({
          prd: {
            title: context.prd.title,
            problemStatement: context.prd.problemStatement,
            goals: context.prd.goals,
            nonGoals: context.prd.nonGoals,
            edgeCases: context.prd.edgeCases,
            userStories: context.prd.userStories,
            acceptanceCriteria: context.prd.acceptanceCriteria,
          },
          repoContext: context.repoContext,
          existingTasks: context.existingTitles,
        });
        await recordUsage(organizationId, 'TASK_GENERATION', { prdId, model: usage.model });
        return data;
      });

      const created = await tracked('persist-tasks', async () => {
        const taskCount = await db.task.count({ where: { projectId: context.prd.projectId } });
        const titleToKeys = new Map<string, string>();
        const rows = plan.tasks.map((task, index) => {
          const taskKey = `${context.prd.project.key}-${taskCount + index + 1}`;
          titleToKeys.set(task.title, taskKey);
          return { task, taskKey, index };
        });

        await db.task.createMany({
          data: rows.map(({ task, taskKey, index }) => ({
            organizationId,
            projectId: context.prd.projectId,
            prdId,
            taskKey,
            title: task.title,
            description: task.description,
            area: task.area,
            estimate: task.estimate,
            criteriaKeys: task.criteriaKeys,
            dependsOnKeys: task.dependsOn
              .map((title) => titleToKeys.get(title))
              .filter((key): key is string => Boolean(key)),
            status: 'PROPOSED',
            order: index,
          })),
          skipDuplicates: true,
        });

        await db.featureRequest.updateMany({
          where: { prd: { id: prdId } },
          data: { status: 'PLANNED' },
        });

        return rows.length;
      });

      await finishRun(runId, 'COMPLETED');
      return { tasksCreated: created };
    } catch (error) {
      await finishRun(runId, 'FAILED', errorMessage(error));
      throw error;
    }
  },
);
