'use client';

import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Progress,
  cn,
} from '@shipflow/ui';
import {
  CreditCard,
  GitPullRequest,
  Github,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  Rocket,
  ScrollText,
  Ship,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { organization, signOut } from '~/lib/auth-client';
import { api } from '~/trpc/client';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/requests', label: 'Feature requests', icon: Inbox },
  { href: '/prds', label: 'PRDs', icon: ScrollText },
  { href: '/board', label: 'Task board', icon: KanbanSquare },
  { href: '/repositories', label: 'Repositories', icon: Github },
  { href: '/pull-requests', label: 'Pull requests', icon: GitPullRequest },
  { href: '/releases', label: 'Releases', icon: Ship },
  { href: '/workspace', label: 'Workspace', icon: Users },
  { href: '/billing', label: 'Billing', icon: CreditCard },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const bootstrap = api.organization.bootstrap.useQuery();

  const active = bootstrap.data?.organizations.find(
    (org) => org.id === bootstrap.data?.activeOrganizationId,
  );
  const entitlements = bootstrap.data?.entitlements ?? null;
  const creditsUsedPercent = entitlements
    ? Math.min(
        100,
        Math.round((entitlements.creditsUsed / entitlements.plan.aiCreditsPerMonth) * 100),
      )
    : 0;

  async function switchOrganization(organizationId: string) {
    await organization.setActive({ organizationId });
    await bootstrap.refetch();
    router.refresh();
  }

  if (bootstrap.data && bootstrap.data.organizations.length === 0) {
    router.replace('/onboarding');
  }

  return (
    <div className="flex min-h-screen">
      <aside className="border-border bg-card hidden w-64 shrink-0 flex-col border-r lg:flex">
        <div className="border-border flex h-16 items-center gap-2 border-b px-5 font-semibold">
          <Rocket className="text-primary size-5" /> ShipFlow AI
        </div>

        <div className="border-border border-b p-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="w-full justify-between">
                <span className="truncate">{active?.name ?? 'Select workspace'}</span>
                {entitlements && <Badge variant="secondary">{entitlements.plan.name}</Badge>}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
              {bootstrap.data?.organizations.map((org) => (
                <DropdownMenuItem key={org.id} onSelect={() => void switchOrganization(org.id)}>
                  <span className="truncate">{org.name}</span>
                  <span className="text-muted-foreground ml-auto text-xs">{org.role}</span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push('/onboarding')}>
                Create workspace
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <item.icon className="size-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {entitlements && (
          <div className="border-border text-muted-foreground space-y-2 border-t p-4 text-xs">
            <div className="flex justify-between">
              <span>AI credits</span>
              <span className="text-foreground font-medium">
                {entitlements.creditsUsed} / {entitlements.plan.aiCreditsPerMonth}
              </span>
            </div>
            <Progress value={creditsUsedPercent} />
            <Link href="/billing" className="text-primary inline-flex hover:underline">
              Manage plan
            </Link>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-card/60 flex h-16 items-center justify-between border-b px-6 backdrop-blur">
          <div className="font-semibold lg:hidden">ShipFlow AI</div>
          <div className="ml-auto flex items-center gap-3">
            <Button size="sm" asChild>
              <Link href="/requests/new">New feature request</Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon">
                  <Avatar>
                    <AvatarFallback>
                      {(bootstrap.data?.user.name ?? '?').slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>{bootstrap.data?.user.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={async () => {
                    await signOut();
                    router.push('/sign-in');
                  }}
                >
                  <LogOut className="size-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="bg-background min-w-0 flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
