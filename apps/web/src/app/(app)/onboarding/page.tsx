'use client';

import {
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
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { organization } from '~/lib/auth-client';
import { api } from '~/trpc/client';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);
}

export default function OnboardingPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [description, setDescription] = useState('');
  const [pending, setPending] = useState(false);
  const createProject = api.organization.createProject.useMutation();

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      const created = await organization.create({ name: workspace, slug: slugify(workspace) });
      if (created.error)
        throw new Error(created.error.message ?? 'Could not create the workspace.');
      if (created.data) {
        await organization.setActive({ organizationId: created.data.id });
      }
      await createProject.mutateAsync({
        name: projectName,
        key: projectKey.toUpperCase(),
        description: description || undefined,
      });
      router.push('/dashboard');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Create your workspace</CardTitle>
          <CardDescription>
            A workspace owns its own projects, repositories, requests, PRDs, tasks and billing.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            <div className="space-y-2">
              <Label htmlFor="workspace">Workspace name</Label>
              <Input
                id="workspace"
                required
                minLength={2}
                placeholder="Acme Product Team"
                value={workspace}
                onChange={(event) => setWorkspace(event.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
              <div className="space-y-2">
                <Label htmlFor="project">First project</Label>
                <Input
                  id="project"
                  required
                  minLength={2}
                  placeholder="Checkout"
                  value={projectName}
                  onChange={(event) => setProjectName(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="key">Task key</Label>
                <Input
                  id="key"
                  required
                  placeholder="CHK"
                  pattern="[A-Za-z][A-Za-z0-9]{1,7}"
                  value={projectKey}
                  onChange={(event) => setProjectKey(event.target.value.toUpperCase())}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">What does this project do?</Label>
              <Textarea
                id="description"
                placeholder="Context helps the AI agent judge duplicates and existing capabilities."
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? 'Creating…' : 'Create workspace'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
