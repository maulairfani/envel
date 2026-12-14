import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import {
  authAccounts,
  authJwks,
  authOauthAccessTokens,
  authOauthClientAssertions,
  authOauthClients,
  authOauthClientResources,
  authOauthConsents,
  authOauthRefreshTokens,
  authOauthResources,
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
        verification: authVerifications,
        auth_jwks: authJwks,
        auth_oauth_clients: authOauthClients,
        auth_oauth_resources: authOauthResources,
        auth_oauth_client_resources: authOauthClientResources,
        auth_oauth_refresh_tokens: authOauthRefreshTokens,
        auth_oauth_access_tokens: authOauthAccessTokens,
        auth_oauth_consents: authOauthConsents,
        auth_oauth_client_assertions: authOauthClientAssertions,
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
    advanced: {
      database: {
        generateId: () => crypto.randomUUID(),
      },
    },
    plugins: [
      jwt({ schema: { jwks: { modelName: "auth_jwks" } } }),
      mcp({
        loginPage: "/login",
        consentPage: "/consent",
        resource: new URL("/mcp", env.BETTER_AUTH_URL).toString(),
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        schema: {
          oauthClient: { modelName: "auth_oauth_clients" },
          oauthResource: { modelName: "auth_oauth_resources" },
          oauthClientResource: { modelName: "auth_oauth_client_resources" },
          oauthRefreshToken: { modelName: "auth_oauth_refresh_tokens" },
          oauthAccessToken: { modelName: "auth_oauth_access_tokens" },
          oauthConsent: { modelName: "auth_oauth_consents" },
          oauthClientAssertion: { modelName: "auth_oauth_client_assertions" },
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
