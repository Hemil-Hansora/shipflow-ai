import { createHmac, timingSafeEqual } from 'node:crypto';
import { env, isBillingConfigured } from '@shipflow/env';
import type { PlanTier } from '@shipflow/db';
import Razorpay from 'razorpay';

export class BillingNotConfiguredError extends Error {
  constructor() {
    super('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
    this.name = 'BillingNotConfiguredError';
  }
}

export function razorpayClient(): Razorpay {
  if (!isBillingConfigured()) throw new BillingNotConfiguredError();
  const config = env();
  return new Razorpay({ key_id: config.RAZORPAY_KEY_ID!, key_secret: config.RAZORPAY_KEY_SECRET! });
}

export function razorpayPlanId(tier: PlanTier): string {
  const config = env();
  const id = tier === 'PRO' ? config.RAZORPAY_PLAN_ID_PRO : config.RAZORPAY_PLAN_ID_SCALE;
  if (!id) {
    throw new BillingNotConfiguredError();
  }
  return id;
}

export async function createSubscription(input: {
  tier: Exclude<PlanTier, 'FREE'>;
  organizationId: string;
  notifyEmail: string;
}): Promise<{ subscriptionId: string; shortUrl: string }> {
  const subscription = await razorpayClient().subscriptions.create({
    plan_id: razorpayPlanId(input.tier),
    total_count: 12,
    quantity: 1,
    customer_notify: 1,
    notes: { organizationId: input.organizationId, tier: input.tier, email: input.notifyEmail },
  });
  return {
    subscriptionId: subscription.id,
    shortUrl: (subscription as { short_url?: string }).short_url ?? '',
  };
}

export async function cancelSubscription(subscriptionId: string): Promise<void> {
  await razorpayClient().subscriptions.cancel(subscriptionId, false);
}

export function verifyRazorpaySignature(payload: string, signature: string | null): boolean {
  const secret = env().RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
