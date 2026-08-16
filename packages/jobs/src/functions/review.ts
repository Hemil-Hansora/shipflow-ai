import { createHash } from 'node:crypto';
import { reviewPullRequest } from '@shipflow/ai';
import { assertCanUseCredits, recordUsage } from '@shipflow/billing';
import { db } from '@shipflow/db';
import {
  fetchPullRequest,
  fetchPullRequestFiles,
  installationClient,
  postReview,
} from '@shipflow/github';
import { events, inngest } from '../client';
import { projectRepoContext } from '../context';
import { errorMessage, finishRun, startRun, tracker } from '../tracking';

const TASK_KEY_PATTERN = /\b([A-Z][A-Z0-9]{1,9}-\d+)\b/g;

function fingerprint(input: { category: string; title: string; filePath: string | null }): string {
  return createHash('sha256')
    .update(`${input.category}|${input.title.toLowerCase()}|${input.filePath ?? ''}`)
    .digest('hex')
    .slice(0, 32);
}

/** Ingests a pull request from GitHub webhook data and kicks off the AI review. */
export const ingestPullRequest = inngest.createFunction(
  {
    id: 'ingest-pull-request',
    name: 'Ingest pull request',
    retries: 3,
    triggers: [events.pullRequestReceived],
  },
  async ({ event, step }) => {
    const { organizationId, repositoryId, number, action } = event.data;
    const runId = await startRun({
      organizationId,
      kind: 'PR_INGESTION',
      eventId: event.id,
      entityLabel: `Ingesting pull request #${number}`,
    });
    const tracked = tracker(step, runId);

    try {
      const pullRequestId = await tracked('sync-pull-request', async () => {
        const repository = await db.repository.findUniqueOrThrow({
          where: { id: repositoryId },
          select: {
            owner: true,
            name: true,
            projectId: true,
            installation: { select: { installationId: true } },
          },
        });
        const octokit = await installationClient(repository.installation.installationId);
        const identity = { owner: repository.owner, repo: repository.name };
        const snapshot = await fetchPullRequest(octokit, identity, number);
        const files = await fetchPullRequestFiles(octokit, identity, number);

        const referencedKeys = [
          ...new Set(
            `${snapshot.title} ${snapshot.body ?? ''} ${snapshot.headRef}`.match(
              TASK_KEY_PATTERN,
            ) ?? [],
          ),
        ];
        const tasks = referencedKeys.length
          ? await db.task.findMany({
              where: { organizationId, taskKey: { in: referencedKeys } },
              select: { id: true, prdId: true },
            })
          : [];
        const prdId = tasks.find((task) => task.prdId)?.prdId ?? null;

        const saved = await db.pullRequest.upsert({
          where: { repositoryId_number: { repositoryId, number } },
          create: {
            organizationId,
            repositoryId,
            projectId: repository.projectId,
            prdId,
            number,
            title: snapshot.title,
            body: snapshot.body,
            authorLogin: snapshot.authorLogin,
            headSha: snapshot.headSha,
            headRef: snapshot.headRef,
            baseRef: snapshot.baseRef,
            htmlUrl: snapshot.htmlUrl,
            state: snapshot.state,
            draft: snapshot.draft,
            additions: snapshot.additions,
            deletions: snapshot.deletions,
            changedFiles: snapshot.changedFiles,
            mergedAt: snapshot.mergedAt,
          },
          update: {
            title: snapshot.title,
            body: snapshot.body,
            headSha: snapshot.headSha,
            state: snapshot.state,
            draft: snapshot.draft,
            additions: snapshot.additions,
            deletions: snapshot.deletions,
            changedFiles: snapshot.changedFiles,
            mergedAt: snapshot.mergedAt,
            ...(prdId ? { prdId } : {}),
          },
          select: { id: true },
        });

        await db.prFileChange.deleteMany({
          where: { pullRequestId: saved.id, headSha: { not: snapshot.headSha } },
        });
        await db.prFileChange.createMany({
          data: files.map((file) => ({
            pullRequestId: saved.id,
            headSha: snapshot.headSha,
            path: file.path,
            status: file.status,
            additions: file.additions,
            deletions: file.deletions,
            patch: file.patch,
          })),
          skipDuplicates: true,
        });

        if (tasks.length) {
          await db.pullRequestTask.createMany({
            data: tasks.map((task) => ({ pullRequestId: saved.id, taskId: task.id })),
            skipDuplicates: true,
          });
          await db.task.updateMany({
            where: {
              id: { in: tasks.map((task) => task.id) },
              status: { in: ['TODO', 'IN_PROGRESS'] },
            },
            data: { status: 'IN_REVIEW' },
          });
        }

        if (snapshot.state === 'MERGED') {
          await db.task.updateMany({
            where: { pullRequests: { some: { pullRequestId: saved.id } } },
            data: { status: 'DONE' },
          });
        }

        return saved.id;
      });

      const shouldReview = [
        'opened',
        'reopened',
        'synchronize',
        'ready_for_review',
        'manual',
      ].includes(action);
      if (shouldReview) {
        await step.sendEvent(
          'run-review',
          events.reviewRun.create({
            organizationId,
            pullRequestId,
            trigger: action === 'synchronize' ? 'SYNCHRONIZED' : 'OPENED',
          }),
        );
      }

      await finishRun(runId, 'COMPLETED');
      return { pullRequestId, reviewQueued: shouldReview };
    } catch (error) {
      await finishRun(runId, 'FAILED', errorMessage(error));
      throw error;
    }
  },
);

