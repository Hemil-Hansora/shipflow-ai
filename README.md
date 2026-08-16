# ShipFlow AI

AI-assisted product delivery platform. ShipFlow manages the whole lifecycle of a feature —
not just the code generation step:

```
Feature Request → Product Thinking → PRD → Tasks → Code → AI Review → Fixes → Re-review → Human Approval → Ship
```

Humans stay the final decision makers: the AI agents triage, write PRDs, plan tasks, review real
pull requests and score release readiness, but only a person can approve a release.

## What it does

| Phase            | Capability                                                                                                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery        | Intake from email, support tickets, customer calls, API or manual entry. The agent asks follow-up questions, detects existing functionality and duplicate requests, educates the requester when a solution already exists, and recommends build / don't build. |
| Product thinking | Structured PRD with problem statement, goals, non-goals, user stories, keyed acceptance criteria, edge cases and success metrics — versioned on every human edit.                                                                                              |
| Planning         | PRD → engineering tasks, organised on a Kanban board. Generated tasks land in `PROPOSED` and require team approval before development.                                                                                                                         |
| Development      | GitHub App installations connect real repositories. Webhooks ingest pull requests, changed files and patches.                                                                                                                                                  |
| AI review        | Reviews the real diff against PRD requirements, acceptance criteria, linked tasks, security, performance, edge cases, testing and code quality. Findings are `BLOCKING` / `NON_BLOCKING`, each with _why_ and a suggested fix, and are posted back to GitHub.  |
| Fix loop         | New commits trigger re-review; findings are fingerprinted so resolved issues stay resolved and regressions reappear.                                                                                                                                           |
| Human approval   | Reviewer checklist over PRD, tasks, PR and review history. Approval is blocked while blocking findings are open.                                                                                                                                               |
| SaaS             | Multi-tenant workspaces, BetterAuth authentication, Razorpay plans, AI credits, repository/project/seat limits, premium workflow entitlements.                                                                                                                 |

## Tech stack

- **Monorepo** — pnpm workspaces + Turborepo
- **Web** — Next.js 15 App Router, React 19, Tailwind CSS v4, Shadcn-style UI primitives
- **API** — tRPC v11 (end-to-end types, organization-scoped middleware)
- **Data** — PostgreSQL + Prisma 7
- **Auth** — BetterAuth with the organization plugin
- **AI** — Vercel AI SDK with `generateObject` + Zod schemas (Anthropic or OpenAI)
- **GitHub** — Octokit GitHub App: installations, webhooks, PR files/patches, review comments
- **Workflows** — Inngest, with per-step progress persisted and rendered in the product
- **Billing** — Razorpay subscriptions, webhooks, usage metering
- **Deploy** — Vercel + Neon + Inngest Cloud

## Architecture

```
apps/
  web/                  Next.js app: pages, route handlers (tRPC, auth, Inngest, webhooks)

packages/
  api/                  tRPC routers + context (session, active organization, membership, role)
  db/                   Prisma schema, migrations, client
  auth/                 BetterAuth server + client config
  ai/                   provider abstraction, Zod output schemas, agents
  github/               Octokit App client, repo/PR helpers, webhook verification
  jobs/                 Inngest client, typed events, workflows, step tracking
  billing/              plan catalogue, entitlements, Razorpay client
  ui/                   shared component primitives + design tokens
  env/                  validated environment + `is*Configured` helpers
```

Request flow: React → tRPC (`/api/trpc`) → `orgProcedure` (session + membership + tenant scope) →
Prisma. Anything long-running is dispatched as a typed Inngest event and reported back through
`WorkflowRun` / `WorkflowStep` rows, which the UI polls while a run is active.

Multi-tenancy is explicit: every tenant-scoped model carries `organizationId`, and every query goes
through middleware that resolves the caller's active workspace and verifies membership.

## Setup

Requirements: Node >= 22.12 (`.nvmrc` pins 22), pnpm 11, PostgreSQL 16.

