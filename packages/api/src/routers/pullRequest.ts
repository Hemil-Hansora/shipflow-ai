import { events, inngest } from '@shipflow/jobs';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { orgProcedure, router } from '../trpc';

export const pullRequestRouter = router({
  list: orgProcedure
    .input(z.object({ repositoryId: z.string().optional() }).optional())
    .query(({ ctx, input }) =>
      ctx.db.pullRequest.findMany({
        where: {
          organizationId: ctx.organizationId,
          ...(input?.repositoryId ? { repositoryId: input.repositoryId } : {}),
        },
        select: {
          id: true,
          number: true,
          title: true,
          authorLogin: true,
          state: true,
          draft: true,
          reviewState: true,
          additions: true,
          deletions: true,
          changedFiles: true,
          htmlUrl: true,
          updatedAt: true,
          repository: { select: { id: true, fullName: true } },
          prd: { select: { id: true, title: true } },
          _count: { select: { reviews: true, tasks: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
    ),

  byId: orgProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const pullRequest = await ctx.db.pullRequest.findFirst({
      where: { id: input.id, organizationId: ctx.organizationId },
      include: {
        repository: { select: { id: true, fullName: true, htmlUrl: true } },
        prd: {
          select: {
            id: true,
            title: true,
            status: true,
            acceptanceCriteria: { select: { id: true, key: true, statement: true } },
          },
        },
        tasks: {
          select: { task: { select: { id: true, taskKey: true, title: true, status: true } } },
        },
        files: {
          orderBy: { path: 'asc' },
          select: {
            id: true,
            path: true,
            status: true,
            additions: true,
            deletions: true,
            headSha: true,
          },
        },
        reviews: {
          orderBy: { round: 'desc' },
          include: {
            findings: { orderBy: [{ severity: 'asc' }, { createdAt: 'asc' }] },
            coverage: { include: { criterion: { select: { key: true, statement: true } } } },
          },
        },
        releases: { select: { id: true, status: true, readinessScore: true } },
        workflowRuns: {
          orderBy: { startedAt: 'desc' },
          take: 5,
          include: { steps: { orderBy: { order: 'asc' } } },
        },
      },
    });
    if (!pullRequest) throw new TRPCError({ code: 'NOT_FOUND' });
    return pullRequest;
  }),

  diff: orgProcedure
    .input(z.object({ pullRequestId: z.string(), path: z.string() }))
    .query(async ({ ctx, input }) => {
      const file = await ctx.db.prFileChange.findFirst({
        where: {
          path: input.path,
          pullRequest: { id: input.pullRequestId, organizationId: ctx.organizationId },
        },
        orderBy: { headSha: 'desc' },
        select: { path: true, patch: true, additions: true, deletions: true, status: true },
      });
      if (!file) throw new TRPCError({ code: 'NOT_FOUND' });
      return file;
    }),

  /** Manual (re-)review trigger; the same workflow the webhook uses. */
  review: orgProcedure
    .input(z.object({ pullRequestId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const pullRequest = await ctx.db.pullRequest.findFirst({
        where: { id: input.pullRequestId, organizationId: ctx.organizationId },
        select: { id: true, reviews: { select: { id: true }, take: 1 } },
      });
      if (!pullRequest) throw new TRPCError({ code: 'NOT_FOUND' });

      await ctx.db.pullRequest.update({
        where: { id: input.pullRequestId },
        data: { reviewState: 'QUEUED' },
      });
      await inngest.send(
        events.reviewRun.create({
          organizationId: ctx.organizationId,
          pullRequestId: input.pullRequestId,
          trigger: pullRequest.reviews.length ? 'RE_REVIEW' : 'MANUAL',
        }),
      );
      return { queued: true };
    }),

  /** Re-syncs the PR from GitHub (files, head sha) before a re-review. */
  resync: orgProcedure
    .input(z.object({ pullRequestId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const pullRequest = await ctx.db.pullRequest.findFirst({
        where: { id: input.pullRequestId, organizationId: ctx.organizationId },
        select: { number: true, repositoryId: true },
      });
      if (!pullRequest) throw new TRPCError({ code: 'NOT_FOUND' });
      await inngest.send(
        events.pullRequestReceived.create({
          organizationId: ctx.organizationId,
          repositoryId: pullRequest.repositoryId,
          number: pullRequest.number,
          action: 'manual',
        }),
      );
      return { queued: true };
    }),

  updateFinding: orgProcedure
    .input(z.object({ findingId: z.string(), status: z.enum(['OPEN', 'RESOLVED', 'WAIVED']) }))
    .mutation(async ({ ctx, input }) => {
      const finding = await ctx.db.reviewFinding.findFirst({
        where: { id: input.findingId, review: { organizationId: ctx.organizationId } },
        select: { id: true },
      });
      if (!finding) throw new TRPCError({ code: 'NOT_FOUND' });
      return ctx.db.reviewFinding.update({
        where: { id: input.findingId },
        data: { status: input.status },
        select: { id: true, status: true },
      });
    }),

  reviewHistory: orgProcedure.query(({ ctx }) =>
    ctx.db.aiReview.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        id: true,
        round: true,
        verdict: true,
        summary: true,
        model: true,
        createdAt: true,
        postedToGithub: true,
        pullRequest: {
          select: {
            id: true,
            number: true,
            title: true,
            repository: { select: { fullName: true } },
          },
        },
        _count: { select: { findings: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ),
});