export const runAiReview = inngest.createFunction(
  {
    id: 'run-ai-review',
    name: 'AI review pull request',
    retries: 2,
    concurrency: [{ key: 'event.data.pullRequestId', limit: 1 }],
    triggers: [events.reviewRun],
  },
  async ({ event, step }) => {
    const { organizationId, pullRequestId, trigger } = event.data;
    const runId = await startRun({
      organizationId,
      kind: 'AI_REVIEW',
      eventId: event.id,
      pullRequestId,
      entityLabel: 'AI review',
    });
    const tracked = tracker(step, runId);

    try {
      const context = await tracked('load-pull-request', async () => {
        await assertCanUseCredits(organizationId, 'AI_REVIEW');
        const pr = await db.pullRequest.findUniqueOrThrow({
          where: { id: pullRequestId },
          select: {
            number: true,
            title: true,
            body: true,
            headSha: true,
            projectId: true,
            repository: {
              select: {
                fullName: true,
                owner: true,
                name: true,
                installation: { select: { installationId: true } },
              },
            },
            prd: {
              select: {
                id: true,
                title: true,
                problemStatement: true,
                goals: true,
                nonGoals: true,
                edgeCases: true,
                acceptanceCriteria: { select: { id: true, key: true, statement: true } },
              },
            },
            tasks: { select: { task: { select: { title: true, description: true } } } },
            files: {
              select: { path: true, status: true, additions: true, deletions: true, patch: true },
            },
            reviews: {
              orderBy: { round: 'desc' },
              take: 1,
              select: {
                round: true,
                findings: {
                  select: { title: true, severity: true, status: true, fingerprint: true },
                },
              },
            },
          },
        });
        await db.pullRequest.update({
          where: { id: pullRequestId },
          data: { reviewState: 'REVIEWING' },
        });
        return {
          pr,
          repoContext: pr.projectId ? await projectRepoContext(pr.projectId) : null,
        };
      });

      const previousRound = context.pr.reviews[0]?.round ?? 0;
      const previousFindings = context.pr.reviews[0]?.findings ?? [];

      const review = await tracked('review-diff', async () => {
        const { data, usage } = await reviewPullRequest({
          pr: {
            number: context.pr.number,
            title: context.pr.title,
            body: context.pr.body,
            repo: context.pr.repository.fullName,
          },
          prd: context.pr.prd
            ? {
                title: context.pr.prd.title,
                problemStatement: context.pr.prd.problemStatement,
                goals: context.pr.prd.goals,
                nonGoals: context.pr.prd.nonGoals,
                edgeCases: context.pr.prd.edgeCases,
                acceptanceCriteria: context.pr.prd.acceptanceCriteria.map((c) => ({
                  key: c.key,
                  statement: c.statement,
                })),
              }
            : null,
          tasks: context.pr.tasks.map((link) => link.task),
          files: context.pr.files,
          previousFindings: previousFindings.map((finding) => ({
            title: finding.title,
            severity: finding.severity,
            status: finding.status,
          })),
          repoContext: context.repoContext,
        });
        await recordUsage(organizationId, 'AI_REVIEW', { pullRequestId, model: usage.model });
        return { data, usage };
      });

      const persisted = await tracked('persist-findings', async () => {
        const criteriaByKey = new Map(
          (context.pr.prd?.acceptanceCriteria ?? []).map((c) => [c.key, c.id]),
        );
        const round = previousRound + 1;
        const blocking = review.data.findings.filter((f) => f.severity === 'BLOCKING').length;

        const saved = await db.aiReview.create({
          data: {
            organizationId,
            pullRequestId,
            round,
            headSha: context.pr.headSha,
            verdict: review.data.verdict,
            summary: review.data.summary,
            requirementsCoverage: review.data.requirementsCoverage,
            model: review.usage.model,
            inputTokens: review.usage.inputTokens,
            outputTokens: review.usage.outputTokens,
            findings: {
              create: review.data.findings.map((finding) => ({
                severity: finding.severity,
                category: finding.category,
                title: finding.title,
                why: finding.why,
                suggestion: finding.suggestion,
                filePath: finding.filePath,
                line: finding.line,
                criterionId: finding.criterionKey
                  ? (criteriaByKey.get(finding.criterionKey) ?? null)
                  : null,
                fingerprint: fingerprint({
                  category: finding.category,
                  title: finding.title,
                  filePath: finding.filePath,
                }),
              })),
            },
            coverage: {
              create: review.data.criteriaCoverage
                .filter((coverage) => criteriaByKey.has(coverage.key))
                .map((coverage) => ({
                  criterionId: criteriaByKey.get(coverage.key)!,
                  covered: coverage.covered,
                  evidence: coverage.evidence,
                })),
            },
          },
          select: { id: true, round: true, findings: { select: { id: true, fingerprint: true } } },
        });

        // Findings that the model no longer reports are considered fixed by the new commits.
        const currentFingerprints = new Set(saved.findings.map((f) => f.fingerprint));
        const resolvable = previousFindings
          .filter((f) => f.status === 'OPEN' && !currentFingerprints.has(f.fingerprint))
          .map((f) => f.fingerprint);
        if (resolvable.length) {
          await db.reviewFinding.updateMany({
            where: { fingerprint: { in: resolvable }, review: { pullRequestId }, status: 'OPEN' },
            data: { status: 'RESOLVED' },
          });
        }

        await db.pullRequest.update({
          where: { id: pullRequestId },
          data: { reviewState: review.data.verdict === 'READY' ? 'READY' : 'FIX_NEEDED' },
        });

        return { reviewId: saved.id, round: saved.round, blocking };
      });

      await tracked('post-github-review', async () => {
        const findings = await db.reviewFinding.findMany({
          where: { reviewId: persisted.reviewId },
          select: {
            id: true,
            severity: true,
            category: true,
            title: true,
            why: true,
            suggestion: true,
            filePath: true,
            line: true,
          },
        });

        const octokit = await installationClient(context.pr.repository.installation.installationId);
        const identity = { owner: context.pr.repository.owner, repo: context.pr.repository.name };

        const blockingList = findings.filter((f) => f.severity === 'BLOCKING');
        const nonBlockingList = findings.filter((f) => f.severity === 'NON_BLOCKING');
        const body = [
          `## ShipFlow AI review — round ${persisted.round}`,
          `**Verdict:** ${review.data.verdict === 'READY' ? 'Ready for human approval' : 'Fix needed'}`,
          '',
          review.data.summary,
          '',
          `### Requirements coverage`,
          review.data.requirementsCoverage,
          '',
          `### Findings`,
          `- Blocking: ${blockingList.length}`,
          `- Non-blocking: ${nonBlockingList.length}`,
          ...blockingList.map(
            (f) => `\n**[BLOCKING · ${f.category}] ${f.title}**\n${f.why}\n_Fix:_ ${f.suggestion}`,
          ),
          ...nonBlockingList.map(
            (f) => `\n**[${f.category}] ${f.title}**\n${f.why}\n_Fix:_ ${f.suggestion}`,
          ),
        ].join('\n');

        const inlineComments = findings
          .filter((f): f is typeof f & { filePath: string; line: number } =>
            Boolean(f.filePath && f.line),
          )
          .slice(0, 25)
          .map((f) => ({
            path: f.filePath,
            line: f.line,
            body: `**[${f.severity} · ${f.category}] ${f.title}**\n\n${f.why}\n\n_Suggested fix:_ ${f.suggestion}`,
          }));

        const { reviewId } = await postReview(octokit, identity, {
          number: context.pr.number,
          commitId: context.pr.headSha,
          body,
          comments: inlineComments,
          requestChanges: review.data.verdict === 'FIX_NEEDED',
        });

        await db.aiReview.update({
          where: { id: persisted.reviewId },
          data: { postedToGithub: true, githubReviewId: reviewId },
        });

        return { posted: true };
      });

      await finishRun(runId, 'COMPLETED');
      return { verdict: review.data.verdict, round: persisted.round, trigger };
    } catch (error) {
      await db.pullRequest.update({
        where: { id: pullRequestId },
        data: { reviewState: 'FAILED' },
      });
      await finishRun(runId, 'FAILED', errorMessage(error));
      throw error;
    }
  },
);
