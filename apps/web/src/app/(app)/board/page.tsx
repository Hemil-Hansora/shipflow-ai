'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
} from '@shipflow/ui';
import { Check, GitPullRequest, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { humanize } from '~/lib/format';
import { api } from '~/trpc/client';

const COLUMNS = ['PROPOSED', 'BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;
type Column = (typeof COLUMNS)[number];

export default function BoardPage() {
  const [projectId, setProjectId] = useState<string>('all');
  const projects = api.organization.projects.useQuery();
  const board = api.task.board.useQuery(projectId === 'all' ? undefined : { projectId });

  const move = api.task.move.useMutation({
    onSuccess: () => void board.refetch(),
    onError: (error) => toast.error(error.message),
  });
  const approve = api.task.approve.useMutation({
    onSuccess: (result) => {
      toast.success(`${result.updated} task(s) updated.`);
      void board.refetch();
    },
    onError: (error) => toast.error(error.message),
  });

  const proposed = board.data?.filter((task) => task.status === 'PROPOSED') ?? [];

  return (
    <div>
      <PageHeader
        title="Task board"
        description="Tasks generated from approved PRDs. The team approves proposed tasks before development starts."
        actions={
          <>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="All projects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All projects</SelectItem>
                {projects.data?.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.key} — {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {proposed.length > 0 && (
              <Button
                disabled={approve.isPending}
                onClick={() =>
                  approve.mutate({ taskIds: proposed.map((task) => task.id), approved: true })
                }
              >
                <Check className="size-4" /> Approve {proposed.length} proposed
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-3 overflow-x-auto lg:grid-cols-6">
        {COLUMNS.map((column) => {
          const tasks = board.data?.filter((task) => task.status === column) ?? [];
          return (
            <div key={column} className="min-w-56">
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="text-sm font-semibold">{humanize(column)}</p>
                <Badge variant="secondary">{tasks.length}</Badge>
              </div>
              <div className="space-y-2">
                {tasks.map((task) => (
                  <Card key={task.id} className={cn(column === 'PROPOSED' && 'border-dashed')}>
                    <CardContent className="space-y-2 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline">{task.taskKey}</Badge>
                        {task.estimate && (
                          <span className="text-muted-foreground text-xs">{task.estimate}</span>
                        )}
                      </div>
                      <p className="text-sm font-medium leading-snug">{task.title}</p>
                      <p className="text-muted-foreground line-clamp-3 text-xs">
                        {task.description}
                      </p>
                      {task.criteriaKeys.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {task.criteriaKeys.map((key) => (
                            <Badge key={key} variant="secondary">
                              {key}
                            </Badge>
                          ))}
                        </div>
                      )}
                      {task.pullRequests.length > 0 && (
                        <div className="space-y-1">
                          {task.pullRequests.map(({ pullRequest }) => (
                            <Link
                              key={pullRequest.id}
                              href={`/pull-requests/${pullRequest.id}`}
                              className="text-primary flex items-center gap-1 text-xs hover:underline"
                            >
                              <GitPullRequest className="size-3" /> #{pullRequest.number}{' '}
                              {humanize(pullRequest.reviewState)}
                            </Link>
                          ))}
                        </div>
                      )}
                      {column === 'PROPOSED' ? (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            className="flex-1"
                            onClick={() => approve.mutate({ taskIds: [task.id], approved: true })}
                          >
                            <Check className="size-3.5" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => approve.mutate({ taskIds: [task.id], approved: false })}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <Select
                          value={task.status}
                          onValueChange={(status) =>
                            move.mutate({
                              id: task.id,
                              status: status as Column,
                              order: task.order,
                            })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {COLUMNS.filter((option) => option !== 'PROPOSED').map((option) => (
                              <SelectItem key={option} value={option}>
                                {humanize(option)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </CardContent>
                  </Card>
                ))}
                {tasks.length === 0 && (
                  <p className="border-border text-muted-foreground rounded-lg border border-dashed p-3 text-xs">
                    Empty
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
