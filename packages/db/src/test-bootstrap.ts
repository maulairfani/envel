import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const DEFAULT_OWNER_URL =
  "postgresql://envel_owner:envel_owner_dev_password@localhost:5432/envel";
const DEFAULT_APP_PASSWORD = "envel_app_dev_password";
const TEST_DB_NAME = "envel_test";

function withDatabase(connectionString: string, databaseName: string): string {
  const url = new URL(connectionString);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function resolveAppPassword(): string {
  if (process.env.POSTGRES_APP_PASSWORD) {
    return process.env.POSTGRES_APP_PASSWORD;
  }
  if (process.env.TEST_DATABASE_URL) {
    try {
      const parsed = new URL(process.env.TEST_DATABASE_URL);
      if (parsed.password) {
        return decodeURIComponent(parsed.password);
      }
    } catch {
      // Fallback to default
    }
  }
  return DEFAULT_APP_PASSWORD;
}

export function getTestDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) {
    return process.env.TEST_DATABASE_URL;
  }
  const ownerUrl = new URL(process.env.DATABASE_OWNER_URL ?? DEFAULT_OWNER_URL);
  const appPassword = resolveAppPassword();
  ownerUrl.username = "envel_app";
  ownerUrl.password = appPassword;
  ownerUrl.pathname = `/${TEST_DB_NAME}`;
  return ownerUrl.toString();
}

export async function bootstrapTestDatabase(): Promise<void> {
  const ownerBaseUrl = process.env.DATABASE_OWNER_URL ?? DEFAULT_OWNER_URL;
  const maintenanceUrl = withDatabase(ownerBaseUrl, "postgres");
  const testOwnerUrl = withDatabase(ownerBaseUrl, TEST_DB_NAME);
  const appPassword = resolveAppPassword();

  const adminSql = postgres(maintenanceUrl, { max: 1 });
  try {
    const existingDb = await adminSql`
      SELECT 1 FROM pg_database WHERE datname = ${TEST_DB_NAME}
    `;
    if (existingDb.length === 0) {
      await adminSql.unsafe(`CREATE DATABASE "${TEST_DB_NAME}"`);
    }

    const existingRole = await adminSql`
      SELECT 1 FROM pg_roles WHERE rolname = 'envel_app'
    `;
    if (existingRole.length === 0) {
      const escapedPassword = appPassword.replace(/'/g, "''");
      await adminSql.unsafe(
        `CREATE ROLE envel_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${escapedPassword}'`,
      );
    }
  } finally {
    await adminSql.end();
  }

  const testOwnerSql = postgres(testOwnerUrl, { max: 1 });
  try {
    const testOwnerDb = drizzle(testOwnerSql);
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const migrationsFolder = path.resolve(currentDir, "../drizzle");
    await migrate(testOwnerDb, { migrationsFolder });

    await testOwnerSql.unsafe(`
      GRANT USAGE ON SCHEMA public TO envel_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO envel_app;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO envel_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO envel_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
        GRANT USAGE, SELECT ON SEQUENCES TO envel_app;
    `);
  } finally {
    await testOwnerSql.end();
  }
}
