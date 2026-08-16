'use client';

import { Badge, Card, CardContent } from '@shipflow/ui';
import Link from 'next/link';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function ReleasesPage() {
  const releases = api.release.list.useQuery();

  return (
    <div>
      <PageHeader
        title="Releases"
        description="Readiness is scored automatically; a human reviewer makes the final ship decision."
      />
      <Card>
        <CardContent className="divide-border divide-y p-0">
          {releases.data?.length === 0 && (
            <p className="text-muted-foreground p-5 text-sm">
              No releases yet. Prepare one from a reviewed pull request.
            </p>
          )}
          {releases.data?.map((release) => (
            <Link
              key={release.id}
              href={`/releases/${release.id}`}
              className="hover:bg-muted flex flex-wrap items-center gap-3 p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{release.prd.title}</p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {release.pullRequest ? `PR #${release.pullRequest.number} · ` : ''}
                  {release._count.approvals} approval(s) ·{' '}
                  {release.shippedAt
                    ? `shipped ${timeAgo(release.shippedAt)}`
                    : `created ${timeAgo(release.createdAt)}`}
                </p>
              </div>
              {typeof release.readinessScore === 'number' && (
                <Badge variant="outline">{release.readinessScore}/100 ready</Badge>
              )}
              <StatusBadge value={release.status} />
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