```bash
git clone https://github.com/Hemil-Hansora/shipflow-ai.git
cd shipflow-ai
pnpm install

cp .env.example .env         # fill in at least DATABASE_URL and BETTER_AUTH_SECRET
pnpm db:generate
pnpm db:migrate              # or: pnpm db:push
pnpm db:seed                 # optional demo workspace (demo@shipflow.ai / shipflow-demo-1234)

pnpm dev                     # http://localhost:3000
pnpm inngest:dev             # separate terminal: local Inngest dev server
```

Useful scripts: `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm format`, `pnpm db:studio`.

The app boots with integrations configured progressively — AI, GitHub and Razorpay each report
their own configuration state in the UI instead of crashing at startup.

## Environment variables

See `.env.example` for the full list.

| Variable                                                                                                                                             | Required   | Purpose                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------- |
| `DATABASE_URL`                                                                                                                                       | yes        | PostgreSQL connection (pooled)                    |
| `DIRECT_URL`                                                                                                                                         | migrations | Direct connection for Prisma migrate (Neon)       |
| `BETTER_AUTH_SECRET`                                                                                                                                 | yes        | Session/cookie signing                            |
| `NEXT_PUBLIC_APP_URL`                                                                                                                                | yes        | Public origin, used for auth + GitHub callbacks   |
| `AI_PROVIDER`, `AI_MODEL`                                                                                                                            | yes        | `anthropic` or `openai`, optional model override  |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`                                                                                                               | yes        | AI agents (triage, PRD, tasks, review, readiness) |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`                                     | GitHub     | GitHub App auth + install flow                    |
| `GITHUB_WEBHOOK_SECRET`                                                                                                                              | GitHub     | Webhook signature verification                    |
| `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET`                                                                                              | optional   | GitHub sign-in                                    |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`                                                                                                           | prod       | Inngest Cloud (not needed with the dev CLI)       |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_ID_PRO`, `RAZORPAY_PLAN_ID_SCALE`, `NEXT_PUBLIC_RAZORPAY_KEY_ID` | billing    | Paid plans; free-plan limits apply when unset     |

## Database schema notes

Prisma schema: `packages/db/prisma/schema.prisma`.

- **Tenancy** — `Organization`, `Member`, `Invitation` come from the BetterAuth organization plugin.
  Every domain model (`Project`, `FeatureRequest`, `Prd`, `Task`, `Repository`, `PullRequest`,
  `AiReview`, `Release`, `WorkflowRun`, `Subscription`, `UsageEvent`, `AuditLog`) carries
  `organizationId` and is indexed on it.
- **Discovery** — `FeatureRequest` stores the raw intake plus the agent's `recommendation`,
  `recommendationWhy`, `problemSummary`, `impactedPersonas` and `confidence`.
  `ClarificationMessage` is the agent/human Q&A thread; `DuplicateFinding` records similarity hits.
- **Product** — `Prd` with array fields for goals/non-goals/metrics/edge cases, plus `UserStory`
  and `AcceptanceCriterion` (`@@unique([prdId, key])` — criterion keys such as `AC-3` are the join
  between requirements, tasks and reviews). `PrdVersion` snapshots each revision.
- **Planning** — `Task` (`@@unique([projectId, taskKey])`, float `order` for board moves,
  `criteriaKeys`, `dependsOnKeys`) and `TaskApproval`.
- **Development** — `GithubInstallation`, `Repository` (real `githubRepoId`, analysis status and
  summary), `RepoFileSummary`, `PullRequest`, `PrFileChange` (patch text), `PullRequestTask`.
- **Review** — `AiReview` (one row per round, `@@unique([pullRequestId, round])`, token/latency
  metering), `ReviewFinding` (`severity`, `category`, `why`, `suggestion`, `fingerprint`, `status`)
  and `CriterionCoverage` (per-criterion covered/evidence).
- **Release** — `Release` (`readinessScore`, `readinessReport`) and `Approval` (human decision +
  checklist).
