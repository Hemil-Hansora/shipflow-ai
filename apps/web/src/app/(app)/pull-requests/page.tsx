'use client';

import { Badge, Card, CardContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@shipflow/ui';
import Link from 'next/link';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function PullRequestsPage() {
  const pullRequests = api.pullRequest.list.useQuery();
  const history = api.pullRequest.reviewHistory.useQuery();

  return (
    <div>
      <PageHeader
        title="Pull requests"
        description="Ingested from GitHub webhooks with real changed files, then reviewed against the PRD, criteria and tasks."
      />

      <Tabs defaultValue="open">
        <TabsList>
          <TabsTrigger value="open">Pull requests</TabsTrigger>
          <TabsTrigger value="history">Review history</TabsTrigger>
        </TabsList>

        <TabsContent value="open">
          <Card>
            <CardContent className="divide-border divide-y p-0">
              {pullRequests.data?.length === 0 && (
                <p className="text-muted-foreground p-5 text-sm">
                  No pull requests yet. Connect a repository and open a PR — the webhook does the
                  rest.
                </p>
              )}
              {pullRequests.data?.map((pr) => (
                <Link
                  key={pr.id}
                  href={`/pull-requests/${pr.id}`}
                  className="hover:bg-muted flex flex-wrap items-center gap-3 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      #{pr.number} {pr.title}
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {pr.repository.fullName} · {pr.authorLogin} · +{pr.additions}/-{pr.deletions}{' '}
                      across {pr.changedFiles} file(s) · {timeAgo(pr.updatedAt)}
                    </p>
                  </div>
                  {pr.draft && <Badge variant="outline">draft</Badge>}
                  <Badge variant="secondary">{pr._count.reviews} round(s)</Badge>
                  <StatusBadge value={pr.reviewState} />
                </Link>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardContent className="divide-border divide-y p-0">
              {history.data?.length === 0 && (
                <p className="text-muted-foreground p-5 text-sm">No AI reviews yet.</p>
              )}
              {history.data?.map((review) => (
                <Link
                  key={review.id}
                  href={`/pull-requests/${review.pullRequest.id}`}
                  className="hover:bg-muted flex flex-wrap items-center gap-3 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      Round {review.round} · #{review.pullRequest.number} {review.pullRequest.title}
                    </p>
                    <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                      {review.summary}
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {review.pullRequest.repository.fullName} · {review.model} ·{' '}
                      {timeAgo(review.createdAt)}
                      {review.postedToGithub ? ' · posted to GitHub' : ''}
                    </p>
                  </div>
                  <Badge variant="secondary">{review._count.findings} finding(s)</Badge>
                  <StatusBadge value={review.verdict} />
                </Link>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
