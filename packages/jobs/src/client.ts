import { Inngest, eventType } from 'inngest';
import { z } from 'zod';

/** Typed event definitions shared by workflow triggers and event senders. */
export const events = {
  requestSubmitted: eventType('shipflow/request.submitted', {
    schema: z.object({ requestId: z.string(), organizationId: z.string() }),
  }),
  prdGenerate: eventType('shipflow/prd.generate', {
    schema: z.object({ requestId: z.string(), organizationId: z.string() }),
  }),
  tasksGenerate: eventType('shipflow/tasks.generate', {
    schema: z.object({ prdId: z.string(), organizationId: z.string() }),
  }),
  repoAnalyze: eventType('shipflow/repo.analyze', {
    schema: z.object({ repositoryId: z.string(), organizationId: z.string() }),
  }),
  pullRequestReceived: eventType('shipflow/pr.received', {
    schema: z.object({
      organizationId: z.string(),
      repositoryId: z.string(),
      number: z.number(),
      action: z.string(),
    }),
  }),
  reviewRun: eventType('shipflow/review.run', {
    schema: z.object({
      organizationId: z.string(),
      pullRequestId: z.string(),
      trigger: z.enum(['OPENED', 'SYNCHRONIZED', 'MANUAL', 'RE_REVIEW']),
    }),
  }),
  releaseCheck: eventType('shipflow/release.check', {
    schema: z.object({ organizationId: z.string(), releaseId: z.string() }),
  }),
};

export const inngest = new Inngest({ id: 'shipflow-ai' });
