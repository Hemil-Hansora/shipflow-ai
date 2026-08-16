import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { orgProcedure, router } from '../trpc';

const statusEnum = z.enum([
  'PROPOSED',
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
  'REJECTED',
]);

export const taskRouter = router({
  board: orgProcedure
    .input(z.object({ projectId: z.string().optional(), prdId: z.string().optional() }).optional())
    .query(({ ctx, input }) =>
      ctx.db.task.findMany({
        where: {
          organizationId: ctx.organizationId,
          ...(input?.projectId ? { projectId: input.projectId } : {}),
          ...(input?.prdId ? { prdId: input.prdId } : {}),
        },
        select: {
          id: true,
          taskKey: true,
          title: true,
          description: true,
          status: true,
          order: true,
          area: true,
          estimate: true,
          criteriaKeys: true,
          dependsOnKeys: true,
          assignee: { select: { id: true, name: true, image: true } },
          prd: { select: { id: true, title: true } },
          pullRequests: {
            select: { pullRequest: { select: { id: true, number: true, reviewState: true } } },
          },
        },
        orderBy: [{ status: 'asc' }, { order: 'asc' }],
      }),
    ),

  move: orgProcedure
    .input(z.object({ id: z.string(), status: statusEnum, order: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const task = await ctx.db.task.findFirst({
        where: { id: input.id, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!task) throw new TRPCError({ code: 'NOT_FOUND' });
      return ctx.db.task.update({
        where: { id: input.id },
        data: { status: input.status, order: input.order },
        select: { id: true, status: true, order: true },
      });
    }),

  update: orgProcedure
    .input(
      z.object({
        id: z.string(),
        title: z.string().min(3).max(200).optional(),
        description: z.string().min(3).optional(),
        estimate: z.string().max(20).nullish(),
        area: z.string().max(40).nullish(),
        assigneeId: z.string().nullish(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const task = await ctx.db.task.findFirst({
        where: { id, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!task) throw new TRPCError({ code: 'NOT_FOUND' });
      return ctx.db.task.update({ where: { id }, data, select: { id: true } });
    }),

  /** Team approval gate before development starts (Phase 2). */
  approve: orgProcedure
    .input(
      z.object({
        taskIds: z.array(z.string()).min(1),
        approved: z.boolean(),
        note: z.string().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tasks = await ctx.db.task.findMany({
        where: { id: { in: input.taskIds }, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (tasks.length !== input.taskIds.length) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Some tasks are not in this workspace.',
        });
      }
      await ctx.db.taskApproval.createMany({
        data: tasks.map((task) => ({
          taskId: task.id,
          userId: ctx.session.user.id,
          approved: input.approved,
          note: input.note ?? null,
        })),
      });
      await ctx.db.task.updateMany({
        where: { id: { in: input.taskIds } },
        data: { status: input.approved ? 'TODO' : 'REJECTED' },
      });
      return { updated: tasks.length };
    }),

  create: orgProcedure
    .input(
      z.object({
        projectId: z.string(),
        prdId: z.string().optional(),
        title: z.string().min(3).max(200),
        description: z.string().min(3),
        area: z.string().max(40).optional(),
        estimate: z.string().max(20).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const project = await ctx.db.project.findFirst({
        where: { id: input.projectId, organizationId: ctx.organizationId },
        select: { key: true },
      });
      if (!project) throw new TRPCError({ code: 'NOT_FOUND' });
      const count = await ctx.db.task.count({ where: { projectId: input.projectId } });
      return ctx.db.task.create({
        data: {
          organizationId: ctx.organizationId,
          projectId: input.projectId,
          prdId: input.prdId ?? null,
          title: input.title,
          description: input.description,
          area: input.area ?? null,
          estimate: input.estimate ?? null,
          taskKey: `${project.key}-${count + 1}`,
          status: 'TODO',
          order: count,
        },
        select: { id: true, taskKey: true },
      });
    }),
});
