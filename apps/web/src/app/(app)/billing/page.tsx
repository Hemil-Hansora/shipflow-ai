'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Progress,
} from '@shipflow/ui';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '~/components/page-header';
import { StatusBadge } from '~/components/status-badge';
import { formatInr, humanize, timeAgo } from '~/lib/format';
import { api } from '~/trpc/client';

export default function BillingPage() {
  const summary = api.billing.summary.useQuery();
  const timeline = api.billing.usageTimeline.useQuery();

  const subscribe = api.billing.subscribe.useMutation({
    onSuccess: (result) => {
      if (result.shortUrl) {
        window.open(result.shortUrl, '_blank', 'noopener');
        return;
      }
      toast.success('Subscription created — complete the payment in Razorpay.');
    },
    onError: (error) => toast.error(error.message),
  });
  const cancel = api.billing.cancel.useMutation({
    onSuccess: () => {
      toast.success('Subscription will cancel at the end of the period.');
      void summary.refetch();
    },
    onError: (error) => toast.error(error.message),
  });

  const data = summary.data;
  const creditPercent = data
    ? Math.min(
        100,
        Math.round(
          (data.entitlements.creditsUsed / data.entitlements.plan.aiCreditsPerMonth) * 100,
        ),
      )
    : 0;

  return (
    <div>
      <PageHeader
        title="Billing & usage"
        description="Plans, AI credits and repository limits are enforced on every workflow."
      />

      {data && !data.configured && (
        <Card className="border-warning/50 mb-4">
          <CardContent className="p-5 text-sm">
            Razorpay is not configured on this deployment. Set <code>RAZORPAY_KEY_ID</code>,{' '}
            <code>RAZORPAY_KEY_SECRET</code>, <code>RAZORPAY_WEBHOOK_SECRET</code> and the plan IDs
            to enable paid plans. Free-plan limits still apply.
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Current usage</CardTitle>
            <CardDescription>
              {data?.entitlements.plan.name} plan · period started{' '}
              {data ? timeAgo(data.entitlements.periodStart) : '—'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">AI credits</span>
                <span className="font-medium">
                  {data?.entitlements.creditsUsed} / {data?.entitlements.plan.aiCreditsPerMonth}
                </span>
              </div>
              <Progress value={creditPercent} />
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {data?.usageByKind.map((row) => (
                <div key={row.kind} className="border-border rounded-lg border p-3">
                  <p className="text-muted-foreground text-xs">{humanize(row.kind)}</p>
                  <p className="text-lg font-semibold">{row.credits}</p>
                </div>
              ))}
            </div>
            {data?.subscription && (
              <div className="border-border flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
                <StatusBadge value={data.subscription.status} />
                <span className="text-muted-foreground">
                  {data.subscription.tier} · {data.subscription.razorpaySubscriptionId ?? 'no id'}
                </span>
                {data.subscription.cancelAtPeriodEnd && (
                  <Badge variant="warning">cancels at period end</Badge>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate()}
                >
                  Cancel subscription
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent usage events</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {timeline.data?.length === 0 && (
              <p className="text-muted-foreground">No AI usage recorded yet.</p>
            )}
            {timeline.data?.map((event) => (
              <div key={event.id} className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground truncate">{humanize(event.kind)}</span>
                <span className="shrink-0 text-xs">
                  {event.credits} cr · {timeAgo(event.createdAt)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {data?.plans.map((plan) => {
          const isCurrent = plan.tier === data.entitlements.tier;
          return (
            <Card key={plan.tier} className={isCurrent ? 'border-primary' : ''}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{plan.name}</CardTitle>
                  {isCurrent && <Badge>Current</Badge>}
                </div>
                <p className="text-2xl font-semibold">
                  {plan.priceInInr === 0 ? 'Free' : formatInr(plan.priceInInr)}
                  {plan.priceInInr > 0 && (
                    <span className="text-muted-foreground text-sm font-normal"> / month</span>
                  )}
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="text-muted-foreground space-y-2 text-sm">
                  {plan.highlights.map((highlight) => (
                    <li key={highlight} className="flex gap-2">
                      <CheckCircle2 className="text-success mt-0.5 size-4 shrink-0" />
                      {highlight}
                    </li>
                  ))}
                </ul>
                {plan.tier !== 'FREE' && (
                  <Button
                    className="w-full"
                    variant={isCurrent ? 'outline' : 'default'}
                    disabled={!data.configured || subscribe.isPending || isCurrent}
                    onClick={() =>
                      subscribe.mutate({ tier: plan.tier === 'PRO' ? 'PRO' : 'SCALE' })
                    }
                  >
                    {isCurrent ? 'Current plan' : `Upgrade to ${plan.name}`}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
