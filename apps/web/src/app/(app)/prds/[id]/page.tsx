'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Separator,
  Textarea,
} from '@shipflow/ui';
import { CheckCircle2, ListChecks, RefreshCw, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ListEditor } from '~/components/list-editor';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

type Draft = {
  title: string;
  problemStatement: string;
  goals: string[];
  nonGoals: string[];
  successMetrics: string[];
  edgeCases: string[];
  openQuestions: string[];
};

export default function PrdEditorPage() {
  const params = useParams<{ id: string }>();
  const prd = api.prd.byId.useQuery({ id: params.id });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [changeNote, setChangeNote] = useState('');

  useEffect(() => {
    if (prd.data && !draft) {
      setDraft({
        title: prd.data.title,
        problemStatement: prd.data.problemStatement,
        goals: prd.data.goals,
        nonGoals: prd.data.nonGoals,
        successMetrics: prd.data.successMetrics,
        edgeCases: prd.data.edgeCases,
        openQuestions: prd.data.openQuestions,
      });
    }
  }, [prd.data, draft]);

  const save = api.prd.update.useMutation({
    onSuccess: (result) => {
      toast.success(`Saved as version ${result.version}.`);
      setChangeNote('');
      void prd.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const approve = api.prd.approve.useMutation({
    onSuccess: () => void prd.refetch(),
    onError: (error) => toast.error(error.message),
  });
  const generateTasks = api.prd.generateTasks.useMutation({
    onSuccess: () => toast.success('Task generation queued.'),
    onError: (error) => toast.error(error.message),
  });
  const regenerate = api.prd.regenerate.useMutation({
    onSuccess: () => toast.success('PRD regeneration queued.'),
    onError: (error) => toast.error(error.message),
  });

  const data = prd.data;
  if (!data || !draft) return <p className="text-muted-foreground text-sm">Loading PRD…</p>;

  return (
    <div>
      <PageHeader
        title={data.title}
        description={`${data.project.key} · version ${data.version} · ${data._count.tasks} tasks`}
        actions={
          <>
            <Button
              variant="outline"
              disabled={regenerate.isPending}
              onClick={() => regenerate.mutate({ requestId: data.request.id })}
            >
              <RefreshCw className="size-4" /> Regenerate
            </Button>
            {data.status === 'APPROVED' ? (
              <Button
                disabled={generateTasks.isPending}
                onClick={() => generateTasks.mutate({ prdId: data.id })}
              >
                <ListChecks className="size-4" /> Generate tasks
              </Button>
            ) : (
              <Button
                disabled={approve.isPending}
                onClick={() => approve.mutate({ id: data.id, approved: true })}
              >
                <CheckCircle2 className="size-4" /> Approve PRD
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Requirements</CardTitle>
              <StatusBadge value={data.status} />
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="problem">Problem statement</Label>
                <Textarea
                  id="problem"
                  className="min-h-28"
                  value={draft.problemStatement}
                  onChange={(event) => setDraft({ ...draft, problemStatement: event.target.value })}
                />
              </div>
              <Separator />
              <ListEditor
                label="Goals"
                values={draft.goals}
                onChange={(goals) => setDraft({ ...draft, goals })}
              />
              <ListEditor
                label="Non-goals"
                values={draft.nonGoals}
                onChange={(nonGoals) => setDraft({ ...draft, nonGoals })}
              />
              <ListEditor
                label="Success metrics"
                values={draft.successMetrics}
                onChange={(successMetrics) => setDraft({ ...draft, successMetrics })}
              />
              <ListEditor
                label="Edge cases"
                values={draft.edgeCases}
                onChange={(edgeCases) => setDraft({ ...draft, edgeCases })}
              />
              <ListEditor
                label="Open questions"
                values={draft.openQuestions}
                onChange={(openQuestions) => setDraft({ ...draft, openQuestions })}
              />
              <Separator />
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 space-y-2">
                  <Label htmlFor="note">Change note</Label>
                  <Input
                    id="note"
                    placeholder="Why did this version change?"
                    value={changeNote}
                    onChange={(event) => setChangeNote(event.target.value)}
                  />
                </div>
                <Button
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate({
                      id: data.id,
                      ...draft,
                      goals: draft.goals.filter(Boolean),
                      nonGoals: draft.nonGoals.filter(Boolean),
                      successMetrics: draft.successMetrics.filter(Boolean),
                      edgeCases: draft.edgeCases.filter(Boolean),
                      openQuestions: draft.openQuestions.filter(Boolean),
                      changeNote: changeNote || undefined,
                    })
                  }
                >
                  Save new version
                </Button>
                <Button
                  variant="outline"
                  disabled={approve.isPending}
                  onClick={() => approve.mutate({ id: data.id, approved: false })}
                >
                  <XCircle className="size-4" /> Reject
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>User stories</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.userStories.map((story) => (
                <div key={story.id} className="border-border rounded-lg border p-3 text-sm">
                  <div className="mb-1 flex items-center gap-2">
                    <Badge variant="outline">{story.priority}</Badge>
                    <span className="font-medium">{story.persona}</span>
                  </div>
                  <p>
                    wants <strong>{story.want}</strong> so that {story.soThat}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Acceptance criteria</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.acceptanceCriteria.map((criterion) => (
                <div
                  key={criterion.id}
                  className="border-border flex gap-3 rounded-lg border p-3 text-sm"
                >
                  <Badge variant="secondary">{criterion.key}</Badge>
                  <p>{criterion.statement}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Source request</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="font-medium">{data.request.title}</p>
              <StatusBadge value={data.request.status} />
              <Button variant="outline" className="w-full" asChild>
                <Link href={`/requests/${data.request.id}`}>Open request</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Version history</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {data.versions.length === 0 && (
                <p className="text-muted-foreground">No manual revisions yet.</p>
              )}
              {data.versions.map((version) => (
                <div key={version.version} className="border-border rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">v{version.version}</span>
                    <span className="text-muted-foreground text-xs">
                      {timeAgo(version.createdAt)}
                    </span>
                  </div>
                  {version.changeNote && (
                    <p className="text-muted-foreground mt-1 text-xs">{version.changeNote}</p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Next step</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground space-y-2 text-sm">
              <p>
                Approve the PRD, generate tasks, then have the team approve them on the board before
                development starts.
              </p>
              <Button variant="outline" className="w-full" asChild>
                <Link href="/board">Open task board</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
