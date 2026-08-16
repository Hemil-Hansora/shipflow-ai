'use client';

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Textarea } from '@shipflow/ui';
import { Bot, RefreshCw, User } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { humanize, timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

const LIVE_STATUSES = new Set(['NEW', 'TRIAGING', 'PRD_DRAFTING']);

export default function RequestDetailPage() {
  const params = useParams<{ id: string }>();
  const [reply, setReply] = useState('');

  const request = api.request.byId.useQuery(
    { id: params.id },
    {
      refetchInterval: (query) =>
        LIVE_STATUSES.has(query.state.data?.status ?? '') ? 3_000 : false,
    },
  );
  const invalidate = () => request.refetch();

  const sendReply = api.request.reply.useMutation({
    onSuccess: () => {
      setReply('');
      toast.success('Answer sent — re-triaging with the new context.');
      void invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  const retriage = api.request.retriage.useMutation({
    onSuccess: () => {
      toast.success('Re-triage queued.');
      void invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  const decide = api.request.decide.useMutation({
    onSuccess: (result) => {
      toast.success(result.status === 'DECLINED' ? 'Request declined.' : 'PRD generation queued.');
      void invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const data = request.data;
  if (!data) {
    return <p className="text-muted-foreground text-sm">Loading request…</p>;
  }

  return (
    <div>
      <PageHeader
        title={data.title}
        description={`${data.project.key} · ${humanize(data.source)} · ${data.requesterName ?? 'internal'} · ${timeAgo(data.createdAt)}`}
        actions={
          <>
            <Button
              variant="outline"
              disabled={retriage.isPending}
              onClick={() => retriage.mutate({ requestId: data.id })}
            >
              <RefreshCw className="size-4" /> Re-triage
            </Button>
            {data.prd ? (
              <Button asChild>
                <Link href={`/prds/${data.prd.id}`}>Open PRD</Link>
              </Button>
            ) : (
              <Button
                disabled={decide.isPending}
                onClick={() => decide.mutate({ requestId: data.id, decision: 'BUILD' })}
              >
                Generate PRD
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Agent assessment</CardTitle>
              <div className="flex items-center gap-2">
                <StatusBadge value={data.status} />
                {data.recommendation && <StatusBadge value={data.recommendation} />}
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {data.problemSummary ? (
                <p>{data.problemSummary}</p>
              ) : (
                <p className="text-muted-foreground">The agent has not produced a summary yet.</p>
              )}
              {data.recommendationWhy && (
                <div className="bg-muted text-muted-foreground rounded-lg p-3">
                  {data.recommendationWhy}
                </div>
              )}
              {data.impactedPersonas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {data.impactedPersonas.map((persona) => (
                    <Badge key={persona} variant="outline">
                      {persona}
                    </Badge>
                  ))}
                </div>
              )}
              {typeof data.confidence === 'number' && (
                <p className="text-muted-foreground text-xs">
                  Confidence {Math.round(data.confidence * 100)}%
                </p>
              )}
              <div className="border-border rounded-lg border p-3">
                <p className="text-muted-foreground mb-1 text-xs font-medium uppercase">
                  Raw request
                </p>
                <p className="whitespace-pre-wrap text-sm">{data.rawContent}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Clarification thread</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.clarifications.length === 0 && (
                <p className="text-muted-foreground text-sm">No questions yet.</p>
              )}
              {data.clarifications.map((message) => (
                <div key={message.id} className="flex gap-3">
                  <div className="mt-0.5">
                    {message.role === 'AGENT' ? (
                      <Bot className="text-primary size-4" />
                    ) : (
                      <User className="text-muted-foreground size-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm">{message.content}</p>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {message.role === 'AGENT'
                        ? 'ShipFlow agent'
                        : (message.author?.name ?? 'Team')}{' '}
                      · {timeAgo(message.createdAt)}
                    </p>
                    {message.reason && (
                      <p className="text-muted-foreground mt-1 text-xs italic">{message.reason}</p>
                    )}
                  </div>
                </div>
              ))}

              <form
                className="space-y-2 pt-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  sendReply.mutate({ requestId: data.id, content: reply });
                }}
              >
                <Textarea
                  required
                  minLength={2}
                  placeholder="Answer the agent's question or add context…"
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                />
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={sendReply.isPending}>
                    Send answer
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={decide.isPending}
                    onClick={() =>
                      decide.mutate({
                        requestId: data.id,
                        decision: 'DECLINE',
                        note: reply || undefined,
                      })
                    }
                  >
                    Decline request
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Existing functionality & duplicates</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.duplicates.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  No overlapping requests or shipped capabilities found.
                </p>
              )}
              {data.duplicates.map((duplicate) => (
                <div key={duplicate.id} className="border-border rounded-lg border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline">{humanize(duplicate.kind)}</Badge>
                    <span className="truncate text-xs font-medium">{duplicate.title}</span>
                    <span className="text-muted-foreground text-xs">
                      {Math.round(duplicate.similarity * 100)}% match
                    </span>
                  </div>
                  <p className="mt-2">{duplicate.explanation}</p>
                  {duplicate.reference && (
                    <p className="text-muted-foreground mt-1 text-xs">{duplicate.reference}</p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {data.prd && (
            <Card>
              <CardHeader>
                <CardTitle>PRD</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge value={data.prd.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Acceptance criteria</span>
                  <span>{data.prd.acceptanceCriteria.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tasks</span>
                  <span>{data.prd._count.tasks}</span>
                </div>
                <Button className="w-full" variant="outline" asChild>
                  <Link href={`/prds/${data.prd.id}`}>Open PRD editor</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Workflow runs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.workflowRuns.length === 0 && (
                <p className="text-muted-foreground text-sm">No runs yet.</p>
              )}
              {data.workflowRuns.map((run) => (
                <div key={run.id} className="border-border rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{humanize(run.kind)}</p>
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
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
