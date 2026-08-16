import { db, type WorkflowStatus } from '@shipflow/db';

export type WorkflowKind =
  | 'REQUEST_TRIAGE'
  | 'PRD_GENERATION'
  | 'TASK_GENERATION'
  | 'REPO_ANALYSIS'
  | 'PR_INGESTION'
  | 'AI_REVIEW'
  | 'RELEASE_READINESS';

export async function startRun(input: {
  organizationId: string;
  kind: WorkflowKind;
  eventId?: string | undefined;
  requestId?: string | undefined;
  pullRequestId?: string | undefined;
  entityLabel?: string | undefined;
}): Promise<string> {
  const run = await db.workflowRun.create({
    data: {
      organizationId: input.organizationId,
      kind: input.kind,
      status: 'RUNNING',
      eventId: input.eventId ?? null,
      requestId: input.requestId ?? null,
      pullRequestId: input.pullRequestId ?? null,
      entityLabel: input.entityLabel ?? null,
    },
    select: { id: true },
  });
  return run.id;
}

export async function finishRun(
  runId: string,
  status: Extract<WorkflowStatus, 'COMPLETED' | 'FAILED' | 'CANCELLED'>,
  error?: string,
): Promise<void> {
  await db.workflowRun.update({
    where: { id: runId },
    data: { status, error: error ?? null, finishedAt: new Date() },
  });
}

async function upsertStep(
  runId: string,
  name: string,
  order: number,
  status: WorkflowStatus,
  detail?: string,
): Promise<void> {
  const timestamps = status === 'RUNNING' ? { startedAt: new Date() } : { finishedAt: new Date() };
  await db.workflowStep.upsert({
    where: { runId_name: { runId, name } },
    create: { runId, name, order, status, detail: detail ?? null, ...timestamps },
    update: { status, detail: detail ?? null, ...timestamps },
  });
}

type StepTool = { run: <T>(id: string, fn: () => Promise<T>) => Promise<unknown> };

/**
 * Runs an Inngest step while mirroring its lifecycle into WorkflowStep rows so the
 * product UI can show live progress for long-running AI workflows.
 */
export function tracker(step: StepTool, runId: string) {
  let order = 0;
  return async function tracked<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const stepOrder = order++;
    // Inngest widens step results to their JSON shape; workflow steps here only
    // return JSON-safe data, so the original type is preserved.
    return (await step.run(name, async () => {
      await upsertStep(runId, name, stepOrder, 'RUNNING');
      try {
        const result = await fn();
        await upsertStep(runId, name, stepOrder, 'COMPLETED');
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await upsertStep(runId, name, stepOrder, 'FAILED', message);
        throw error;
      }
    })) as T;
  };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
