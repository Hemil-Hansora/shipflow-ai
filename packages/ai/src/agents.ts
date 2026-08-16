import { generateObject } from 'ai';
import { languageModel, toUsage, type AiUsage } from './provider';
import {
  prdSchema,
  releaseReadinessSchema,
  repoAnalysisSchema,
  reviewSchema,
  taskPlanSchema,
  triageSchema,
  type PrdDraft,
  type ReleaseReadiness,
  type RepoAnalysis,
  type ReviewResult,
  type TaskPlan,
  type TriageResult,
} from './schemas';

export type AiResult<T> = { data: T; usage: AiUsage };

const PRODUCT_SYSTEM = `You are a senior product manager embedded in a software delivery team.
You are sceptical: you do not turn every request into a feature. You look for the underlying problem,
for existing functionality that already solves it, and for missing context. Every judgement you make
must be explained with concrete reasoning a product team can act on.`;

const ENGINEERING_SYSTEM = `You are a staff software engineer acting as a QA and code reviewer.
You verify that an implementation actually satisfies the product requirements and is production ready.
You are specific: reference files, functions, and requirements. You never invent code that is not in
the provided diff. You explain why each issue matters and how to fix it.`;

export async function triageRequest(input: {
  request: { title: string; content: string; source: string };
  clarifications: { role: string; content: string }[];
  existingCapabilities: { name: string; where: string; summary: string }[];
  openRequests: { title: string; summary: string }[];
}): Promise<AiResult<TriageResult>> {
  const { object, usage } = await generateObject({
    model: languageModel(),
    schema: triageSchema,
    system: PRODUCT_SYSTEM,
    prompt: `A feature request arrived via ${input.request.source}.

TITLE: ${input.request.title}
CONTENT:
${input.request.content}

CONVERSATION SO FAR (may be empty):
${input.clarifications.map((c) => `${c.role}: ${c.content}`).join('\n') || '(none)'}

CAPABILITIES THAT ALREADY EXIST IN THE CONNECTED CODEBASE:
${input.existingCapabilities.map((c) => `- ${c.name} (${c.where}): ${c.summary}`).join('\n') || '(repository not analyzed yet)'}

OTHER OPEN REQUESTS IN THIS PROJECT:
${input.openRequests.map((r) => `- ${r.title}: ${r.summary}`).join('\n') || '(none)'}

Decide one of:
- ALREADY_EXISTS: the capability exists; explain how the user achieves it today so they can be educated.
- NEEDS_CLARIFICATION: essential context is missing; ask up to 5 high-signal questions.
- DO_NOT_BUILD: the request should not be built; justify with product reasoning.
- BUILD: the request is clear, novel and worth building.
Only ask questions that materially change what gets built.`,
  });
  return { data: object, usage: toUsage(usage) };
}

export async function generatePrd(input: {
  request: { title: string; content: string; problemSummary: string | null };
  clarifications: { role: string; content: string }[];
  repoContext: string | null;
}): Promise<AiResult<PrdDraft>> {
  const { object, usage } = await generateObject({
    model: languageModel(),
    schema: prdSchema,
    system: PRODUCT_SYSTEM,
    prompt: `Write a PRD for the following request. Acceptance criteria must be independently
verifiable by a reviewer reading a pull request, and must be written so an AI reviewer can check them
against a diff. Cover realistic edge cases (permissions, empty states, concurrency, rate limits, failure modes).

REQUEST: ${input.request.title}
${input.request.content}

PRODUCT CONTEXT: ${input.request.problemSummary ?? '(none)'}

CLARIFICATIONS:
${input.clarifications.map((c) => `${c.role}: ${c.content}`).join('\n') || '(none)'}

CODEBASE CONTEXT:
${input.repoContext ?? '(no repository analysis available)'}`,
  });
  return { data: object, usage: toUsage(usage) };
}

export async function generateTasks(input: {
  prd: {
    title: string;
    problemStatement: string;
    goals: string[];
    nonGoals: string[];
    edgeCases: string[];
    userStories: { persona: string; want: string; soThat: string }[];
    acceptanceCriteria: { key: string; statement: string }[];
  };
  repoContext: string | null;
  existingTasks: string[];
}): Promise<AiResult<TaskPlan>> {
  const { object, usage } = await generateObject({
    model: languageModel(),
    schema: taskPlanSchema,
    system: ENGINEERING_SYSTEM,
    prompt: `Break this approved PRD into engineering tasks. Every acceptance criterion must be
covered by at least one task via criteriaKeys. Do not duplicate tasks that already exist. Order tasks
so dependencies come first. Include testing tasks where they matter.

PRD: ${input.prd.title}
PROBLEM: ${input.prd.problemStatement}
GOALS: ${input.prd.goals.join('; ')}
NON-GOALS: ${input.prd.nonGoals.join('; ')}
EDGE CASES: ${input.prd.edgeCases.join('; ')}
USER STORIES:
${input.prd.userStories.map((s) => `- As ${s.persona} I want ${s.want} so that ${s.soThat}`).join('\n')}
ACCEPTANCE CRITERIA:
${input.prd.acceptanceCriteria.map((c) => `- ${c.key}: ${c.statement}`).join('\n')}

CODEBASE CONTEXT:
${input.repoContext ?? '(no repository analysis available)'}

TASKS THAT ALREADY EXIST: ${input.existingTasks.join('; ') || '(none)'}`,
  });
  return { data: object, usage: toUsage(usage) };
}

