import { getEntitlements } from '@shipflow/billing';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { orgProcedure, protectedProcedure, router } from '../trpc';

export const organizationRouter = router({
  /** Everything the shell needs on first paint: workspaces, active one, entitlements. */
  bootstrap: protectedProcedure.query(async ({ ctx }) => {
    const memberships = await ctx.db.member.findMany({
      where: { userId: ctx.session.user.id },
      select: {
        role: true,
        organization: { select: { id: true, name: true, slug: true, logo: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const activeId = ctx.organizationId ?? memberships[0]?.organization.id ?? null;
    return {
      user: {
        id: ctx.session.user.id,
        name: ctx.session.user.name,
        email: ctx.session.user.email,
        image: ctx.session.user.image ?? null,
      },
      organizations: memberships.map((m) => ({ ...m.organization, role: m.role })),
      activeOrganizationId: activeId,
      entitlements: activeId ? await getEntitlements(activeId) : null,
    };
  }),

  members: orgProcedure.query(({ ctx }) =>
    ctx.db.member.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        id: true,
        role: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true, image: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ),

  overview: orgProcedure.query(async ({ ctx }) => {
    const [requests, prds, tasks, pullRequests, releases, openFindings] = await Promise.all([
      ctx.db.featureRequest.groupBy({
        by: ['status'],
        where: { organizationId: ctx.organizationId },
        _count: { _all: true },
      }),
      ctx.db.prd.count({ where: { organizationId: ctx.organizationId } }),
      ctx.db.task.groupBy({
        by: ['status'],
        where: { organizationId: ctx.organizationId },
        _count: { _all: true },
      }),
      ctx.db.pullRequest.groupBy({
        by: ['reviewState'],
        where: { organizationId: ctx.organizationId },
        _count: { _all: true },
      }),
      ctx.db.release.count({
        where: { organizationId: ctx.organizationId, status: 'READY_FOR_APPROVAL' },
      }),
      ctx.db.reviewFinding.count({
        where: {
          status: 'OPEN',
          severity: 'BLOCKING',
          review: { organizationId: ctx.organizationId },
        },
      }),
    ]);
    return {
      requestsByStatus: requests.map((r) => ({ status: r.status, count: r._count._all })),
      prdCount: prds,
      tasksByStatus: tasks.map((t) => ({ status: t.status, count: t._count._all })),
      pullRequestsByReviewState: pullRequests.map((p) => ({
        reviewState: p.reviewState,
        count: p._count._all,
      })),
      releasesAwaitingApproval: releases,
      openBlockingFindings: openFindings,
    };
  }),

  createProject: orgProcedure
    .input(
      z.object({
        name: z.string().min(2).max(60),
        key: z
          .string()
          .min(2)
          .max(8)
          .regex(/^[A-Z][A-Z0-9]*$/, 'Use uppercase letters and digits, e.g. SHIP'),
        description: z.string().max(400).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.db.project.findUnique({
        where: { organizationId_key: { organizationId: ctx.organizationId, key: input.key } },
        select: { id: true },
      });
      if (existing) {
        throw new TRPCError({ code: 'CONFLICT', message: `Project key ${input.key} is taken.` });
      }
      return ctx.db.project.create({
        data: {
          organizationId: ctx.organizationId,
          name: input.name,
          key: input.key,
          description: input.description ?? null,
        },
        select: { id: true, name: true, key: true },
      });
    }),

  projects: orgProcedure.query(({ ctx }) =>
    ctx.db.project.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        id: true,
        name: true,
        key: true,
        description: true,
        _count: { select: { featureRequests: true, repositories: true, tasks: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ),
});
