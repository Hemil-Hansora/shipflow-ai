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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@shipflow/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { api } from '~/trpc/client';

const SOURCES = ['MANUAL', 'EMAIL', 'SUPPORT_TICKET', 'CUSTOMER_CALL', 'API'] as const;

export default function NewRequestPage() {
  const router = useRouter();
  const projects = api.organization.projects.useQuery();
  const create = api.request.create.useMutation({
    onSuccess: (request) => {
      toast.success('Request submitted — the agent is triaging it now.');
      router.push(`/requests/${request.id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  const [projectId, setProjectId] = useState('');
  const [source, setSource] = useState<(typeof SOURCES)[number]>('MANUAL');
  const [title, setTitle] = useState('');
  const [rawContent, setRawContent] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');

  const activeProjectId = projectId || projects.data?.[0]?.id || '';

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="New feature request"
        description="Paste the raw request exactly as it arrived — the agent extracts intent, asks follow-ups and checks for duplicates."
      />

      {projects.data?.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground p-5 text-sm">
            Create a project first in{' '}
            <Link href="/workspace" className="text-primary hover:underline">
              workspace settings
            </Link>
            .
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Request details</CardTitle>
            <CardDescription>Everything here becomes context for the PRD.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                create.mutate({
                  projectId: activeProjectId,
                  title,
                  rawContent,
                  source,
                  sourceRef: sourceRef || undefined,
                  requesterName: requesterName || undefined,
                  requesterEmail: requesterEmail || undefined,
                });
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Project</Label>
                  <Select value={activeProjectId} onValueChange={setProjectId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a project" />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.data?.map((project) => (
                        <SelectItem key={project.id} value={project.id}>
                          {project.key} — {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Channel</Label>
                  <Select
                    value={source}
                    onValueChange={(value) => setSource(value as (typeof SOURCES)[number])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SOURCES.map((option) => (
                        <SelectItem key={option} value={option}>
                          {option.replace(/_/g, ' ').toLowerCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  required
                  minLength={4}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Customers want bulk CSV export of invoices"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="content">Raw request</Label>
                <Textarea
                  id="content"
                  required
                  minLength={20}
                  className="min-h-40"
                  value={rawContent}
                  onChange={(event) => setRawContent(event.target.value)}
                  placeholder="Paste the email, ticket or call notes here."
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="requester">Requester</Label>
                  <Input
                    id="requester"
                    value={requesterName}
                    onChange={(event) => setRequesterName(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="requesterEmail">Requester email</Label>
                  <Input
                    id="requesterEmail"
                    type="email"
                    value={requesterEmail}
                    onChange={(event) => setRequesterEmail(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ref">Source reference</Label>
                  <Input
                    id="ref"
                    placeholder="ZD-4821"
                    value={sourceRef}
                    onChange={(event) => setSourceRef(event.target.value)}
                  />
                </div>
              </div>

              <Button type="submit" disabled={create.isPending || !activeProjectId}>
                {create.isPending ? 'Submitting…' : 'Submit for triage'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