- **Ops** — `WorkflowRun`/`WorkflowStep` for visible progress, `WebhookEvent` for idempotent
  delivery handling, `AuditLog` for the decision trail.

## GitHub integration setup

1. Create a **GitHub App** (Settings → Developer settings → GitHub Apps → New).
2. Callback / setup URLs:
   - Setup URL: `https://<your-app>/api/github/setup` (check "Redirect on update")
   - Webhook URL: `https://<your-app>/api/webhooks/github`
   - Webhook secret: same value as `GITHUB_WEBHOOK_SECRET`
3. Repository permissions: **Contents** read, **Metadata** read, **Pull requests** read & write,
   **Checks** read.
4. Subscribe to events: `pull_request`, `pull_request_review`, `push`, `installation`,
   `installation_repositories`.
5. Copy the App ID, slug, client id/secret and a generated private key into `.env`.
6. In ShipFlow, open **Repositories → Install GitHub App**. The install returns to
   `/api/github/setup`, which binds the installation to your workspace, then pick repositories to
   connect.

Ingestion is fully event-driven: `pull_request` deliveries are verified, de-duplicated by delivery
id, resolved to a connected repository by GitHub repo id, and dispatched to the ingest workflow that
fetches the PR, its changed files and patches through Octokit. No pull request data is hardcoded.
For local development, forward webhooks with `gh webhook forward` or an ngrok tunnel.

## Inngest workflows

Served from `apps/web/src/app/api/inngest`, defined in `packages/jobs`:

| Workflow             | Trigger                                   | Steps                                                                                                                              |
| -------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `request/triage`     | request created or re-triage              | understand request → search existing functionality → duplicate detection → clarification questions → build recommendation          |
| `prd/generate`       | build decision                            | load context → generate PRD → persist stories + acceptance criteria → version snapshot                                             |
| `tasks/generate`     | PRD approved                              | load PRD → generate tasks → assign task keys → create proposed tasks                                                               |
| `repository/analyze` | repository connected / manual re-analysis | fetch tree + key files → summarise architecture → store file summaries                                                             |
| `pullRequest/ingest` | GitHub webhook                            | fetch PR → fetch changed files and patches → link tasks/PRD by task key → queue review                                             |
| `review/run`         | ingest complete or manual                 | build review context (PRD, criteria, tasks, diff) → AI review → persist findings + coverage → post GitHub review → update PR state |
| `review/rerun`       | new head commit                           | fingerprint diffing → carry over resolved findings → new round                                                                     |
| `release/readiness`  | release prepared or re-check              | criteria coverage → open blocking findings → task completion → readiness score + report                                            |

Every step writes a `WorkflowStep` row, so the UI shows live progress (dashboard, request detail and
pull request pages poll while a run is `QUEUED`/`RUNNING`). AI steps meter credits through
`UsageEvent` and are refused when the plan's credit budget is exhausted.

## Implemented AI features

- **Requirement clarification** — targeted follow-up questions with the reason each one matters.
- **Existing functionality + duplicate detection** — searches repository analysis summaries and
  prior requests, returning similarity scores and an explanation used to educate the requester.
- **Build / no-build recommendation** — with confidence and rationale.
- **PRD generation** — structured object output (problem, goals, non-goals, stories, keyed
  acceptance criteria, edge cases, success metrics).
- **Task generation** — implementation tasks tied back to acceptance criteria keys, with estimates,
  areas and dependencies.
- **Repository analysis** — architecture summary and per-file summaries that ground later reviews.
- **Code review / QA validation** — per-criterion coverage plus categorised findings with `why` and
  a concrete suggested fix, split into blocking and non-blocking.
- **Release readiness** — score and report over criteria coverage, open blocking findings and task
  completion.

All AI output is validated against Zod schemas before it touches the database, so malformed model
output fails the workflow step instead of corrupting product data.

## Status

- Live deployment: pending (Vercel project + Neon database + Inngest Cloud keys required).
- Demo video: pending.
