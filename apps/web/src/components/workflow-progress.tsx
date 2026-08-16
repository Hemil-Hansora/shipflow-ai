'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@shipflow/ui';
import { CheckCircle2, CircleDashed, Loader2, XCircle } from 'lucide-react';
import { humanize, timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

const ICONS = {
  COMPLETED: CheckCircle2,
  RUNNING: Loader2,
  FAILED: XCircle,
  CANCELLED: XCircle,
  QUEUED: CircleDashed,
} as const;

/** Live Inngest workflow progress, polled while any run is still executing. */
export function WorkflowProgress({ limit = 8 }: { limit?: number }) {
  const runs = api.workflow.recent.useQuery(
    { limit },
    {
      refetchInterval: (query) =>
        query.state.data?.some((run) => run.status === 'RUNNING' || run.status === 'QUEUED')
          ? 3_000
          : false,
    },
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Workflow activity</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {runs.data?.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No workflows have run yet. Submit a feature request to start the pipeline.
          </p>
        )}
        {runs.data?.map((run) => (
          <div key={run.id} className="border-border rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{humanize(run.kind)}</p>
              <span className="text-muted-foreground text-xs">{timeAgo(run.startedAt)}</span>
            </div>
            {run.entityLabel && (
              <p className="text-muted-foreground mt-0.5 truncate text-xs">{run.entityLabel}</p>
            )}
            {run.error && <p className="text-destructive mt-1 text-xs">{run.error}</p>}
            <ul className="mt-2 space-y-1">
              {run.steps.map((step) => {
                const Icon = ICONS[step.status];
                return (
                  <li key={step.id} className="flex items-center gap-2 text-xs">
                    <Icon
                      className={
                        step.status === 'RUNNING'
                          ? 'text-warning size-3.5 animate-spin'
                          : step.status === 'COMPLETED'
                            ? 'text-success size-3.5'
                            : step.status === 'FAILED'
                              ? 'text-destructive size-3.5'
                              : 'text-muted-foreground size-3.5'
                      }
                    />
                    <span className="text-muted-foreground">{humanize(step.name)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
