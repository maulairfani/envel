import { authUsers, createDb, withUserContext } from "@envel/db";
import { getZbbInvariantAudit } from "../services/budget-query.service.js";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
  return value;
}

async function main(): Promise<void> {
  const ownerUrl = requireEnv("DATABASE_OWNER_URL");
  const appUrl = requireEnv("DATABASE_URL");

  const ownerDb = createDb(ownerUrl);
  const appDb = createDb(appUrl);

  try {
    const users = await ownerDb
      .select({ id: authUsers.id, email: authUsers.email })
      .from(authUsers);

    console.log(`Checking ZBB invariants for ${users.length} user(s)...`);

    let imbalancedCount = 0;

    for (const user of users) {
      const audit = await withUserContext(appDb, user.id, (tx) =>
        getZbbInvariantAudit(tx),
      );

      const balanced = audit.isBalanced && audit.discrepancy === 0;
      if (!balanced) {
        imbalancedCount += 1;
      }

      console.log(
        JSON.stringify({
          userId: user.id,
          email: user.email,
          totalCash: audit.totalCash,
          totalRta: audit.totalRta,
          totalEnvelopes: audit.totalEnvelopes,
          discrepancy: audit.discrepancy,
          isBalanced: audit.isBalanced,
        }),
      );
    }

    console.log(
      `Summary: ${users.length} user(s) checked, ${users.length - imbalancedCount} balanced, ${imbalancedCount} imbalanced.`,
    );

    if (imbalancedCount > 0) {
      process.exitCode = 1;
    }
  } finally {
    await Promise.all([ownerDb.$client.end(), appDb.$client.end()]);
  }
}

main().catch((err: unknown) => {
  console.error("Failed to verify ZBB invariants:", err);
  process.exit(1);
});
