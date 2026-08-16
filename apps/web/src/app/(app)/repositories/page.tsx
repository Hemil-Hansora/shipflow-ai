'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shipflow/ui';
import { Github, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function RepositoriesPage() {
  const status = api.repository.integrationStatus.useQuery();
  const repositories = api.repository.list.useQuery();
  const projects = api.organization.projects.useQuery();

  const [installationId, setInstallationId] = useState('');
  const [projectId, setProjectId] = useState('');

  const activeInstallationId = installationId || status.data?.installations[0]?.id || '';
  const activeProjectId = projectId || projects.data?.[0]?.id || '';

  const available = api.repository.available.useQuery(
    { installationId: activeInstallationId },
    { enabled: Boolean(activeInstallationId) },
  );

  const connect = api.repository.connect.useMutation({
    onSuccess: (repository) => {
      toast.success(`${repository.fullName} connected — analysis queued.`);
      void repositories.refetch();
      void available.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const analyze = api.repository.analyze.useMutation({
    onSuccess: () => {
      toast.success('Repository analysis queued.');
      void repositories.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const disconnect = api.repository.disconnect.useMutation({
    onSuccess: () => {
      toast.success('Repository disconnected.');
      void repositories.refetch();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div>
      <PageHeader
        title="GitHub repositories"
        description="ShipFlow reads pull requests, changed files and patches through a GitHub App installation."
        actions={
          status.data?.installUrl && (
            <Button asChild>
              <a href={status.data.installUrl}>
                <Github className="size-4" /> Install GitHub App
              </a>
            </Button>
          )
        }
      />

      {status.data && !status.data.configured && (
        <Card className="border-warning/50 mb-4">
          <CardContent className="p-5 text-sm">
            The GitHub App is not configured on this deployment. Set <code>GITHUB_APP_ID</code>,{' '}
            <code>GITHUB_APP_PRIVATE_KEY</code>, <code>GITHUB_APP_SLUG</code> and{' '}
            <code>GITHUB_WEBHOOK_SECRET</code> to enable repository connections and webhooks.
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {repositories.data?.length === 0 && (
            <Card>
              <CardContent className="text-muted-foreground p-5 text-sm">
                No repositories connected yet.
              </CardContent>
            </Card>
          )}
          {repositories.data?.map((repository) => (
            <Card key={repository.id}>
              <CardHeader className="flex-row items-start justify-between">
                <div>
                  <CardTitle>
                    <a
                      href={repository.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {repository.fullName}
                    </a>
                  </CardTitle>
                  <CardDescription>
                    {repository.project?.key ?? 'unassigned'} · {repository.defaultBranch} ·{' '}
                    {repository.private ? 'private' : 'public'} · {repository._count.pullRequests}{' '}
                    pull request(s)
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={repository.analysisStatus} />
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Re-analyze"
                    onClick={() => analyze.mutate({ repositoryId: repository.id })}
                  >
                    <RefreshCw className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Disconnect"
                    onClick={() => disconnect.mutate({ repositoryId: repository.id })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {repository.analysisSummary ? (
                  <p className="text-muted-foreground">{repository.analysisSummary}</p>
                ) : (
                  <p className="text-muted-foreground">
                    Waiting for the analysis workflow to summarise this codebase.
                  </p>
                )}
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  {repository.primaryLanguage && (
                    <Badge variant="outline">{repository.primaryLanguage}</Badge>
                  )}
                  <span>{repository._count.fileSummaries} file summaries</span>
                  {repository.analyzedAt && <span>analysed {timeAgo(repository.analyzedAt)}</span>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Connect a repository</CardTitle>
            <CardDescription>
              Repositories come from your GitHub App installations — nothing is hardcoded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {status.data?.installations.length === 0 && (
              <p className="text-muted-foreground text-sm">
                Install the GitHub App to list repositories.
              </p>
            )}

            {(status.data?.installations.length ?? 0) > 0 && (
              <>
                <Select value={activeInstallationId} onValueChange={setInstallationId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Installation" />
                  </SelectTrigger>
                  <SelectContent>
                    {status.data?.installations.map((installation) => (
                      <SelectItem key={installation.id} value={installation.id}>
                        {installation.accountLogin}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={activeProjectId} onValueChange={setProjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Project" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.data?.map((project) => (
                      <SelectItem key={project.id} value={project.id}>
                        {project.key} — {project.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {available.isLoading && (
                  <p className="text-muted-foreground text-sm">Loading repositories…</p>
                )}
                {available.error && (
                  <p className="text-destructive text-sm">{available.error.message}</p>
                )}
                <div className="space-y-2">
                  {available.data?.map((repository) => (
                    <div
                      key={repository.githubRepoId}
                      className="border-border flex items-center justify-between gap-2 rounded-lg border p-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{repository.fullName}</p>
                        <p className="text-muted-foreground text-xs">
                          {repository.defaultBranch} · {repository.private ? 'private' : 'public'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        disabled={connect.isPending || !activeProjectId}
                        onClick={() =>
                          connect.mutate({
                            installationId: activeInstallationId,
                            projectId: activeProjectId,
                            githubRepoId: repository.githubRepoId,
                            owner: repository.owner,
                            name: repository.name,
                            fullName: repository.fullName,
                            defaultBranch: repository.defaultBranch,
                            private: repository.private,
                            htmlUrl: repository.htmlUrl,
                          })
                        }
                      >
                        Connect
                      </Button>
                    </div>
                  ))}
                  {available.data?.length === 0 && (
                    <p className="text-muted-foreground text-sm">
                      All installed repositories are already connected.
                    </p>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
