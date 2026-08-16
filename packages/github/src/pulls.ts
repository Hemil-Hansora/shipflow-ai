import type { Octokit } from 'octokit';
import type { RepoIdentity } from './repos';

export type PullRequestSnapshot = {
  number: number;
  title: string;
  body: string | null;
  authorLogin: string;
  headSha: string;
  headRef: string;
  baseRef: string;
  htmlUrl: string;
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  draft: boolean;
  additions: number;
  deletions: number;
  changedFiles: number;
  mergedAt: Date | null;
};

export type PullRequestFile = {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string | null;
};

export async function fetchPullRequest(
  octokit: Octokit,
  { owner, repo }: RepoIdentity,
  number: number,
): Promise<PullRequestSnapshot> {
  const { data } = await octokit.rest.pulls.get({ owner, repo, pull_number: number });
  return {
    number: data.number,
    title: data.title,
    body: data.body ?? null,
    authorLogin: data.user?.login ?? 'unknown',
    headSha: data.head.sha,
    headRef: data.head.ref,
    baseRef: data.base.ref,
    htmlUrl: data.html_url,
    state: data.merged_at ? 'MERGED' : data.state === 'closed' ? 'CLOSED' : 'OPEN',
    draft: Boolean(data.draft),
    additions: data.additions,
    deletions: data.deletions,
    changedFiles: data.changed_files,
    mergedAt: data.merged_at ? new Date(data.merged_at) : null,
  };
}

export async function fetchPullRequestFiles(
  octokit: Octokit,
  { owner, repo }: RepoIdentity,
  number: number,
): Promise<PullRequestFile[]> {
  const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
    owner,
    repo,
    pull_number: number,
    per_page: 100,
  });
  return files.map((file) => ({
    path: file.filename,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    patch: file.patch ?? null,
  }));
}

export type ReviewCommentInput = {
  path: string;
  line: number;
  body: string;
};

/**
 * Posts the AI review as a single GitHub review. Line comments that GitHub rejects
 * (line not part of the diff) are folded into the review body so nothing is lost.
 */
export async function postReview(
  octokit: Octokit,
  { owner, repo }: RepoIdentity,
  input: {
    number: number;
    commitId: string;
    body: string;
    comments: ReviewCommentInput[];
    requestChanges: boolean;
  },
): Promise<{ reviewId: bigint | null; droppedComments: ReviewCommentInput[] }> {
  const event = input.requestChanges ? 'REQUEST_CHANGES' : 'COMMENT';
  try {
    const { data } = await octokit.rest.pulls.createReview({
      owner,
      repo,
      pull_number: input.number,
      commit_id: input.commitId,
      body: input.body,
      event,
      comments: input.comments.map((c) => ({ path: c.path, line: c.line, body: c.body })),
    });
    return { reviewId: BigInt(data.id), droppedComments: [] };
  } catch {
    // Retry without inline comments, appending them to the body instead.
    const appendix = input.comments
      .map((c) => `\n\n**${c.path}${c.line ? `:${c.line}` : ''}**\n${c.body}`)
      .join('');
    const { data } = await octokit.rest.pulls.createReview({
      owner,
      repo,
      pull_number: input.number,
      commit_id: input.commitId,
      body: `${input.body}${appendix}`,
      event,
    });
    return { reviewId: BigInt(data.id), droppedComments: input.comments };
  }
}
