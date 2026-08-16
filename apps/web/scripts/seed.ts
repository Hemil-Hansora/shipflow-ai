/**
 * Development seed: creates a demo workspace with a signed-up owner and one project.
 * Runs through BetterAuth so the demo account can actually sign in.
 */
import { config as loadEnv } from 'dotenv';
import { randomUUID } from 'node:crypto';

loadEnv({ path: ['../../.env.local', '../../.env'], quiet: true });

const { auth } = await import('@shipflow/auth');
const { db } = await import('@shipflow/db');

const EMAIL = process.env.SEED_EMAIL ?? 'demo@shipflow.ai';
const PASSWORD = process.env.SEED_PASSWORD ?? 'shipflow-demo-1234';

async function main() {
  let user = await db.user.findUnique({ where: { email: EMAIL } });

  if (!user) {
    await auth.api.signUpEmail({
      body: { email: EMAIL, password: PASSWORD, name: 'ShipFlow Demo' },
    });
    user = await db.user.findUnique({ where: { email: EMAIL } });
  }

  if (!user) throw new Error('Failed to create the demo user.');

  const organization =
    (await db.organization.findUnique({ where: { slug: 'shipflow-demo' } })) ??
    (await db.organization.create({
      data: { id: randomUUID(), name: 'ShipFlow Demo', slug: 'shipflow-demo' },
    }));

  await db.member.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: user.id } },
    update: { role: 'owner' },
    create: {
      id: randomUUID(),
      organizationId: organization.id,
      userId: user.id,
      role: 'owner',
    },
  });

  await db.subscription.upsert({
    where: { organizationId: organization.id },
    update: {},
    create: { organizationId: organization.id, tier: 'FREE', status: 'ACTIVE' },
  });

  const project = await db.project.upsert({
    where: { organizationId_key: { organizationId: organization.id, key: 'SHIP' } },
    update: {},
    create: {
      organizationId: organization.id,
      key: 'SHIP',
      name: 'ShipFlow Core',
      description: 'Demo project used to walk through the delivery lifecycle.',
    },
  });

  const existingRequest = await db.featureRequest.findFirst({
    where: { projectId: project.id },
    select: { id: true },
  });

  if (!existingRequest) {
    await db.featureRequest.create({
      data: {
        organizationId: organization.id,
        projectId: project.id,
        createdById: user.id,
        title: 'Let customers export review history as CSV',
        rawContent:
          'Two enterprise customers asked for an export of the AI review history so they can attach it to their internal audit reports. They currently copy findings out of the UI by hand.',
        source: 'SUPPORT_TICKET',
        sourceRef: 'ZD-4821',
        requesterName: 'Priya Nair',
        requesterEmail: 'priya@acme.test',
      },
    });
  }

  console.log(`Seeded workspace ${organization.slug} with owner ${EMAIL}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
