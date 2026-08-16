'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Progress,
  Textarea,
} from '@shipflow/ui';
import { CheckCircle2, RefreshCw, Ship, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

const CHECKLIST = [
  { key: 'prdReviewed', label: 'I reviewed the PRD and acceptance criteria' },
  { key: 'tasksReviewed', label: 'I reviewed the engineering tasks' },
  { key: 'pullRequestReviewed', label: 'I reviewed the pull request changes' },
  { key: 'aiReviewHistoryReviewed', label: 'I reviewed the AI review history and findings' },
] as const;

type ChecklistKey = (typeof CHECKLIST)[number]['key'];

export default function ReleaseDetailPage() {
  const params = useParams<{ id: string }>();
  const release = api.release.byId.useQuery({ id: params.id });
  const [checklist, setChecklist] = useState<Record<ChecklistKey, boolean>>({
    prdReviewed: false,
    tasksReviewed: false,
    pullRequestReviewed: false,
    aiReviewHistoryReviewed: false,
  });
  const [note, setNote] = useState('');
  const [version, setVersion] = useState('');

  const recheck = api.release.recheck.useMutation({
    onSuccess: () => {
      toast.success('Readiness re-check queued.');
      void release.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const decide = api.release.decide.useMutation({
    onSuccess: (result) => {
      toast.success(
        result.status === 'SHIPPED' ? 'Release approved and shipped.' : 'Release rejected.',
      );
      void release.refetch();
    },
    onError: (error) => toast.error(error.message),
  });

  const data = release.data;
  if (!data) return <p className="text-muted-foreground text-sm">Loading release…</p>;

  const findings = data.pullRequest?.reviews.flatMap((round) => round.findings) ?? [];
  const openBlocking = findings.filter(
    (finding) => finding.status === 'OPEN' && finding.severity === 'BLOCKING',
  );
  const checklistComplete = CHECKLIST.every((item) => checklist[item.key]);
  const canApprove = checklistComplete && openBlocking.length === 0;

  return (
    <div>
      <PageHeader
        title={data.prd.title}
        description={`Release created ${timeAgo(data.createdAt)}${data.version ? ` · ${data.version}` : ''}`}
        actions={
          <Button
            variant="outline"
            disabled={recheck.isPending}
            onClick={() => recheck.mutate({ releaseId: data.id })}
          >
            <RefreshCw className="size-4" /> Re-check readiness
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Readiness</CardTitle>
              <StatusBadge value={data.status} />
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                <Progress value={data.readinessScore ?? 0} className="flex-1" />
                <span className="text-sm font-medium">{data.readinessScore ?? 0}/100</span>
              </div>
              {openBlocking.length > 0 ? (
                <p className="text-destructive text-sm">
                  {openBlocking.length} blocking finding(s) still open — resolve or waive them on
                  the pull request before approving.
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">No blocking findings are open.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Acceptance criteria</CardTitle>
              <CardDescription>Verified by the AI reviewer against the diff.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {data.prd.acceptanceCriteria.map((criterion) => (
                <div key={criterion.id} className="border-border flex gap-2 rounded-lg border p-3">
                  <Badge variant="secondary">{criterion.key}</Badge>
                  <p>{criterion.statement}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tasks</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {data.prd.tasks.map((task) => (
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
              <CardTitle>AI review history</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {data.pullRequest?.reviews.map((round) => (
                <div key={round.id} className="border-border rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">Round {round.round}</p>
                    <StatusBadge value={round.verdict} />
                  </div>
                  <p className="text-muted-foreground mt-1">{round.summary}</p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {round.findings.length} finding(s) · {timeAgo(round.createdAt)}
                  </p>
                </div>
              ))}
              {!data.pullRequest && (
                <p className="text-muted-foreground">
                  No pull request is linked to this release yet.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Human approval</CardTitle>
              <CardDescription>Only a human can move a feature to Shipped.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                {CHECKLIST.map((item) => (
                  <label key={item.key} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={checklist[item.key]}
                      onChange={(event) =>
                        setChecklist({ ...checklist, [item.key]: event.target.checked })
                      }
                    />
                    {item.label}
                  </label>
                ))}
              </div>
              <Input
                placeholder="Version tag (optional)"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
              />
              <Textarea
                placeholder="Approval or rejection note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  disabled={!canApprove || decide.isPending}
                  onClick={() =>
                    decide.mutate({
                      releaseId: data.id,
                      decision: 'APPROVED',
                      checklist,
                      note: note || undefined,
                      version: version || undefined,
                    })
                  }
                >
                  <Ship className="size-4" /> Approve & ship
                </Button>
                <Button
                  variant="outline"
                  disabled={decide.isPending}
                  onClick={() =>
                    decide.mutate({
                      releaseId: data.id,
                      decision: 'REJECTED',
                      checklist,
                      note: note || undefined,
                    })
                  }
                >
                  <XCircle className="size-4" /> Reject
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Approval log</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {data.approvals.length === 0 && (
                <p className="text-muted-foreground">No decisions recorded yet.</p>
              )}
              {data.approvals.map((approval) => (
                <div key={approval.id} className="border-border rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{approval.user.name}</span>
                    <StatusBadge value={approval.decision} />
                  </div>
                  {approval.note && (
                    <p className="text-muted-foreground mt-1 text-xs">{approval.note}</p>
                  )}
                  <p className="text-muted-foreground mt-1 text-xs">
                    {timeAgo(approval.createdAt)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Links</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button variant="outline" className="w-full" asChild>
                <Link href={`/prds/${data.prd.id}`}>Open PRD</Link>
              </Button>
              {data.pullRequest && (
                <>
                  <Button variant="outline" className="w-full" asChild>
                    <Link href={`/pull-requests/${data.pullRequest.id}`}>Open pull request</Link>
                  </Button>
                  <div className="text-muted-foreground flex items-center gap-2 text-xs">
                    <CheckCircle2 className="size-3.5" />
                    {data.pullRequest.repository.fullName} #{data.pullRequest.number}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
