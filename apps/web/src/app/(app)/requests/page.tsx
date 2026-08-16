'use client';

import { Badge, Button, Card, CardContent } from '@shipflow/ui';
import Link from 'next/link';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { humanize, timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function RequestsPage() {
  const requests = api.request.list.useQuery();

  return (
    <div>
      <PageHeader
        title="Feature requests"
        description="Intake from email, support tickets, customer calls, API or manual entry — triaged by the product agent."
        actions={
          <Button asChild>
            <Link href="/requests/new">New request</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="divide-border divide-y p-0">
          {requests.isLoading && <p className="text-muted-foreground p-5 text-sm">Loading…</p>}
          {requests.data?.length === 0 && (
            <p className="text-muted-foreground p-5 text-sm">
              Nothing in the inbox yet. Submit a request and the agent will triage it.
            </p>
          )}
          {requests.data?.map((request) => (
            <Link
              key={request.id}
              href={`/requests/${request.id}`}
              className="hover:bg-muted flex flex-wrap items-center gap-3 p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{request.title}</p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {request.project.key} · {humanize(request.source)} ·{' '}
                  {request.requesterName ?? 'internal'} · {timeAgo(request.createdAt)}
                </p>
              </div>
              {request._count.duplicates > 0 && (
                <Badge variant="outline">{request._count.duplicates} similar</Badge>
              )}
              {request.recommendation && <StatusBadge value={request.recommendation} />}
              <StatusBadge value={request.status} />
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
