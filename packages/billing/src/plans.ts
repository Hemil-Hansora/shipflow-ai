import type { PlanTier } from '@shipflow/db';

export type PlanDefinition = {
  tier: PlanTier;
  name: string;
  priceInInr: number;
  repositoryLimit: number;
  projectLimit: number;
  seatLimit: number;
  aiCreditsPerMonth: number;
  premiumWorkflows: boolean;
  highlights: string[];
};

export const PLANS: Record<PlanTier, PlanDefinition> = {
  FREE: {
    tier: 'FREE',
    name: 'Free',
    priceInInr: 0,
    repositoryLimit: 1,
    projectLimit: 1,
    seatLimit: 3,
    aiCreditsPerMonth: 25,
    premiumWorkflows: false,
    highlights: [
      '1 connected repository',
      '25 AI credits / month',
      'PRD, tasks and AI pull request review',
    ],
  },
  PRO: {
    tier: 'PRO',
    name: 'Pro',
    priceInInr: 2999,
    repositoryLimit: 10,
    projectLimit: 10,
    seatLimit: 15,
    aiCreditsPerMonth: 400,
    premiumWorkflows: true,
    highlights: [
      '10 connected repositories',
      '400 AI credits / month',
      'Release readiness checks and re-review automation',
    ],
  },
  SCALE: {
    tier: 'SCALE',
    name: 'Scale',
    priceInInr: 9999,
    repositoryLimit: 50,
    projectLimit: 50,
    seatLimit: 100,
    aiCreditsPerMonth: 2500,
    premiumWorkflows: true,
    highlights: [
      '50 connected repositories',
      '2500 AI credits / month',
      'Priority workflow execution and audit export',
    ],
  },
};

export const CREDIT_COST = {
  CLARIFICATION: 1,
  PRD_GENERATION: 3,
  TASK_GENERATION: 2,
  REPO_ANALYSIS: 4,
  AI_REVIEW: 5,
  RELEASE_CHECK: 2,
} as const;

export type CreditKind = keyof typeof CREDIT_COST;
