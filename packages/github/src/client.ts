import { env, isGithubAppConfigured } from '@shipflow/env';
import { App, Octokit } from 'octokit';

export class GithubAppNotConfiguredError extends Error {
  constructor() {
    super(
      'GitHub App is not configured. Set GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY and GITHUB_WEBHOOK_SECRET.',
    );
    this.name = 'GithubAppNotConfiguredError';
  }
}

/** GitHub private keys are stored single-line in env files; restore real newlines. */
function normalizePrivateKey(key: string): string {
  return key.includes('\\n') ? key.replace(/\\n/g, '\n') : key;
}

export function githubApp(): App {
  if (!isGithubAppConfigured()) throw new GithubAppNotConfiguredError();
  const config = env();
  return new App({
    appId: config.GITHUB_APP_ID!,
    privateKey: normalizePrivateKey(config.GITHUB_APP_PRIVATE_KEY!),
    oauth: {
      clientId: config.GITHUB_APP_CLIENT_ID ?? '',
      clientSecret: config.GITHUB_APP_CLIENT_SECRET ?? '',
    },
    webhooks: { secret: config.GITHUB_WEBHOOK_SECRET! },
  });
}

export async function installationClient(installationId: number | bigint): Promise<Octokit> {
  return githubApp().getInstallationOctokit(Number(installationId));
}

/** `state` is echoed back to the setup callback so the install can be bound to a workspace. */
export function appInstallUrl(state?: string): string {
  const config = env();
  const slug = config.GITHUB_APP_SLUG;
  if (!slug) throw new GithubAppNotConfiguredError();
  const url = new URL(`https://github.com/apps/${slug}/installations/new`);
  if (state) url.searchParams.set('state', state);
  return url.toString();
}

export { Octokit };
