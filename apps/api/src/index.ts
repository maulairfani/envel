import { serve } from "@hono/node-server";
import { createDb } from "@envel/db";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { parseEnv } from "./env.js";

const env = parseEnv();
const db = createDb(env.DATABASE_URL);
const auth = createAuth(db, env);
const app = createApp(db, auth, env);

serve(
  {
    fetch: app.fetch,
    port: env.API_PORT,
  },
  (info) => {
    console.log(`Envel API listening on http://localhost:${info.port}`);
  },
);
