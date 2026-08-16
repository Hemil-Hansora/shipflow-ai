import { events, inngest } from '@shipflow/jobs';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { orgProcedure, router } from '../trpc';

const sourceEnum = z.enum(['EMAIL', 'SUPPORT_TICKET', 'CUSTOMER_CALL', 'MANUAL', 'API']);

export const requestRouter = router({
  list: orgProcedure
    .input(
      z
        .object({
          projectId: z.string().optional(),
          status: z
            .enum([
              'NEW',
              'TRIAGING',
              'NEEDS_CLARIFICATION',
              'ALREADY_EXISTS',
              'DECLINED',
              'PRD_DRAFTING',
              'PRD_READY',
              'PLANNED',
              'IN_DEVELOPMENT',
              'IN_REVIEW',
              'SHIPPED',
            ])
            .optional(),
        })
        .optional(),
    )
    .query(({ ctx, input }) =>
      ctx.db.featureRequest.findMany({
        where: {
          organizationId: ctx.organizationId,
          ...(input?.projectId ? { projectId: input.projectId } : {}),
          ...(input?.status ? { status: input.status } : {}),
        },
        select: {
          id: true,
          title: true,
          status: true,
          source: true,
          recommendation: true,
          confidence: true,
          requesterName: true,
          createdAt: true,
          project: { select: { id: true, name: true, key: true } },
          prd: { select: { id: true, status: true } },
          _count: { select: { duplicates: true, clarifications: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ),

  byId: orgProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const request = await ctx.db.featureRequest.findFirst({
      where: { id: input.id, organizationId: ctx.organizationId },
      include: {
        project: { select: { id: true, name: true, key: true } },
        createdBy: { select: { id: true, name: true, image: true } },
        clarifications: {
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { name: true, image: true } } },
        },
        duplicates: { orderBy: { similarity: 'desc' } },
        prd: {
          include: {
            userStories: { orderBy: { order: 'asc' } },
            acceptanceCriteria: { orderBy: { order: 'asc' } },
            _count: { select: { tasks: true } },
          },
        },
        workflowRuns: {
          orderBy: { startedAt: 'desc' },
          take: 10,
          include: { steps: { orderBy: { order: 'asc' } } },
        },
      },
    });
    if (!request) throw new TRPCError({ code: 'NOT_FOUND' });
    return request;
  }),

  create: orgProcedure
    .input(
      z.object({
        projectId: z.string(),
        title: z.string().min(4).max(160),
        rawContent: z.string().min(20),
        source: sourceEnum.default('MANUAL'),
        sourceRef: z.string().max(200).optional(),
        requesterName: z.string().max(120).optional(),
        requesterEmail: z.string().email().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await ctx.db.project.findFirst({
        where: { id: input.projectId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!project) throw new TRPCError({ code: 'NOT_FOUND', message: 'Project not found.' });

      const request = await ctx.db.featureRequest.create({
        data: {
          organizationId: ctx.organizationId,
          projectId: input.projectId,
          createdById: ctx.session.user.id,
          title: input.title,
          rawContent: input.rawContent,
          source: input.source,
          sourceRef: input.sourceRef ?? null,
          requesterName: input.requesterName ?? null,
          requesterEmail: input.requesterEmail ?? null,
        },
        select: { id: true },
      });

      await inngest.send(
        events.requestSubmitted.create({
          requestId: request.id,
          organizationId: ctx.organizationId,
        }),
      );
      return request;
    }),

  /** Human answer to the agent's clarifying question; re-runs triage with the new context. */
  reply: orgProcedure
    .input(z.object({ requestId: z.string(), content: z.string().min(2).max(4000) }))
    .mutation(async ({ ctx, input }) => {
      const request = await ctx.db.featureRequest.findFirst({
        where: { id: input.requestId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!request) throw new TRPCError({ code: 'NOT_FOUND' });

      await ctx.db.clarificationMessage.create({
        data: {
          requestId: input.requestId,
          role: 'HUMAN',
          content: input.content,
          authorId: ctx.session.user.id,
        },
      });
      await inngest.send(
        events.requestSubmitted.create({
          requestId: input.requestId,
          organizationId: ctx.organizationId,
        }),
      );
      return { queued: true };
    }),

  retriage: orgProcedure
    .input(z.object({ requestId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const request = await ctx.db.featureRequest.findFirst({
        where: { id: input.requestId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!request) throw new TRPCError({ code: 'NOT_FOUND' });
      await inngest.send(
        events.requestSubmitted.create({
          requestId: input.requestId,
          organizationId: ctx.organizationId,
        }),
      );
      return { queued: true };
    }),

  decide: orgProcedure
    .input(
      z.object({
        requestId: z.string(),
        decision: z.enum(['BUILD', 'DECLINE']),
        note: z.string().max(1000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const request = await ctx.db.featureRequest.findFirst({
        where: { id: input.requestId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!request) throw new TRPCError({ code: 'NOT_FOUND' });

      if (input.decision === 'DECLINE') {
        await ctx.db.featureRequest.update({
          where: { id: input.requestId },
          data: { status: 'DECLINED' },
        });
        if (input.note) {
          await ctx.db.clarificationMessage.create({
            data: {
              requestId: input.requestId,
              role: 'HUMAN',
              content: input.note,
              authorId: ctx.session.user.id,
              reason: 'Declined by reviewer',
            },
          });
        }
        return { status: 'DECLINED' as const };
      }

      await ctx.db.featureRequest.update({
        where: { id: input.requestId },
        data: { status: 'PRD_DRAFTING' },
      });
      await inngest.send(
        events.prdGenerate.create({
          requestId: input.requestId,
          organizationId: ctx.organizationId,
        }),
      );
      return { status: 'PRD_DRAFTING' as const };
    }),
});
