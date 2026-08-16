import { auth } from '@shipflow/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '~/components/app-shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect('/sign-in');
  return <AppShell>{children}</AppShell>;
}
