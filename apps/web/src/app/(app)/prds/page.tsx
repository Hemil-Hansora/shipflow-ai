'use client';

import { Card, CardContent } from '@shipflow/ui';
import Link from 'next/link';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function PrdsPage() {
  const prds = api.prd.list.useQuery();

  return (
    <div>
      <PageHeader
        title="PRDs"
        description="Generated from triaged requests, versioned on every human edit, and used as the source of truth for AI reviews."
      />
      <Card>
        <CardContent className="divide-border divide-y p-0">
          {prds.data?.length === 0 && (
            <p className="text-muted-foreground p-5 text-sm">
              No PRDs yet. Approve a feature request for build to generate one.
            </p>
          )}
          {prds.data?.map((prd) => (
            <Link
              key={prd.id}
              href={`/prds/${prd.id}`}
              className="hover:bg-muted flex flex-wrap items-center gap-3 p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{prd.title}</p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {prd.project.key} · v{prd.version} · {prd._count.acceptanceCriteria} criteria ·{' '}
                  {prd._count.tasks} tasks · updated {timeAgo(prd.updatedAt)}
                </p>
              </div>
              <StatusBadge value={prd.status} />
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
