import { assertCanConnectRepository } from '@shipflow/billing';
import { isGithubAppConfigured } from '@shipflow/env';
import { appInstallUrl, installationClient, listInstallationRepositories } from '@shipflow/github';
import { events, inngest } from '@shipflow/jobs';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { orgProcedure, router } from '../trpc';

export const repositoryRouter = router({
  integrationStatus: orgProcedure.query(async ({ ctx }) => {
    const installations = await ctx.db.githubInstallation.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        id: true,
        installationId: true,
        accountLogin: true,
        accountType: true,
        suspended: true,
        _count: { select: { repositories: true } },
      },
    });
    return {
      configured: isGithubAppConfigured(),
      installUrl: isGithubAppConfigured() ? appInstallUrl(ctx.organizationId) : null,
      installations: installations.map((installation) => ({
        ...installation,
        installationId: installation.installationId.toString(),
      })),
    };
  }),

  list: orgProcedure.query(({ ctx }) =>
    ctx.db.repository
      .findMany({
        where: { organizationId: ctx.organizationId },
        select: {
          id: true,
          fullName: true,
          htmlUrl: true,
          private: true,
          defaultBranch: true,
          analysisStatus: true,
          analysisSummary: true,
          primaryLanguage: true,
          analyzedAt: true,
          project: { select: { id: true, name: true, key: true } },
          _count: { select: { pullRequests: true, fileSummaries: true } },
        },
        orderBy: { createdAt: 'desc' },
      })
      .then((repositories) => repositories),
  ),

  /** Repositories available on the installation that are not connected yet. */
  available: orgProcedure
    .input(z.object({ installationId: z.string() }))
    .query(async ({ ctx, input }) => {
      const installation = await ctx.db.githubInstallation.findFirst({
        where: { id: input.installationId, organizationId: ctx.organizationId },
        select: { installationId: true },
      });
      if (!installation) throw new TRPCError({ code: 'NOT_FOUND' });

      const octokit = await installationClient(installation.installationId);
      const remote = await listInstallationRepositories(octokit);
      const connected = await ctx.db.repository.findMany({
        where: { organizationId: ctx.organizationId },
        select: { githubRepoId: true },
      });
      const connectedIds = new Set(connected.map((repo) => repo.githubRepoId.toString()));
      return remote
        .filter((repo) => !connectedIds.has(repo.githubRepoId.toString()))
        .map((repo) => ({ ...repo, githubRepoId: repo.githubRepoId.toString() }));
    }),

  connect: orgProcedure
    .input(
      z.object({
        installationId: z.string(),
        projectId: z.string(),
        githubRepoId: z.string(),
        owner: z.string(),
        name: z.string(),
        fullName: z.string(),
        defaultBranch: z.string(),
        private: z.boolean(),
        htmlUrl: z.string().url(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCanConnectRepository(ctx.organizationId);
      const [installation, project] = await Promise.all([
        ctx.db.githubInstallation.findFirst({
          where: { id: input.installationId, organizationId: ctx.organizationId },
          select: { id: true },
        }),
        ctx.db.project.findFirst({
          where: { id: input.projectId, organizationId: ctx.organizationId },
          select: { id: true },
        }),
      ]);
      if (!installation || !project) throw new TRPCError({ code: 'NOT_FOUND' });

      const repository = await ctx.db.repository.create({
        data: {
          organizationId: ctx.organizationId,
          projectId: input.projectId,
          installationId: input.installationId,
          githubRepoId: BigInt(input.githubRepoId),
          owner: input.owner,
          name: input.name,
          fullName: input.fullName,
          defaultBranch: input.defaultBranch,
          private: input.private,
          htmlUrl: input.htmlUrl,
          analysisStatus: 'QUEUED',
        },
        select: { id: true, fullName: true },
      });

      await inngest.send(
        events.repoAnalyze.create({
          repositoryId: repository.id,
          organizationId: ctx.organizationId,
        }),
      );
      return repository;
    }),

  analyze: orgProcedure
    .input(z.object({ repositoryId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const repository = await ctx.db.repository.findFirst({
        where: { id: input.repositoryId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!repository) throw new TRPCError({ code: 'NOT_FOUND' });
      await ctx.db.repository.update({
        where: { id: input.repositoryId },
        data: { analysisStatus: 'QUEUED' },
      });
      await inngest.send(
        events.repoAnalyze.create({
          repositoryId: input.repositoryId,
          organizationId: ctx.organizationId,
        }),
      );
      return { queued: true };
    }),

  disconnect: orgProcedure
    .input(z.object({ repositoryId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const repository = await ctx.db.repository.findFirst({
        where: { id: input.repositoryId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!repository) throw new TRPCError({ code: 'NOT_FOUND' });
      await ctx.db.repository.delete({ where: { id: input.repositoryId } });
      return { disconnected: true };
    }),

  capabilities: orgProcedure
    .input(z.object({ repositoryId: z.string() }))
    .query(async ({ ctx, input }) => {
      const repository = await ctx.db.repository.findFirst({
        where: { id: input.repositoryId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!repository) throw new TRPCError({ code: 'NOT_FOUND' });
      return ctx.db.repoFileSummary.findMany({
        where: { repositoryId: input.repositoryId },
        select: { id: true, path: true, summary: true, capabilities: true },
        orderBy: { path: 'asc' },
      });
    }),
});
