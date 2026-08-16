import { events, inngest } from '@shipflow/jobs';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { orgProcedure, router } from '../trpc';

export const releaseRouter = router({
  list: orgProcedure.query(({ ctx }) =>
    ctx.db.release.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        id: true,
        status: true,
        readinessScore: true,
        version: true,
        shippedAt: true,
        createdAt: true,
        prd: { select: { id: true, title: true } },
        pullRequest: { select: { id: true, number: true, reviewState: true } },
        _count: { select: { approvals: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ),

  byId: orgProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const release = await ctx.db.release.findFirst({
      where: { id: input.id, organizationId: ctx.organizationId },
      include: {
        prd: {
          include: {
            acceptanceCriteria: { orderBy: { order: 'asc' } },
            tasks: { select: { id: true, taskKey: true, title: true, status: true } },
          },
        },
        pullRequest: {
          include: {
            repository: { select: { fullName: true } },
            reviews: {
              orderBy: { round: 'asc' },
              include: { findings: { orderBy: { severity: 'asc' } } },
            },
          },
        },
        approvals: { include: { user: { select: { name: true, image: true } } } },
      },
    });
    if (!release) throw new TRPCError({ code: 'NOT_FOUND' });
    return release;
  }),

  create: orgProcedure
    .input(z.object({ prdId: z.string(), pullRequestId: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const prd = await ctx.db.prd.findFirst({
        where: { id: input.prdId, organizationId: ctx.organizationId },
        select: { id: true, projectId: true },
      });
      if (!prd) throw new TRPCError({ code: 'NOT_FOUND' });

      const release = await ctx.db.release.create({
        data: {
          organizationId: ctx.organizationId,
          projectId: prd.projectId,
          prdId: prd.id,
          pullRequestId: input.pullRequestId ?? null,
        },
        select: { id: true },
      });
      await inngest.send(
        events.releaseCheck.create({
          organizationId: ctx.organizationId,
          releaseId: release.id,
        }),
      );
      return release;
    }),

  recheck: orgProcedure
    .input(z.object({ releaseId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const release = await ctx.db.release.findFirst({
        where: { id: input.releaseId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!release) throw new TRPCError({ code: 'NOT_FOUND' });
      await inngest.send(
        events.releaseCheck.create({
          organizationId: ctx.organizationId,
          releaseId: input.releaseId,
        }),
      );
      return { queued: true };
    }),

  /** Phase 5 — the human gate. Blocking findings must be resolved or waived first. */
  decide: orgProcedure
    .input(
      z.object({
        releaseId: z.string(),
        decision: z.enum(['APPROVED', 'REJECTED']),
        note: z.string().max(1000).optional(),
        checklist: z
          .object({
            prdReviewed: z.boolean(),
            tasksReviewed: z.boolean(),
            pullRequestReviewed: z.boolean(),
            aiReviewHistoryReviewed: z.boolean(),
          })
          .optional(),
        version: z.string().max(40).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const release = await ctx.db.release.findFirst({
        where: { id: input.releaseId, organizationId: ctx.organizationId },
        select: { id: true, pullRequestId: true, prdId: true },
      });
      if (!release) throw new TRPCError({ code: 'NOT_FOUND' });

      if (input.decision === 'APPROVED' && release.pullRequestId) {
        const blocking = await ctx.db.reviewFinding.count({
          where: {
            status: 'OPEN',
            severity: 'BLOCKING',
            review: { pullRequestId: release.pullRequestId },
          },
        });
        if (blocking > 0) {
          throw new TRPCError({
            code: 'PRECONDITION_FAILED',
            message: `${blocking} blocking finding(s) are still open. Resolve or waive them before approving.`,
          });
        }
      }

      await ctx.db.approval.create({
        data: {
          releaseId: input.releaseId,
          userId: ctx.session.user.id,
          decision: input.decision,
          note: input.note ?? null,
          checklist: input.checklist ?? {},
        },
      });

      const updated = await ctx.db.release.update({
        where: { id: input.releaseId },
        data:
          input.decision === 'APPROVED'
            ? { status: 'SHIPPED', shippedAt: new Date(), version: input.version ?? null }
            : { status: 'REJECTED' },
        select: { id: true, status: true },
      });

      if (input.decision === 'APPROVED') {
        await ctx.db.featureRequest.updateMany({
          where: { prd: { id: release.prdId } },
          data: { status: 'SHIPPED' },
        });
      }

      await ctx.db.auditLog.create({
        data: {
          organizationId: ctx.organizationId,
          userId: ctx.session.user.id,
          action: `release.${input.decision.toLowerCase()}`,
          entityType: 'Release',
          entityId: input.releaseId,
        },
      });

      return updated;
    }),
});
