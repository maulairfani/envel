import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@envel/db";
import { getTestDatabaseUrl } from "@envel/db/test-bootstrap";
import { createApp } from "../app.js";
import { createAuth } from "../auth.js";
import { parseEnv } from "../env.js";

const BASE_URL = "http://localhost:3000";
const MCP_RESOURCE = `${BASE_URL}/mcp`;
const REDIRECT_URI = "http://localhost:9999/callback";

let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  const testDbUrl = getTestDatabaseUrl();
  const env = parseEnv({
    DATABASE_URL: testDbUrl,
    BETTER_AUTH_SECRET: "test-secret-must-be-at-least-32-characters-long",
    BETTER_AUTH_URL: BASE_URL,
  });
  db = createDb(testDbUrl);
  app = createApp(db, createAuth(db, env), env);
});

afterAll(async () => {
  await db.$client.end();
});

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) {
    throw new Error("Expected set-cookie header from auth response");
  }
  return setCookie.split(";")[0]!;
}

async function signUpAndSignIn() {
  const email = `mcp-oauth-${randomUUID()}@example.com`;
  const password = "StrongPassword123!";
  const signUpRes = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "MCP OAuth user", email, password }),
  });
  expect(signUpRes.status).toBe(200);

  const signInRes = await app.request("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(signInRes.status).toBe(200);
  return extractSessionCookie(signInRes);
}

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

describe("Layer 3: MCP OAuth 2.1 flow", () => {
  it("registers a public client, authorizes with consent, and calls /mcp with the access token", async () => {
    const cookie = await signUpAndSignIn();
    const { verifier, challenge } = pkce();

    const registerRes = await app.request("/api/auth/oauth2/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Envel MCP contract",
        application_type: "native",
        redirect_uris: [REDIRECT_URI],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    });
    const registerBodyText = await registerRes.text();
    expect(registerRes.status, registerBodyText).toBe(201);
    const client = JSON.parse(registerBodyText) as { client_id: string };
    expect(client.client_id).toBeTruthy();

    const authorizeUrl = new URL("/api/auth/oauth2/authorize", BASE_URL);
    authorizeUrl.searchParams.set("client_id", client.client_id);
    authorizeUrl.searchParams.set("redirect_uri", REDIRECT_URI);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("code_challenge", challenge);
    authorizeUrl.searchParams.set("code_challenge_method", "S256");
    authorizeUrl.searchParams.set("state", "state-1");
    authorizeUrl.searchParams.set("resource", MCP_RESOURCE);

    const authorizeRes = await app.request(authorizeUrl.toString(), {
      headers: { cookie },
    });
    expect(authorizeRes.status).toBe(302);
    const consentLocation = authorizeRes.headers.get("location");
    expect(consentLocation).toBeTruthy();
    const consentUrl = new URL(consentLocation!, BASE_URL);
    expect(consentUrl.pathname).toBe("/consent");

    const consentRes = await app.request("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        accept: true,
        oauth_query: consentUrl.search.replace(/^\?/, ""),
      }),
    });
    expect(consentRes.status).toBe(200);
    const consentBody = (await consentRes.json()) as {
      redirect: boolean;
      url: string;
    };
    expect(consentBody.redirect).toBe(true);

    const callbackUrl = new URL(consentBody.url, BASE_URL);
    const code = callbackUrl.searchParams.get("code");
    expect(code).toBeTruthy();
    expect(callbackUrl.searchParams.get("state")).toBe("state-1");

    const tokenRes = await app.request("/api/auth/oauth2/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code!,
        redirect_uri: REDIRECT_URI,
        client_id: client.client_id,
        code_verifier: verifier,
        resource: MCP_RESOURCE,
      }).toString(),
    });
    expect(tokenRes.status).toBe(200);
    const token = (await tokenRes.json()) as { access_token: string };
    expect(token.access_token).toBeTruthy();

    const mcpRes = await app.request("/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token.access_token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "contract-test", version: "1.0.0" },
        },
      }),
    });
    expect(mcpRes.status).toBe(200);
    expect(mcpRes.headers.get("content-type")).toContain("text/event-stream");
  });
});
