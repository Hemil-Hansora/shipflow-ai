import { events, inngest } from '@shipflow/jobs';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { orgProcedure, router } from '../trpc';

export const prdRouter = router({
  byId: orgProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const prd = await ctx.db.prd.findFirst({
      where: { id: input.id, organizationId: ctx.organizationId },
      include: {
        request: { select: { id: true, title: true, status: true, requesterName: true } },
        project: { select: { id: true, name: true, key: true } },
        userStories: { orderBy: { order: 'asc' } },
        acceptanceCriteria: { orderBy: { order: 'asc' } },
        versions: {
          orderBy: { version: 'desc' },
          select: { version: true, changeNote: true, createdAt: true },
        },
        approvedBy: { select: { name: true } },
        _count: { select: { tasks: true } },
      },
    });
    if (!prd) throw new TRPCError({ code: 'NOT_FOUND' });
    return prd;
  }),

  list: orgProcedure.query(({ ctx }) =>
    ctx.db.prd.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        id: true,
        title: true,
        status: true,
        version: true,
        updatedAt: true,
        project: { select: { key: true } },
        _count: { select: { tasks: true, acceptanceCriteria: true } },
      },
      orderBy: { updatedAt: 'desc' },
    }),
  ),

  /** Human edits are versioned so AI reviews always cite the PRD the team agreed on. */
  update: orgProcedure
    .input(
      z.object({
        id: z.string(),
        title: z.string().min(4).max(200),
        problemStatement: z.string().min(10),
        goals: z.array(z.string().min(3)),
        nonGoals: z.array(z.string().min(3)),
        successMetrics: z.array(z.string().min(3)),
        edgeCases: z.array(z.string().min(3)),
        openQuestions: z.array(z.string().min(3)),
        changeNote: z.string().max(300).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const prd = await ctx.db.prd.findFirst({
        where: { id: input.id, organizationId: ctx.organizationId },
        select: { version: true },
      });
      if (!prd) throw new TRPCError({ code: 'NOT_FOUND' });

      const { id, changeNote, ...fields } = input;
      const updated = await ctx.db.prd.update({
        where: { id },
        data: { ...fields, version: prd.version + 1 },
        include: { userStories: true, acceptanceCriteria: true },
      });
      await ctx.db.prdVersion.create({
        data: {
          prdId: id,
          version: updated.version,
          changeNote: changeNote ?? 'Edited by reviewer',
          snapshot: {
            title: updated.title,
            problemStatement: updated.problemStatement,
            goals: updated.goals,
            nonGoals: updated.nonGoals,
            successMetrics: updated.successMetrics,
            edgeCases: updated.edgeCases,
            openQuestions: updated.openQuestions,
            userStories: updated.userStories.map((story) => ({
              persona: story.persona,
              want: story.want,
              soThat: story.soThat,
              priority: story.priority,
            })),
            acceptanceCriteria: updated.acceptanceCriteria.map((criterion) => ({
              key: criterion.key,
              statement: criterion.statement,
            })),
          },
        },
      });
      return { id: updated.id, version: updated.version };
    }),

  approve: orgProcedure
    .input(z.object({ id: z.string(), approved: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const prd = await ctx.db.prd.findFirst({
        where: { id: input.id, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!prd) throw new TRPCError({ code: 'NOT_FOUND' });
      return ctx.db.prd.update({
        where: { id: input.id },
        data: input.approved
          ? { status: 'APPROVED', approvedById: ctx.session.user.id, approvedAt: new Date() }
          : { status: 'REJECTED', approvedById: ctx.session.user.id, approvedAt: new Date() },
        select: { id: true, status: true },
      });
    }),

  generateTasks: orgProcedure
    .input(z.object({ prdId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const prd = await ctx.db.prd.findFirst({
        where: { id: input.prdId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!prd) throw new TRPCError({ code: 'NOT_FOUND' });
      await inngest.send(
        events.tasksGenerate.create({ prdId: input.prdId, organizationId: ctx.organizationId }),
      );
      return { queued: true };
    }),

  regenerate: orgProcedure
    .input(z.object({ requestId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const request = await ctx.db.featureRequest.findFirst({
        where: { id: input.requestId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!request) throw new TRPCError({ code: 'NOT_FOUND' });
      await inngest.send(
        events.prdGenerate.create({
          requestId: input.requestId,
          organizationId: ctx.organizationId,
        }),
      );
      return { queued: true };
    }),
});
