import { and, asc, eq, sql } from "drizzle-orm";
import { categories, transactions, type DbTx } from "@envel/db";
import { ConflictError, NotFoundError, ValidationError } from "../errors.js";
import type {
  CategoryKind,
  CreateCategoryInput,
  UpdateCategoryInput,
} from "../schemas.js";

export async function listCategories(
  tx: DbTx,
  options: { kind?: CategoryKind; includeArchived?: boolean } = {},
) {
  const { kind, includeArchived = false } = options;
  const conditions = [];
  if (kind) {
    conditions.push(eq(categories.kind, kind));
  }
  if (!includeArchived) {
    conditions.push(eq(categories.isArchived, false));
  }

  return tx
    .select()
    .from(categories)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

export async function getCategoryById(tx: DbTx, id: string) {
  const [category] = await tx
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .limit(1);

  if (!category) {
    throw new NotFoundError(`Category ${id} not found`);
  }
  return category;
}

async function validateParentCategory(
  tx: DbTx,
  parentId: string,
  expectedKind: CategoryKind,
  selfId?: string,
) {
  if (selfId && parentId === selfId) {
    throw new ValidationError("Category cannot be its own parent");
  }
  const parent = await getCategoryById(tx, parentId);
  if (parent.isArchived) {
    throw new ValidationError("Parent category is archived");
  }
  if (parent.kind !== expectedKind) {
    throw new ValidationError(
      `Parent category kind (${parent.kind}) must match category kind (${expectedKind})`,
    );
  }
  if (parent.parentId !== null) {
    throw new ValidationError(
      "Categories support at most 1 level of nesting (parent cannot have a parent)",
    );
  }
}

export async function createCategory(
  tx: DbTx,
  userId: string,
  input: CreateCategoryInput,
) {
  if (input.parentId) {
    await validateParentCategory(tx, input.parentId, input.kind);
  }

  const [created] = await tx
    .insert(categories)
    .values({
      userId,
      name: input.name,
      kind: input.kind,
      parentId: input.parentId ?? null,
      icon: input.icon ?? null,
      color: input.color ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning();

  return created!;
}

export async function updateCategory(
  tx: DbTx,
  id: string,
  input: UpdateCategoryInput,
) {
  const existing = await getCategoryById(tx, id);

  if (input.parentId !== undefined && input.parentId !== null) {
    await validateParentCategory(tx, input.parentId, existing.kind, id);
    const [childRef] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(categories)
      .where(eq(categories.parentId, id));
    if (childRef && childRef.count > 0) {
      throw new ValidationError(
        "Category with children cannot become a child category",
      );
    }
  }

  const [updated] = await tx
    .update(categories)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    })
    .where(eq(categories.id, id))
    .returning();

  return updated!;
}

export async function archiveCategory(
  tx: DbTx,
  id: string,
  archived = true,
) {
  await getCategoryById(tx, id);
  const [updated] = await tx
    .update(categories)
    .set({ isArchived: archived })
    .where(eq(categories.id, id))
    .returning();

  return updated!;
}

export async function deleteCategory(tx: DbTx, id: string) {
  await getCategoryById(tx, id);

  const [txRef] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(transactions)
    .where(eq(transactions.categoryId, id));

  if (txRef && txRef.count > 0) {
    throw new ConflictError(
      "Cannot delete category referenced by transactions; archive it instead.",
      { categoryId: id, transactionCount: txRef.count },
    );
  }

  const [childRef] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(categories)
    .where(eq(categories.parentId, id));

  if (childRef && childRef.count > 0) {
    throw new ConflictError(
      "Cannot delete category that has child categories; remove or reassign children first.",
      { categoryId: id, childCount: childRef.count },
    );
  }

  const [deleted] = await tx
    .delete(categories)
    .where(eq(categories.id, id))
    .returning();

  return deleted!;
}
