import { Hono } from "hono";
import {
  dateRangeSchema,
  getCategorySpending,
  getCategoryEnvelopeMatrix,
  getIncomeVsExpenseSummary,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

export function createAnalyticsRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/categories", async (c) => {
    const userId = c.get("userId");
    const range = dateRangeSchema.parse({
      fromDate: c.req.query("from"),
      toDate: c.req.query("to"),
    });
    const groupBy = c.req.query("groupBy");

    const data = await withUserContext(db, userId, async (tx) => {
      const categories = await getCategorySpending(tx, range);
      if (groupBy === "envelope") {
        const matrix = await getCategoryEnvelopeMatrix(tx, range);
        return { categories, matrix };
      }
      return { categories };
    });

    return c.json({ data });
  });

  app.get("/cashflow", async (c) => {
    const userId = c.get("userId");
    const range = dateRangeSchema.parse({
      fromDate: c.req.query("from"),
      toDate: c.req.query("to"),
    });

    const data = await withUserContext(db, userId, (tx) =>
      getIncomeVsExpenseSummary(tx, range),
    );
    return c.json({ data });
  });

  return app;
}
