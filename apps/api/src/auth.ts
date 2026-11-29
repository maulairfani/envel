import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { mcp } from "better-auth/plugins";
import {
  authAccounts,
  authOauthAccessTokens,
  authOauthApplications,
  authOauthConsents,
  authSessions,
  authUsers,
  authVerifications,
  type Db,
} from "@envel/db";
import type { Env } from "./env.js";

export function createAuth(db: Db, env: Env) {
  const trustedOrigins = env.WEB_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return betterAuth({
    trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        auth_users: authUsers,
        auth_sessions: authSessions,
        auth_accounts: authAccounts,
        auth_verifications: authVerifications,
        oauthApplication: authOauthApplications,
        oauthAccessToken: authOauthAccessTokens,
        oauthConsent: authOauthConsents,
      },
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    emailAndPassword: {
      enabled: true,
    },
    user: {
      modelName: "auth_users",
      additionalFields: {
        defaultCurrency: {
          type: "string",
          defaultValue: "IDR",
        },
      },
    },
    session: {
      modelName: "auth_sessions",
    },
    account: {
      modelName: "auth_accounts",
    },
    verification: {
      modelName: "auth_verifications",
    },
    advanced: {
      database: {
        generateId: () => crypto.randomUUID(),
      },
    },
    plugins: [
      mcp({
        loginPage: "/login",
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
