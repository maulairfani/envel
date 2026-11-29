import { Hono } from "hono";
import {
  deleteTransaction,
  getTransactionById,
  listTransactions,
  listTransactionsFilterSchema,
  recordExpense,
  recordExpenseSchema,
  recordIncome,
  recordIncomeSchema,
  recordTransfer,
  recordTransferSchema,
  updateTransaction,
  updateTransactionSchema,
  uuidSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

export function createTransactionRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const rawLimit = c.req.query("limit");
    const rawOffset = c.req.query("offset");

    const filter = listTransactionsFilterSchema.parse({
      fromDate: c.req.query("fromDate") || undefined,
      toDate: c.req.query("toDate") || undefined,
      type: c.req.query("type") || undefined,
      accountId: c.req.query("accountId") || undefined,
      categoryId: c.req.query("categoryId") || undefined,
      envelopeId: c.req.query("envelopeId") || undefined,
      search: c.req.query("search") || undefined,
      limit: rawLimit !== undefined ? Number(rawLimit) : undefined,
      offset: rawOffset !== undefined ? Number(rawOffset) : undefined,
    });

    const data = await withUserContext(db, userId, (tx) =>
      listTransactions(tx, filter),
    );
    return c.json({ data });
  });

  app.get("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      getTransactionById(tx, id),
    );
    return c.json({ data });
  });

  app.post("/expense", async (c) => {
    const userId = c.get("userId");
    const body = recordExpenseSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      recordExpense(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.post("/income", async (c) => {
    const userId = c.get("userId");
    const body = recordIncomeSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      recordIncome(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.post("/transfer", async (c) => {
    const userId = c.get("userId");
    const body = recordTransferSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      recordTransfer(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = updateTransactionSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateTransaction(tx, id, body),
    );
    return c.json({ data });
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      deleteTransaction(tx, id),
    );
    return c.json({ data });
  });

  return app;
}