export async function analyzeRepository(input: {
  fullName: string;
  tree: string[];
  files: { path: string; content: string }[];
}): Promise<AiResult<RepoAnalysis>> {
  const { object, usage } = await generateObject({
    model: languageModel(),
    schema: repoAnalysisSchema,
    system: ENGINEERING_SYSTEM,
    prompt: `Analyze the repository ${input.fullName}. Describe its architecture and conventions, and
inventory the product capabilities that already exist so that future feature requests can be checked
against them.

FILE TREE (truncated):
${input.tree.slice(0, 400).join('\n')}

KEY FILES:
${input.files.map((f) => `--- ${f.path} ---\n${f.content.slice(0, 6000)}`).join('\n\n')}`,
  });
  return { data: object, usage: toUsage(usage) };
}

export async function reviewPullRequest(input: {
  pr: { title: string; body: string | null; number: number; repo: string };
  prd: {
    title: string;
    problemStatement: string;
    goals: string[];
    nonGoals: string[];
    edgeCases: string[];
    acceptanceCriteria: { key: string; statement: string }[];
  } | null;
  tasks: { title: string; description: string }[];
  files: {
    path: string;
    status: string;
    additions: number;
    deletions: number;
    patch: string | null;
  }[];
  previousFindings: { title: string; severity: string; status: string }[];
  repoContext: string | null;
}): Promise<AiResult<ReviewResult>> {
  const { object, usage } = await generateObject({
    model: languageModel(),
    schema: reviewSchema,
    system: ENGINEERING_SYSTEM,
    prompt: `Review pull request #${input.pr.number} in ${input.pr.repo} as a QA and engineering
reviewer. Judge whether the implementation satisfies the product requirements and is production ready.
Classify each finding as BLOCKING (must fix before ship: broken requirement, security hole, data loss,
severe performance regression, unhandled edge case) or NON_BLOCKING (quality, naming, minor tests).
Mark criteriaCoverage for every acceptance criterion key. Cite file paths and line numbers from the diff
only. If a previous finding is now fixed, do not repeat it.

PR TITLE: ${input.pr.title}
PR BODY: ${input.pr.body ?? '(empty)'}

${
  input.prd
    ? `PRD: ${input.prd.title}
PROBLEM: ${input.prd.problemStatement}
GOALS: ${input.prd.goals.join('; ')}
NON-GOALS: ${input.prd.nonGoals.join('; ')}
EDGE CASES: ${input.prd.edgeCases.join('; ')}
ACCEPTANCE CRITERIA:
${input.prd.acceptanceCriteria.map((c) => `- ${c.key}: ${c.statement}`).join('\n')}`
    : 'NO PRD LINKED: review for correctness, security, performance and quality only, and flag the missing product context as a NON_BLOCKING REQUIREMENTS finding.'
}

ENGINEERING TASKS:
${input.tasks.map((t) => `- ${t.title}: ${t.description}`).join('\n') || '(none)'}

REPOSITORY CONTEXT:
${input.repoContext ?? '(no repository analysis available)'}

PREVIOUS REVIEW FINDINGS:
${input.previousFindings.map((f) => `- [${f.severity}/${f.status}] ${f.title}`).join('\n') || '(first review)'}

CHANGED FILES AND DIFFS:
${input.files
  .map(
    (f) =>
      `--- ${f.path} (${f.status}, +${f.additions}/-${f.deletions}) ---\n${f.patch ?? '(patch unavailable: binary or too large)'}`,
  )
  .join('\n\n')
  .slice(0, 180000)}`,
  });
  return { data: object, usage: toUsage(usage) };
}

export async function assessReleaseReadiness(input: {
  prd: { title: string; acceptanceCriteria: { key: string; statement: string }[] };
  tasks: { title: string; status: string }[];
  pr: { number: number; state: string; title: string } | null;
  reviews: { round: number; verdict: string; summary: string }[];
  openFindings: { severity: string; category: string; title: string }[];
}): Promise<AiResult<ReleaseReadiness>> {
  const { object, usage } = await generateObject({
    model: languageModel(),
    schema: releaseReadinessSchema,
    system: ENGINEERING_SYSTEM,
    prompt: `Assess whether this feature is ready to ship and produce a checklist a human approver can
act on. Blocking findings or uncovered acceptance criteria mean it is not ready.

PRD: ${input.prd.title}
ACCEPTANCE CRITERIA:
${input.prd.acceptanceCriteria.map((c) => `- ${c.key}: ${c.statement}`).join('\n')}

TASKS: ${input.tasks.map((t) => `${t.title} [${t.status}]`).join('; ') || '(none)'}
PULL REQUEST: ${input.pr ? `#${input.pr.number} ${input.pr.title} [${input.pr.state}]` : '(none linked)'}
AI REVIEW HISTORY:
${input.reviews.map((r) => `- round ${r.round} [${r.verdict}]: ${r.summary}`).join('\n') || '(none)'}
OPEN FINDINGS:
${input.openFindings.map((f) => `- [${f.severity}/${f.category}] ${f.title}`).join('\n') || '(none)'}`,
  });
  return { data: object, usage: toUsage(usage) };
}
