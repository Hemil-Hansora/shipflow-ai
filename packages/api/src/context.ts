import { auth } from '@shipflow/auth';
import { db } from '@shipflow/db';

export type Session = Awaited<ReturnType<typeof auth.api.getSession>>;

export interface TrpcContext {
  headers: Headers;
  session: Session;
  organizationId: string | null;
  db: typeof db;
}

/**
 * Builds the request context. The active organization is resolved from the
 * BetterAuth session and falls back to the user's first membership so that a
 * freshly signed-in user always lands in a workspace.
 */
export async function createTrpcContext(opts: { headers: Headers }): Promise<TrpcContext> {
  const session = await auth.api.getSession({ headers: opts.headers });
  let organizationId: string | null = session?.session.activeOrganizationId ?? null;

  if (session && !organizationId) {
    const membership = await db.member.findFirst({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'asc' },
      select: { organizationId: true },
    });
    organizationId = membership?.organizationId ?? null;
  }

  return { headers: opts.headers, session, organizationId, db };
}
