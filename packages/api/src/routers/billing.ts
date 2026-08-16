import {
  PLANS,
  cancelSubscription,
  createSubscription,
  getEntitlements,
  razorpayPlanId,
} from '@shipflow/billing';
import { env, isBillingConfigured } from '@shipflow/env';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { adminProcedure, orgProcedure, router } from '../trpc';

export const billingRouter = router({
  summary: orgProcedure.query(async ({ ctx }) => {
    const [entitlements, subscription, usage] = await Promise.all([
      getEntitlements(ctx.organizationId),
      ctx.db.subscription.findUnique({ where: { organizationId: ctx.organizationId } }),
      ctx.db.usageEvent.groupBy({
        by: ['kind'],
        where: {
          organizationId: ctx.organizationId,
          createdAt: { gte: new Date(new Date().setDate(1)) },
        },
        _sum: { credits: true },
      }),
    ]);
    return {
      configured: isBillingConfigured(),
      keyId: isBillingConfigured() ? env().RAZORPAY_KEY_ID : null,
      plans: Object.values(PLANS),
      entitlements,
      subscription,
      usageByKind: usage.map((row) => ({ kind: row.kind, credits: row._sum.credits ?? 0 })),
    };
  }),

  usageTimeline: orgProcedure.query(({ ctx }) =>
    ctx.db.usageEvent.findMany({
      where: { organizationId: ctx.organizationId },
      select: { id: true, kind: true, credits: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ),

  subscribe: adminProcedure
    .input(z.object({ tier: z.enum(['PRO', 'SCALE']) }))
    .mutation(async ({ ctx, input }) => {
      if (!isBillingConfigured()) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Razorpay is not configured on this deployment.',
        });
      }
      const subscription = await createSubscription({
        tier: input.tier,
        organizationId: ctx.organizationId,
        notifyEmail: ctx.session.user.email,
      });
      await ctx.db.subscription.upsert({
        where: { organizationId: ctx.organizationId },
        create: {
          organizationId: ctx.organizationId,
          tier: input.tier,
          status: 'PENDING',
          razorpayPlanId: razorpayPlanId(input.tier),
          razorpaySubscriptionId: subscription.subscriptionId,
        },
        update: {
          tier: input.tier,
          status: 'PENDING',
          razorpayPlanId: razorpayPlanId(input.tier),
          razorpaySubscriptionId: subscription.subscriptionId,
        },
      });
      return {
        subscriptionId: subscription.subscriptionId,
        shortUrl: subscription.shortUrl,
        keyId: env().RAZORPAY_KEY_ID,
      };
    }),

  cancel: adminProcedure.mutation(async ({ ctx }) => {
    const subscription = await ctx.db.subscription.findUnique({
      where: { organizationId: ctx.organizationId },
      select: { razorpaySubscriptionId: true },
    });
    if (!subscription?.razorpaySubscriptionId) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'No active subscription.' });
    }
    await cancelSubscription(subscription.razorpaySubscriptionId);
    await ctx.db.subscription.update({
      where: { organizationId: ctx.organizationId },
      data: { cancelAtPeriodEnd: true },
    });
    return { cancelled: true };
  }),
});
