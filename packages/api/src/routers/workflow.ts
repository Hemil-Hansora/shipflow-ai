import { z } from 'zod';
import { orgProcedure, router } from '../trpc';

export const workflowRouter = router({
  /** Powers the live workflow progress panel. */
  recent: orgProcedure
    .input(z.object({ limit: z.number().min(1).max(50).default(15) }).optional())
    .query(({ ctx, input }) =>
      ctx.db.workflowRun.findMany({
        where: { organizationId: ctx.organizationId },
        select: {
          id: true,
          kind: true,
          status: true,
          entityLabel: true,
          error: true,
          startedAt: true,
          finishedAt: true,
          requestId: true,
          pullRequestId: true,
          steps: {
            orderBy: { order: 'asc' },
            select: { id: true, name: true, status: true, detail: true, finishedAt: true },
          },
        },
        orderBy: { startedAt: 'desc' },
        take: input?.limit ?? 15,
      }),
    ),

  activity: orgProcedure.query(({ ctx }) =>
    ctx.db.auditLog.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        user: { select: { name: true, image: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ),
});
