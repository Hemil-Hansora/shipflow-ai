'use client';

import { Badge, Card, CardContent, CardHeader, CardTitle } from '@shipflow/ui';
import { AlertTriangle, GitPullRequest, Inbox, ListChecks, Ship } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { WorkflowProgress } from '~/components/workflow-progress';
import { timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function DashboardPage() {
  const overview = api.organization.overview.useQuery();
  const requests = api.request.list.useQuery();
  const pullRequests = api.pullRequest.list.useQuery();

  const totalRequests =
    overview.data?.requestsByStatus.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const openTasks =
    overview.data?.tasksByStatus
      .filter((row) => row.status !== 'DONE' && row.status !== 'REJECTED')
      .reduce((sum, row) => sum + row.count, 0) ?? 0;
  const prsNeedingFixes =
    overview.data?.pullRequestsByReviewState.find((row) => row.reviewState === 'FIX_NEEDED')
      ?.count ?? 0;

  const cards = [
    { label: 'Feature requests', value: totalRequests, icon: Inbox, href: '/requests' },
    { label: 'Open tasks', value: openTasks, icon: ListChecks, href: '/board' },
    {
      label: 'PRs needing fixes',
      value: prsNeedingFixes,
      icon: GitPullRequest,
      href: '/pull-requests',
    },
    {
      label: 'Awaiting approval',
      value: overview.data?.releasesAwaitingApproval ?? 0,
      icon: Ship,
      href: '/releases',
    },
  ];

  return (
    <div>
      <PageHeader
        title="Delivery overview"
        description="Everything in flight across the request → PRD → tasks → review → release loop."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <Link key={card.label} href={card.href}>
            <Card className="hover:border-primary/40 transition-colors">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-muted-foreground text-sm">{card.label}</p>
                  <p className="mt-1 text-3xl font-semibold">{card.value}</p>
                </div>
                <card.icon className="text-primary size-5" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {(overview.data?.openBlockingFindings ?? 0) > 0 && (
        <Card className="border-destructive/40 mt-4">
          <CardContent className="flex items-center gap-3 p-5 text-sm">
            <AlertTriangle className="text-destructive size-5" />
            <span>
              <strong>{overview.data?.openBlockingFindings}</strong> blocking review finding(s) are
              open. Releases stay gated until they are resolved or waived.
            </span>
          </CardContent>
        </Card>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Latest feature requests</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {requests.data?.slice(0, 6).map((request) => (
              <Link
                key={request.id}
                href={`/requests/${request.id}`}
                className="border-border hover:bg-muted flex items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{request.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {request.project.key} · {timeAgo(request.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {request.recommendation && (
                    <Badge variant="outline">{request.recommendation}</Badge>
                  )}
                  <StatusBadge value={request.status} />
                </div>
              </Link>
            ))}
            {requests.data?.length === 0 && (
              <p className="text-muted-foreground text-sm">
                No requests yet —{' '}
                <Link href="/requests/new" className="text-primary hover:underline">
                  submit the first one
                </Link>
                .
              </p>
            )}
          </CardContent>
        </Card>

        <WorkflowProgress />
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Pull requests in review</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {pullRequests.data?.slice(0, 6).map((pr) => (
            <Link
              key={pr.id}
              href={`/pull-requests/${pr.id}`}
              className="border-border hover:bg-muted flex items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  #{pr.number} {pr.title}
                </p>
                <p className="text-muted-foreground text-xs">
                  {pr.repository.fullName} · {pr._count.reviews} review round(s)
                </p>
              </div>
              <StatusBadge value={pr.reviewState} />
            </Link>
          ))}
          {pullRequests.data?.length === 0 && (
            <p className="text-muted-foreground text-sm">
              Connect a repository to start tracking pull requests.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
