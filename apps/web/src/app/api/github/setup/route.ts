import { auth } from '@shipflow/auth';
import { db } from '@shipflow/db';
import { githubApp } from '@shipflow/github';
import { NextResponse } from 'next/server';

/**
 * GitHub App setup callback: binds a fresh installation to the workspace passed
 * through `state` when the install flow was started from the app.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const installationId = url.searchParams.get('installation_id');
  const organizationId = url.searchParams.get('state');
  const redirect = new URL('/repositories', url.origin);

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.redirect(new URL('/sign-in', url.origin));
  }
  if (!installationId || !organizationId) {
    redirect.searchParams.set('install', 'missing-parameters');
    return NextResponse.redirect(redirect);
  }

  const membership = await db.member.findFirst({
    where: { organizationId, userId: session.user.id },
    select: { id: true },
  });
  if (!membership) {
    redirect.searchParams.set('install', 'forbidden');
    return NextResponse.redirect(redirect);
  }

  const installation = await githubApp().octokit.request(
    'GET /app/installations/{installation_id}',
    { installation_id: Number(installationId) },
  );
  const account = installation.data.account;
  const login = account && 'login' in account ? account.login : (account?.name ?? 'unknown');

  await db.githubInstallation.upsert({
    where: { installationId: BigInt(installationId) },
    create: {
      organizationId,
      installationId: BigInt(installationId),
      accountLogin: login,
      accountType: installation.data.target_type,
      suspended: Boolean(installation.data.suspended_at),
    },
    update: {
      organizationId,
      accountLogin: login,
      accountType: installation.data.target_type,
      suspended: Boolean(installation.data.suspended_at),
    },
  });

  redirect.searchParams.set('install', 'connected');
  return NextResponse.redirect(redirect);
}
