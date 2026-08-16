import { PLANS } from '@shipflow/billing';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@shipflow/ui';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  GitPullRequest,
  ListChecks,
  Rocket,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import Link from 'next/link';
import { formatInr } from '~/lib/format';

const LIFECYCLE = [
  'Request',
  'Product thinking',
  'PRD',
  'Tasks',
  'Implementation',
  'AI review',
  'Fixes',
  'Approval',
  'Release',
];

const FEATURES = [
  {
    icon: Sparkles,
    title: 'Product thinking, not just tickets',
    body: 'The agent asks follow-up questions, detects duplicates, checks whether the capability already exists and recommends whether to build at all.',
  },
  {
    icon: ListChecks,
    title: 'PRDs with testable acceptance criteria',
    body: 'Problem statement, goals, non-goals, user stories, acceptance criteria, edge cases and success metrics — versioned every time a human edits them.',
  },
  {
    icon: Workflow,
    title: 'Tasks your team approves',
    body: 'Engineering tasks are generated from the PRD, mapped to acceptance criteria and held in Proposed until the team approves them on the board.',
  },
  {
    icon: GitPullRequest,
    title: 'Real GitHub pull requests',
    body: 'A GitHub App installation streams webhooks, and every review reads the actual changed files and patches through Octokit.',
  },
  {
    icon: Bot,
    title: 'QA-grade AI review loop',
    body: 'Reviews judge the diff against the PRD, criteria, tasks, security, performance and tests. Blocking findings force fixes, then a re-review round.',
  },
  {
    icon: ShieldCheck,
    title: 'Humans ship',
    body: 'Release readiness is scored automatically, but only a human reviewer can approve and move a feature to Shipped.',
  },
];

export default function LandingPage() {
  return (
    <main>
      <header className="border-border bg-card/60 border-b backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <Rocket className="text-primary size-5" />
            ShipFlow AI
          </Link>
          <nav className="flex items-center gap-2">
            <Button variant="ghost" asChild>
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild>
              <Link href="/sign-up">Start free</Link>
            </Button>
          </nav>
        </div>
      </header>

      <section className="container-page py-20 text-center">
        <Badge variant="outline" className="mb-6">
          <Sparkles className="size-3" /> AI-assisted delivery lifecycle
        </Badge>
        <h1 className="mx-auto max-w-4xl text-balance text-5xl font-semibold leading-tight tracking-tight">
          Great software needs more than code generation
        </h1>
        <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg">
          ShipFlow AI runs the whole delivery lifecycle — from a raw feature request to a reviewed,
          approved release — with an AI product manager and QA reviewer working alongside your team.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Button size="lg" asChild>
            <Link href="/sign-up">
              Create your workspace <ArrowRight className="size-4" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-center gap-2">
          {LIFECYCLE.map((stage, index) => (
            <div key={stage} className="flex items-center gap-2">
              <span className="border-border bg-card rounded-full border px-3 py-1 text-sm font-medium shadow-sm">
                {stage}
              </span>
              {index < LIFECYCLE.length - 1 && (
                <ArrowRight className="text-muted-foreground size-3.5" />
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="container-page pb-20">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title}>
              <CardHeader>
                <feature.icon className="text-primary size-5" />
                <CardTitle>{feature.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">{feature.body}</CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="border-border bg-muted/40 border-y py-20">
        <div className="container-page">
          <h2 className="text-center text-3xl font-semibold tracking-tight">
            Plans that scale with your delivery volume
          </h2>
          <p className="text-muted-foreground mt-3 text-center">
            AI credits cover triage, PRDs, task generation, repository analysis and every review
            round.
          </p>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {Object.values(PLANS).map((plan) => (
              <Card
                key={plan.tier}
                className={plan.tier === 'PRO' ? 'border-primary shadow-md' : ''}
              >
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>{plan.name}</CardTitle>
                    {plan.tier === 'PRO' && <Badge>Most teams</Badge>}
                  </div>
                  <p className="text-3xl font-semibold">
                    {plan.priceInInr === 0 ? 'Free' : formatInr(plan.priceInInr)}
                    {plan.priceInInr > 0 && (
                      <span className="text-muted-foreground text-sm font-normal"> / month</span>
                    )}
                  </p>
                </CardHeader>
                <CardContent>
                  <ul className="text-muted-foreground space-y-2 text-sm">
                    {plan.highlights.map((highlight) => (
                      <li key={highlight} className="flex gap-2">
                        <CheckCircle2 className="text-success mt-0.5 size-4 shrink-0" />
                        {highlight}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <footer className="container-page text-muted-foreground flex flex-col items-center gap-2 py-10 text-sm">
        <div className="text-foreground flex items-center gap-2 font-medium">
          <Rocket className="text-primary size-4" /> ShipFlow AI
        </div>
        <p>Request → PRD → Tasks → Code → AI review → Fixes → Approval → Ship</p>
      </footer>
    </main>
  );
}
