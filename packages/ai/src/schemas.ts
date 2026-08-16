import { z } from 'zod';

export const triageSchema = z.object({
  normalizedTitle: z.string().describe('Short imperative title for the request'),
  problemSummary: z.string().describe('The underlying user problem, not the proposed solution'),
  impactedPersonas: z.array(z.string()).max(5),
  recommendation: z.enum(['BUILD', 'ALREADY_EXISTS', 'NEEDS_CLARIFICATION', 'DO_NOT_BUILD']),
  recommendationWhy: z.string().describe('Why this recommendation, referencing evidence'),
  confidence: z.number().min(0).max(1),
  clarifyingQuestions: z
    .array(z.object({ question: z.string(), why: z.string() }))
    .max(5)
    .describe('Empty unless recommendation is NEEDS_CLARIFICATION'),
  existingSolutions: z
    .array(
      z.object({
        kind: z.enum(['EXISTING_FEATURE', 'DUPLICATE_REQUEST', 'CODE_CAPABILITY']),
        title: z.string(),
        explanation: z.string().describe('How the user can achieve this today'),
        similarity: z.number().min(0).max(1),
        reference: z.string().nullable(),
      }),
    )
    .max(5),
});
export type TriageResult = z.infer<typeof triageSchema>;

export const prdSchema = z.object({
  title: z.string(),
  problemStatement: z.string(),
  goals: z.array(z.string()).min(1).max(8),
  nonGoals: z.array(z.string()).max(8),
  successMetrics: z.array(z.string()).min(1).max(8),
  edgeCases: z.array(z.string()).min(1).max(15),
  openQuestions: z.array(z.string()).max(8),
  userStories: z
    .array(
      z.object({
        persona: z.string(),
        want: z.string(),
        soThat: z.string(),
        priority: z.enum(['MUST', 'SHOULD', 'COULD']),
        acceptanceCriteria: z.array(z.string()).min(1).max(8),
      }),
    )
    .min(1)
    .max(12),
});
export type PrdDraft = z.infer<typeof prdSchema>;

export const taskPlanSchema = z.object({
  tasks: z
    .array(
      z.object({
        title: z.string(),
        description: z.string().describe('Implementation notes an engineer can act on'),
        area: z.enum(['FRONTEND', 'BACKEND', 'DATABASE', 'INFRA', 'TESTING', 'DOCS']),
        estimate: z.enum(['XS', 'S', 'M', 'L', 'XL']),
        criteriaKeys: z.array(z.string()).describe('Acceptance criteria keys this task satisfies'),
        dependsOn: z.array(z.string()).describe('Titles of tasks that must land first'),
      }),
    )
    .min(1)
    .max(30),
});
export type TaskPlan = z.infer<typeof taskPlanSchema>;

export const repoAnalysisSchema = z.object({
  summary: z.string().describe('Architecture overview in 3-6 sentences'),
  primaryLanguage: z.string(),
  conventions: z.object({
    testing: z.string(),
    stateManagement: z.string(),
    apiLayer: z.string(),
    styling: z.string(),
  }),
  capabilities: z
    .array(z.object({ name: z.string(), where: z.string(), summary: z.string() }))
    .max(25)
    .describe('Existing product capabilities, used later for duplicate detection'),
});
export type RepoAnalysis = z.infer<typeof repoAnalysisSchema>;

export const reviewSchema = z.object({
  verdict: z.enum(['READY', 'FIX_NEEDED']),
  summary: z.string().describe('Reviewer summary: what the PR does and whether it meets the PRD'),
  requirementsCoverage: z.string().describe('Narrative of which requirements are met or missed'),
  criteriaCoverage: z.array(
    z.object({
      key: z.string(),
      covered: z.boolean(),
      evidence: z.string().describe('File/function evidence or why it is missing'),
    }),
  ),
  findings: z
    .array(
      z.object({
        severity: z.enum(['BLOCKING', 'NON_BLOCKING']),
        category: z.enum([
          'REQUIREMENTS',
          'ACCEPTANCE_CRITERIA',
          'SECURITY',
          'PERFORMANCE',
          'EDGE_CASE',
          'CODE_QUALITY',
          'TESTING',
        ]),
        title: z.string(),
        why: z.string().describe('Why this is a problem, with concrete consequences'),
        suggestion: z.string().describe('Actionable fix'),
        criterionKey: z.string().nullable(),
        filePath: z.string().nullable(),
        line: z.number().int().positive().nullable(),
      }),
    )
    .max(40),
});
export type ReviewResult = z.infer<typeof reviewSchema>;

export const releaseReadinessSchema = z.object({
  ready: z.boolean(),
  score: z.number().int().min(0).max(100),
  summary: z.string(),
  checks: z.array(
    z.object({
      name: z.string(),
      passed: z.boolean(),
      detail: z.string(),
    }),
  ),
  risks: z.array(z.string()).max(10),
  recommendedFollowUps: z.array(z.string()).max(10),
});
export type ReleaseReadiness = z.infer<typeof releaseReadinessSchema>;
