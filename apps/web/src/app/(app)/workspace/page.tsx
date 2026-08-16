'use client';

import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
} from '@shipflow/ui';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { humanize, timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function WorkspacePage() {
  const bootstrap = api.organization.bootstrap.useQuery();
  const members = api.organization.members.useQuery();
  const projects = api.organization.projects.useQuery();
  const activity = api.workflow.activity.useQuery();

  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');

  const createProject = api.organization.createProject.useMutation({
    onSuccess: (project) => {
      toast.success(`Project ${project.key} created.`);
      setName('');
      setKey('');
      setDescription('');
      void projects.refetch();
    },
    onError: (error) => toast.error(error.message),
  });

  const entitlements = bootstrap.data?.entitlements;

  return (
    <div>
      <PageHeader
        title="Workspace"
        description="Projects, members and plan limits for this tenant."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Projects</CardTitle>
              <CardDescription>
                Each project owns its own task key prefix, repositories and requests.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {projects.data?.map((project) => (
                <div
                  key={project.id}
                  className="border-border flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      <Badge variant="outline">{project.key}</Badge> {project.name}
                    </p>
                    {project.description && (
                      <p className="text-muted-foreground mt-0.5 text-xs">{project.description}</p>
                    )}
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {project._count.featureRequests} requests · {project._count.repositories} repos
                    · {project._count.tasks} tasks
                  </p>
                </div>
              ))}

              <form
                className="border-border grid gap-3 rounded-lg border border-dashed p-3 sm:grid-cols-[2fr_1fr_auto]"
                onSubmit={(event) => {
                  event.preventDefault();
                  createProject.mutate({
                    name,
                    key: key.toUpperCase(),
                    description: description || undefined,
                  });
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="project-name">New project</Label>
                  <Input
                    id="project-name"
                    required
                    minLength={2}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="project-key">Key</Label>
                  <Input
                    id="project-key"
                    required
                    pattern="[A-Za-z][A-Za-z0-9]{1,7}"
                    value={key}
                    onChange={(event) => setKey(event.target.value.toUpperCase())}
                  />
                </div>
                <div className="flex items-end">
                  <Button type="submit" disabled={createProject.isPending}>
                    Create
                  </Button>
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <Label htmlFor="project-description">Description</Label>
                  <Textarea
                    id="project-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Members</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {members.data?.map((member) => (
                <div
                  key={member.id}
                  className="border-border flex items-center gap-3 rounded-lg border p-3"
                >
                  <Avatar>
                    <AvatarFallback>
                      {(member.user.name ?? '?').slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{member.user.name}</p>
                    <p className="text-muted-foreground truncate text-xs">{member.user.email}</p>
                  </div>
                  <Badge variant="secondary">{member.role}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {entitlements && (
            <Card>
              <CardHeader>
                <CardTitle>Plan limits</CardTitle>
                <CardDescription>{entitlements.plan.name} plan</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Row
                  label="Repositories"
                  value={`${entitlements.repositoriesUsed} / ${entitlements.plan.repositoryLimit}`}
                />
                <Row
                  label="Projects"
                  value={`${entitlements.projectsUsed} / ${entitlements.plan.projectLimit}`}
                />
                <Row
                  label="Seats"
                  value={`${entitlements.seatsUsed} / ${entitlements.plan.seatLimit}`}
                />
                <Row
                  label="AI credits"
                  value={`${entitlements.creditsUsed} / ${entitlements.plan.aiCreditsPerMonth}`}
                />
                <Row
                  label="Premium workflows"
                  value={entitlements.plan.premiumWorkflows ? 'Enabled' : 'Upgrade required'}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Audit trail</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {activity.data?.length === 0 && (
                <p className="text-muted-foreground">No decisions recorded yet.</p>
              )}
              {activity.data?.map((entry) => (
                <div key={entry.id} className="border-border rounded-lg border p-3">
                  <p className="font-medium">{humanize(entry.action.replace(/\./g, ' '))}</p>
                  <p className="text-muted-foreground text-xs">
                    {entry.user?.name ?? 'System'} · {entry.entityType} · {timeAgo(entry.createdAt)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
