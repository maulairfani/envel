import { bootstrapTestDatabase } from "./packages/db/src/test-bootstrap.js";

export async function setup(): Promise<void> {
  await bootstrapTestDatabase();
}
