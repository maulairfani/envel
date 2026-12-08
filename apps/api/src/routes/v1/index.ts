import { Hono } from "hono";
import type { Db } from "@envel/db";
import type { Auth } from "../../auth.js";
import { requireSessionAuth, type AppEnv } from "../../middleware/auth.js";
import { createAccountRoutes } from "./accounts.js";
import { createAllocationRoutes } from "./allocations.js";
import { createAnalyticsRoutes } from "./analytics.js";
import { createCategoryRoutes } from "./categories.js";
import {
  createEnvelopeGroupRoutes,
  createEnvelopeRoutes,
} from "./envelopes.js";
import { createGoalRoutes } from "./goals.js";
import { createSettingsRoutes } from "./settings.js";
import { createScheduledPaymentRoutes } from "./scheduled-payments.js";
import { createTransactionRoutes } from "./transactions.js";
import { createWorkspaceRoutes } from "./workspace.js";

export function createV1Router(db: Db, auth: Auth) {
  const v1 = new Hono<AppEnv>();

  v1.use("*", requireSessionAuth(auth));

  v1.route("/workspace", createWorkspaceRoutes(db));
  v1.route("/settings", createSettingsRoutes(db));
  v1.route("/accounts", createAccountRoutes(db));
  v1.route("/categories", createCategoryRoutes(db));
  v1.route("/envelope-groups", createEnvelopeGroupRoutes(db));
  v1.route("/envelopes", createEnvelopeRoutes(db));
  v1.route("/goals", createGoalRoutes(db));
  v1.route("/transactions", createTransactionRoutes(db));
  v1.route("/scheduled-payments", createScheduledPaymentRoutes(db));
  v1.route("/allocations", createAllocationRoutes(db));
  v1.route("/analytics", createAnalyticsRoutes(db));

  return v1;
}
