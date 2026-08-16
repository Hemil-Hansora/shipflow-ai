import { db } from '@shipflow/db';
import { appUrl, env, isGithubOauthConfigured } from '@shipflow/env';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { organization } from 'better-auth/plugins';

const config = env();

export const auth = betterAuth({
  appName: 'ShipFlow AI',
  baseURL: appUrl(),
  secret: config.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 8,
  },
  socialProviders: isGithubOauthConfigured()
    ? {
        github: {
          clientId: config.GITHUB_OAUTH_CLIENT_ID!,
          clientSecret: config.GITHUB_OAUTH_CLIENT_SECRET!,
        },
      }
    : {},
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },
  plugins: [
    organization({
      allowUserToCreateOrganization: true,
      organizationLimit: 5,
      creatorRole: 'owner',
      membershipLimit: 50,
      invitationExpiresIn: 60 * 60 * 48,
    }),
    // nextCookies must stay last so Set-Cookie headers survive server actions.
    nextCookies(),
  ],
});

export type Auth = typeof auth;
export type Session = typeof auth.$Infer.Session;
export const WORKSPACE_ROLES = ['owner', 'admin', 'member'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
