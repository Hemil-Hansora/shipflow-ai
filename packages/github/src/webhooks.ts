import { verify } from '@octokit/webhooks-methods';
import { env } from '@shipflow/env';

export type GithubWebhookHeaders = {
  signature: string | null;
  event: string | null;
  deliveryId: string | null;
};

export async function verifyWebhook(
  payload: string,
  headers: GithubWebhookHeaders,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const secret = env().GITHUB_WEBHOOK_SECRET;
  if (!secret) return { ok: false, reason: 'GITHUB_WEBHOOK_SECRET is not configured' };
  if (!headers.signature) return { ok: false, reason: 'missing x-hub-signature-256 header' };
  if (!headers.event) return { ok: false, reason: 'missing x-github-event header' };
  if (!headers.deliveryId) return { ok: false, reason: 'missing x-github-delivery header' };
  const valid = await verify(secret, payload, headers.signature);
  return valid ? { ok: true } : { ok: false, reason: 'signature mismatch' };
}
