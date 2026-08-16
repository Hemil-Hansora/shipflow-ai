import { db, type PlanTier, type UsageKind } from '@shipflow/db';
import { CREDIT_COST, PLANS, type PlanDefinition } from './plans';

export class LimitExceededError extends Error {
  constructor(
    message: string,
    readonly limit: string,
  ) {
    super(message);
    this.name = 'LimitExceededError';
  }
}

export type Entitlements = {
  plan: PlanDefinition;
  tier: PlanTier;
  periodStart: Date;
  creditsUsed: number;
  creditsRemaining: number;
  repositoriesUsed: number;
  projectsUsed: number;
  seatsUsed: number;
};

function currentPeriodStart(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function getEntitlements(organizationId: string): Promise<Entitlements> {
  const periodStart = currentPeriodStart();
  const [subscription, usage, repositoriesUsed, projectsUsed, seatsUsed] = await Promise.all([
    db.subscription.findUnique({ where: { organizationId } }),
    db.usageEvent.aggregate({
      where: { organizationId, createdAt: { gte: periodStart } },
      _sum: { credits: true },
    }),
    db.repository.count({ where: { organizationId } }),
    db.project.count({ where: { organizationId } }),
    db.member.count({ where: { organizationId } }),
  ]);

  const tier = subscription?.status === 'ACTIVE' ? (subscription.tier ?? 'FREE') : 'FREE';
  const plan = PLANS[tier];
  const creditsUsed = usage._sum.credits ?? 0;

  return {
    plan,
    tier,
    periodStart,
    creditsUsed,
    creditsRemaining: Math.max(plan.aiCreditsPerMonth - creditsUsed, 0),
    repositoriesUsed,
    projectsUsed,
    seatsUsed,
  };
}

export async function assertCanUseCredits(
  organizationId: string,
  kind: UsageKind,
): Promise<{ cost: number }> {
  const entitlements = await getEntitlements(organizationId);
  const cost = CREDIT_COST[kind];
  if (entitlements.creditsRemaining < cost) {
    throw new LimitExceededError(
      `This workspace has used all ${entitlements.plan.aiCreditsPerMonth} AI credits on the ${entitlements.plan.name} plan. Upgrade to continue.`,
      'ai_credits',
    );
  }
  return { cost };
}

export async function recordUsage(
  organizationId: string,
  kind: UsageKind,
  metadata?: Record<string, string | number | boolean | null>,
): Promise<void> {
  await db.usageEvent.create({
    data: { organizationId, kind, credits: CREDIT_COST[kind], metadata: metadata ?? {} },
  });
}

export async function assertCanConnectRepository(organizationId: string): Promise<void> {
  const entitlements = await getEntitlements(organizationId);
  if (entitlements.repositoriesUsed >= entitlements.plan.repositoryLimit) {
    throw new LimitExceededError(
      `The ${entitlements.plan.name} plan allows ${entitlements.plan.repositoryLimit} connected repositories.`,
      'repositories',
    );
  }
}

export async function assertCanCreateProject(organizationId: string): Promise<void> {
  const entitlements = await getEntitlements(organizationId);
  if (entitlements.projectsUsed >= entitlements.plan.projectLimit) {
    throw new LimitExceededError(
      `The ${entitlements.plan.name} plan allows ${entitlements.plan.projectLimit} projects.`,
      'projects',
    );
  }
}

export async function assertPremiumWorkflows(organizationId: string): Promise<void> {
  const entitlements = await getEntitlements(organizationId);
  if (!entitlements.plan.premiumWorkflows) {
    throw new LimitExceededError(
      'Release readiness automation is a paid workflow. Upgrade to Pro to enable it.',
      'premium_workflows',
    );
  }
}
