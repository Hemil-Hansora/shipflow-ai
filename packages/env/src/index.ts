import { z } from 'zod';

const stringOrUndefined = z.string().min(1).optional();

const serverSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(16).default('shipflow-dev-secret-change-me-please'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),

  AI_PROVIDER: z.enum(['anthropic', 'openai']).default('anthropic'),
  AI_MODEL: stringOrUndefined,
  ANTHROPIC_API_KEY: stringOrUndefined,
  OPENAI_API_KEY: stringOrUndefined,

  GITHUB_APP_ID: stringOrUndefined,
  GITHUB_APP_SLUG: stringOrUndefined,
  GITHUB_APP_PRIVATE_KEY: stringOrUndefined,
  GITHUB_APP_CLIENT_ID: stringOrUndefined,
  GITHUB_APP_CLIENT_SECRET: stringOrUndefined,
  GITHUB_WEBHOOK_SECRET: stringOrUndefined,
  GITHUB_OAUTH_CLIENT_ID: stringOrUndefined,
  GITHUB_OAUTH_CLIENT_SECRET: stringOrUndefined,

  INNGEST_EVENT_KEY: stringOrUndefined,
  INNGEST_SIGNING_KEY: stringOrUndefined,

  RAZORPAY_KEY_ID: stringOrUndefined,
  RAZORPAY_KEY_SECRET: stringOrUndefined,
  RAZORPAY_WEBHOOK_SECRET: stringOrUndefined,
  RAZORPAY_PLAN_ID_PRO: stringOrUndefined,
  RAZORPAY_PLAN_ID_SCALE: stringOrUndefined,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: stringOrUndefined,
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | undefined;

/**
 * Validated server environment. Only DATABASE_URL is strictly required so the app
 * can boot with integrations progressively configured; each integration reports its
 * own configuration state through the `is*Configured` helpers.
 */
export function env(): ServerEnv {
  if (!cached) {
    const parsed = serverSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
      throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function isAiConfigured(): boolean {
  const e = env();
  return e.AI_PROVIDER === 'anthropic' ? Boolean(e.ANTHROPIC_API_KEY) : Boolean(e.OPENAI_API_KEY);
}

export function isGithubAppConfigured(): boolean {
  const e = env();
  return Boolean(e.GITHUB_APP_ID && e.GITHUB_APP_PRIVATE_KEY && e.GITHUB_WEBHOOK_SECRET);
}

export function isGithubOauthConfigured(): boolean {
  const e = env();
  return Boolean(e.GITHUB_OAUTH_CLIENT_ID && e.GITHUB_OAUTH_CLIENT_SECRET);
}

export function isBillingConfigured(): boolean {
  const e = env();
  return Boolean(e.RAZORPAY_KEY_ID && e.RAZORPAY_KEY_SECRET);
}

export function appUrl(): string {
  return env().NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
}
