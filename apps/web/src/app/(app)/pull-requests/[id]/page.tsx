'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@shipflow/ui';
import { Bot, CheckCircle2, ExternalLink, RefreshCw, Ship, XCircle } from 'lucide-react';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { humanize, timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function PullRequestDetailPage() {
  const params = useParams<{ id: string }>();
  const pullRequest = api.pullRequest.byId.useQuery(
    { id: params.id },
    {
      refetchInterval: (query) =>
        ['QUEUED', 'REVIEWING'].includes(query.state.data?.reviewState ?? '') ? 3_000 : false,
    },
  );

  const review = api.pullRequest.review.useMutation({
    onSuccess: () => {
      toast.success('Review queued.');
      void pullRequest.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const resync = api.pullRequest.resync.useMutation({
    onSuccess: () => {
      toast.success('Re-syncing from GitHub.');
      void pullRequest.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const updateFinding = api.pullRequest.updateFinding.useMutation({
    onSuccess: () => void pullRequest.refetch(),
    onError: (error) => toast.error(error.message),
  });
  const createRelease = api.release.create.useMutation({
    onSuccess: () => toast.success('Release readiness check queued.'),
    onError: (error) => toast.error(error.message),
  });

  const data = pullRequest.data;
  if (!data) return <p className="text-muted-foreground text-sm">Loading pull request…</p>;

  const latest = data.reviews[0];
  const openBlocking = data.reviews
    .flatMap((round) => round.findings)
    .filter((finding) => finding.status === 'OPEN' && finding.severity === 'BLOCKING').length;

  return (
    <div>
      <PageHeader
        title={`#${data.number} ${data.title}`}
        description={`${data.repository.fullName} · ${data.authorLogin} · ${data.headRef} → ${data.baseRef} · +${data.additions}/-${data.deletions}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <a href={data.htmlUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" /> View on GitHub
              </a>
            </Button>
            <Button
              variant="outline"
              disabled={resync.isPending}
              onClick={() => resync.mutate({ pullRequestId: data.id })}
            >
              <RefreshCw className="size-4" /> Re-sync
            </Button>
            <Button
              disabled={review.isPending}
              onClick={() => review.mutate({ pullRequestId: data.id })}
            >
              <Bot className="size-4" /> {data.reviews.length ? 'Re-review' : 'Run AI review'}
            </Button>
            {data.prd && (
              <Button
                variant="secondary"
                disabled={createRelease.isPending}
                onClick={() =>
                  createRelease.mutate({ prdId: data.prd!.id, pullRequestId: data.id })
                }
              >
                <Ship className="size-4" /> Prepare release
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge value={data.reviewState} />
        <Badge variant="outline">{humanize(data.state)}</Badge>
        {openBlocking > 0 && <Badge variant="destructive">{openBlocking} blocking open</Badge>}
        <span className="text-muted-foreground text-xs">updated {timeAgo(data.updatedAt)}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Tabs defaultValue="findings">
            <TabsList>
              <TabsTrigger value="findings">Findings</TabsTrigger>
              <TabsTrigger value="rounds">Review rounds</TabsTrigger>
              <TabsTrigger value="files">Changed files</TabsTrigger>
            </TabsList>

            <TabsContent value="findings" className="space-y-3">
              {!latest && (
                <Card>
                  <CardContent className="text-muted-foreground p-5 text-sm">
                    No AI review has run for this pull request yet.
                  </CardContent>
                </Card>
              )}
              {latest?.findings.length === 0 && (
                <Card>
                  <CardContent className="text-muted-foreground p-5 text-sm">
                    The latest review round found no issues.
                  </CardContent>
                </Card>
              )}
              {latest?.findings.map((finding) => (
                <Card key={finding.id}>
                  <CardHeader className="flex-row items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-sm">{finding.title}</CardTitle>
                      <CardDescription>
                        {humanize(finding.category)}
                        {finding.filePath
                          ? ` · ${finding.filePath}${finding.line ? `:${finding.line}` : ''}`
                          : ''}
                      </CardDescription>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge value={finding.severity} />
                      <StatusBadge value={finding.status} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div>
                      <p className="text-muted-foreground text-xs font-medium uppercase">Why</p>
                      <p>{finding.why}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs font-medium uppercase">
                        Suggested fix
                      </p>
                      <p>{finding.suggestion}</p>
                    </div>
                    <Separator />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={finding.status === 'RESOLVED'}
                        onClick={() =>
                          updateFinding.mutate({ findingId: finding.id, status: 'RESOLVED' })
                        }
                      >
                        <CheckCircle2 className="size-3.5" /> Mark resolved
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={finding.status === 'WAIVED'}
                        onClick={() =>
                          updateFinding.mutate({ findingId: finding.id, status: 'WAIVED' })
                        }
                      >
                        <XCircle className="size-3.5" /> Waive
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </TabsContent>

            <TabsContent value="rounds" className="space-y-3">
              {data.reviews.map((round) => (
                <Card key={round.id}>
                  <CardHeader className="flex-row items-start justify-between">
                    <div>
                      <CardTitle className="text-sm">Round {round.round}</CardTitle>
                      <CardDescription>
                        {round.model} · {round.headSha.slice(0, 7)} · {timeAgo(round.createdAt)}
                        {round.postedToGithub ? ' · posted to GitHub' : ''}
                      </CardDescription>
                    </div>
                    <StatusBadge value={round.verdict} />
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <p>{round.summary}</p>
                    {round.requirementsCoverage && (
                      <p className="text-muted-foreground">{round.requirementsCoverage}</p>
                    )}
                    {round.coverage.length > 0 && (
                      <div className="space-y-1">
                        {round.coverage.map((entry) => (
                          <div key={entry.id} className="flex items-start gap-2 text-xs">
                            {entry.covered ? (
                              <CheckCircle2 className="text-success mt-0.5 size-3.5 shrink-0" />
                            ) : (
                              <XCircle className="text-destructive mt-0.5 size-3.5 shrink-0" />
                            )}
                            <span>
                              <strong>{entry.criterion.key}</strong> {entry.criterion.statement}
                              {entry.evidence ? ` — ${entry.evidence}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-muted-foreground text-xs">
                      {round.findings.length} finding(s) · {round.inputTokens + round.outputTokens}{' '}
                      tokens · {round.durationMs} ms
                    </p>
                  </CardContent>
                </Card>
              ))}
            </TabsContent>

            <TabsContent value="files">
              <Card>
                <CardContent className="divide-border divide-y p-0">
                  {data.files.map((file) => (
                    <div key={file.id} className="flex items-center justify-between gap-3 p-3">
                      <p className="truncate font-mono text-xs">{file.path}</p>
                      <div className="flex shrink-0 items-center gap-2 text-xs">
                        <Badge variant="outline">{file.status}</Badge>
                        <span className="text-success">+{file.additions}</span>
                        <span className="text-destructive">-{file.deletions}</span>
                      </div>
                    </div>
                  ))}
                  {data.files.length === 0 && (
                    <p className="text-muted-foreground p-5 text-sm">
                      No changed files stored yet — re-sync to fetch them from GitHub.
                    </p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <div className="space-y-4">
          {data.prd && (
            <Card>
              <CardHeader>
                <CardTitle>Linked PRD</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="font-medium">{data.prd.title}</p>
                <StatusBadge value={data.prd.status} />
                <p className="text-muted-foreground text-xs">
                  {data.prd.acceptanceCriteria.length} acceptance criteria drive this review.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Linked tasks</CardTitle>
              <CardDescription>
                Matched from task keys in the title, body or branch.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {data.tasks.length === 0 && (
                <p className="text-muted-foreground">No task keys referenced.</p>
              )}
              {data.tasks.map(({ task }) => (
                <div key={task.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    <Badge variant="outline">{task.taskKey}</Badge> {task.title}
                  </span>
                  <StatusBadge value={task.status} />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Workflow runs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {data.workflowRuns.map((run) => (
                <div key={run.id} className="border-border rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{humanize(run.kind)}</p>
                    <StatusBadge value={run.status} />
                  </div>
                  <ul className="text-muted-foreground mt-2 space-y-1 text-xs">
                    {run.steps.map((step) => (
                      <li key={step.id} className="flex justify-between gap-2">
                        <span>{humanize(step.name)}</span>
                        <span>{humanize(step.status)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {data.workflowRuns.length === 0 && (
                <p className="text-muted-foreground">No runs yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
