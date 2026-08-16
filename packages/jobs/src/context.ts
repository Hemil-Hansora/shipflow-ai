import { db } from '@shipflow/db';

export async function projectRepoContext(projectId: string): Promise<string | null> {
  const repositories = await db.repository.findMany({
    where: { projectId, analysisStatus: 'READY' },
    select: {
      fullName: true,
      primaryLanguage: true,
      analysisSummary: true,
      conventions: true,
      fileSummaries: { select: { path: true, summary: true }, take: 40 },
    },
  });
  if (repositories.length === 0) return null;
  return repositories
    .map((repo) =>
      [
        `Repository ${repo.fullName} (${repo.primaryLanguage ?? 'unknown language'})`,
        repo.analysisSummary ?? '',
        repo.conventions ? `Conventions: ${JSON.stringify(repo.conventions)}` : '',
        repo.fileSummaries.map((f) => `- ${f.path}: ${f.summary}`).join('\n'),
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
}

export async function existingCapabilities(
  projectId: string,
): Promise<{ name: string; where: string; summary: string }[]> {
  const summaries = await db.repoFileSummary.findMany({
    where: { repository: { projectId } },
    select: {
      path: true,
      summary: true,
      capabilities: true,
      repository: { select: { fullName: true } },
    },
    take: 200,
  });
  const capabilities: { name: string; where: string; summary: string }[] = [];
  for (const summary of summaries) {
    const where = `${summary.repository.fullName}:${summary.path}`;
    if (summary.capabilities.length === 0) {
      capabilities.push({ name: summary.path, where, summary: summary.summary });
      continue;
    }
    for (const capability of summary.capabilities) {
      capabilities.push({ name: capability, where, summary: summary.summary });
    }
  }
  return capabilities.slice(0, 60);
}

export async function shippedFeatureTitles(
  projectId: string,
): Promise<{ title: string; summary: string }[]> {
  const requests = await db.featureRequest.findMany({
    where: {
      projectId,
      status: { in: ['PRD_READY', 'PLANNED', 'IN_DEVELOPMENT', 'IN_REVIEW', 'SHIPPED'] },
    },
    select: { title: true, problemSummary: true, rawContent: true },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  return requests.map((r) => ({
    title: r.title,
    summary: r.problemSummary ?? r.rawContent.slice(0, 200),
  }));
}
