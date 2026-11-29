import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export function createDb(connectionString: string) {
  const client = postgres(connectionString);
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;
export type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Executes `fn` inside a transaction with transaction-local `app.user_id` set
 * so PostgreSQL Row-Level Security (RLS) policies scope all domain queries
 * to `userId`.
 */
export async function withUserContext<T>(
  db: Db,
  userId: string,
  fn: (tx: DbTx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}
