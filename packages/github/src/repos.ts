import type { Octokit } from 'octokit';

export type RepoIdentity = { owner: string; repo: string };

const INTERESTING_FILES = [
  'README.md',
  'package.json',
  'pyproject.toml',
  'go.mod',
  'Cargo.toml',
  'docker-compose.yml',
  'prisma/schema.prisma',
];

export async function listInstallationRepositories(octokit: Octokit) {
  const repos = await octokit.paginate(octokit.rest.apps.listReposAccessibleToInstallation, {
    per_page: 100,
  });
  return repos.map((r) => ({
    githubRepoId: BigInt(r.id),
    owner: r.owner.login,
    name: r.name,
    fullName: r.full_name,
    private: r.private,
    htmlUrl: r.html_url,
    defaultBranch: r.default_branch,
    language: r.language ?? null,
  }));
}

export async function fetchRepositoryContext(
  octokit: Octokit,
  { owner, repo }: RepoIdentity,
  defaultBranch: string,
): Promise<{ tree: string[]; files: { path: string; content: string }[] }> {
  const { data: branch } = await octokit.rest.repos.getBranch({
    owner,
    repo,
    branch: defaultBranch,
  });
  const { data } = await octokit.rest.git.getTree({
    owner,
    repo,
    tree_sha: branch.commit.sha,
    recursive: 'true',
  });
  const tree = (data.tree ?? [])
    .filter((node) => node.type === 'blob' && node.path)
    .map((node) => node.path as string)
    .filter((path) => !path.includes('node_modules/') && !path.startsWith('.git/'));

  const wanted = new Set<string>();
  for (const candidate of INTERESTING_FILES) {
    if (tree.includes(candidate)) wanted.add(candidate);
  }
  for (const path of tree) {
    if (wanted.size >= 12) break;
    if (/^(src|app|apps|packages|lib|server)\/.*\.(ts|tsx|js|jsx|py|go|rs)$/.test(path)) {
      wanted.add(path);
    }
  }

  const files = await Promise.all(
    [...wanted].map(async (path) => {
      const content = await fetchFileContent(octokit, { owner, repo }, path, defaultBranch);
      return content === null ? null : { path, content };
    }),
  );

  return { tree, files: files.filter((f): f is { path: string; content: string } => f !== null) };
}

export async function fetchFileContent(
  octokit: Octokit,
  { owner, repo }: RepoIdentity,
  path: string,
  ref: string,
): Promise<string | null> {
  try {
    const { data } = await octokit.rest.repos.getContent({ owner, repo, path, ref });
    if (Array.isArray(data) || data.type !== 'file' || !('content' in data)) return null;
    return Buffer.from(data.content, 'base64').toString('utf8');
  } catch {
    return null;
  }
}
