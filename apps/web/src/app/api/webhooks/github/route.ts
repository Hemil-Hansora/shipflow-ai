import { db } from '@shipflow/db';
import { verifyWebhook } from '@shipflow/github';
import { events, inngest } from '@shipflow/jobs';
import { NextResponse } from 'next/server';

type GithubWebhookBody = {
  action?: string;
  installation?: { id: number; account?: { login?: string; type?: string } };
  repository?: { id: number; full_name?: string };
  pull_request?: { number: number };
};

/** Events that change PR content and therefore need ingestion plus an AI review. */
const PULL_REQUEST_ACTIONS = new Set([
  'opened',
  'reopened',
  'synchronize',
  'ready_for_review',
  'closed',
  'edited',
]);

export async function POST(request: Request) {
  const payload = await request.text();
  const deliveryId = request.headers.get('x-github-delivery');
  const eventType = request.headers.get('x-github-event');

  const verified = await verifyWebhook(payload, {
    signature: request.headers.get('x-hub-signature-256'),
    event: eventType,
    deliveryId,
  });
  if (!verified.ok) {
    return NextResponse.json({ error: verified.reason }, { status: 401 });
  }

  const body = JSON.parse(payload) as GithubWebhookBody;
  const record = await db.webhookEvent.upsert({
    where: { provider_deliveryId: { provider: 'github', deliveryId: deliveryId! } },
    create: {
      provider: 'github',
      deliveryId: deliveryId!,
      eventType: `${eventType}${body.action ? `.${body.action}` : ''}`,
      payload: JSON.parse(payload) as object,
    },
    update: {},
    select: { id: true, processed: true },
  });
  if (record.processed) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    if (eventType === 'installation' || eventType === 'installation_repositories') {
      await handleInstallation(body);
    }

    if (eventType === 'pull_request' && body.pull_request && body.repository) {
      const repository = await db.repository.findFirst({
        where: { githubRepoId: BigInt(body.repository.id) },
        select: { id: true, organizationId: true },
      });
      if (repository && body.action && PULL_REQUEST_ACTIONS.has(body.action)) {
        await inngest.send(
          events.pullRequestReceived.create({
            organizationId: repository.organizationId,
            repositoryId: repository.id,
            number: body.pull_request.number,
            action: body.action,
          }),
        );
      }
    }

    await db.webhookEvent.update({ where: { id: record.id }, data: { processed: true } });
    return NextResponse.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.webhookEvent.update({ where: { id: record.id }, data: { error: message } });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handleInstallation(body: GithubWebhookBody): Promise<void> {
  if (!body.installation) return;
  const installationId = BigInt(body.installation.id);

  if (body.action === 'deleted') {
    await db.githubInstallation.deleteMany({ where: { installationId } });
    return;
  }
  if (body.action === 'suspend' || body.action === 'unsuspend') {
    await db.githubInstallation.updateMany({
      where: { installationId },
      data: { suspended: body.action === 'suspend' },
    });
  }
}
