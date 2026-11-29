import { defineConfig } from "drizzle-kit";

const connectionString =
  process.env.DATABASE_OWNER_URL ?? process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_OWNER_URL or DATABASE_URL environment variable is required",
  );
}

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: connectionString,
  },
});
