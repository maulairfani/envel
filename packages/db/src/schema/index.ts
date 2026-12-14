import { relations } from "drizzle-orm";
import {
  authAccounts,
  authOauthAccessTokens,
  authOauthClients,
  authOauthConsents,
  authOauthRefreshTokens,
  authSessions,
  authUsers,
} from "./auth.js";
import {
  accounts,
  budgetAllocations,
  categories,
  envelopeGroups,
  envelopes,
  goals,
  scheduledPaymentOccurrences,
  scheduledPayments,
  transactions,
} from "./domain.js";

export * from "./auth.js";
export * from "./domain.js";

export const authUsersRelations = relations(authUsers, ({ many }) => ({
  sessions: many(authSessions),
  authAccounts: many(authAccounts),
  oauthClients: many(authOauthClients),
  oauthRefreshTokens: many(authOauthRefreshTokens),
  oauthAccessTokens: many(authOauthAccessTokens),
  oauthConsents: many(authOauthConsents),
  accounts: many(accounts),
  categories: many(categories),
  envelopeGroups: many(envelopeGroups),
  envelopes: many(envelopes),
  transactions: many(transactions),
  budgetAllocations: many(budgetAllocations),
  scheduledPayments: many(scheduledPayments),
  scheduledPaymentOccurrences: many(scheduledPaymentOccurrences),
  goals: many(goals),
}));

export const accountsRelations = relations(accounts, ({ one, many }) => ({
  user: one(authUsers, {
    fields: [accounts.userId],
    references: [authUsers.id],
  }),
  transactions: many(transactions, { relationName: "account" }),
  incomingTransfers: many(transactions, { relationName: "transferAccount" }),
  scheduledPayments: many(scheduledPayments, {
    relationName: "scheduledPaymentAccount",
  }),
  scheduledTransfers: many(scheduledPayments, {
    relationName: "scheduledPaymentTransferAccount",
  }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  user: one(authUsers, {
    fields: [categories.userId],
    references: [authUsers.id],
  }),
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
    relationName: "categoryParent",
  }),
  children: many(categories, { relationName: "categoryParent" }),
  transactions: many(transactions),
  scheduledPayments: many(scheduledPayments),
}));

export const envelopeGroupsRelations = relations(
  envelopeGroups,
  ({ one, many }) => ({
    user: one(authUsers, {
      fields: [envelopeGroups.userId],
      references: [authUsers.id],
    }),
    envelopes: many(envelopes),
  }),
);

export const envelopesRelations = relations(envelopes, ({ one, many }) => ({
  user: one(authUsers, {
    fields: [envelopes.userId],
    references: [authUsers.id],
  }),
  group: one(envelopeGroups, {
    fields: [envelopes.groupId],
    references: [envelopeGroups.id],
  }),
  transactions: many(transactions),
  allocationsFrom: many(budgetAllocations, { relationName: "fromEnvelope" }),
  allocationsTo: many(budgetAllocations, { relationName: "toEnvelope" }),
  scheduledPayments: many(scheduledPayments),
  convertedGoals: many(goals),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(authUsers, {
    fields: [transactions.userId],
    references: [authUsers.id],
  }),
  account: one(accounts, {
    fields: [transactions.accountId],
    references: [accounts.id],
    relationName: "account",
  }),
  transferAccount: one(accounts, {
    fields: [transactions.transferAccountId],
    references: [accounts.id],
    relationName: "transferAccount",
  }),
  category: one(categories, {
    fields: [transactions.categoryId],
    references: [categories.id],
  }),
  envelope: one(envelopes, {
    fields: [transactions.envelopeId],
    references: [envelopes.id],
  }),
  scheduledOccurrence: one(scheduledPaymentOccurrences, {
    fields: [transactions.id],
    references: [scheduledPaymentOccurrences.transactionId],
  }),
}));

export const budgetAllocationsRelations = relations(
  budgetAllocations,
  ({ one }) => ({
    user: one(authUsers, {
      fields: [budgetAllocations.userId],
      references: [authUsers.id],
    }),
    fromEnvelope: one(envelopes, {
      fields: [budgetAllocations.fromEnvelopeId],
      references: [envelopes.id],
      relationName: "fromEnvelope",
    }),
    toEnvelope: one(envelopes, {
      fields: [budgetAllocations.toEnvelopeId],
      references: [envelopes.id],
      relationName: "toEnvelope",
    }),
  }),
);

export const scheduledPaymentsRelations = relations(
  scheduledPayments,
  ({ one, many }) => ({
    user: one(authUsers, {
      fields: [scheduledPayments.userId],
      references: [authUsers.id],
    }),
    account: one(accounts, {
      fields: [scheduledPayments.accountId],
      references: [accounts.id],
      relationName: "scheduledPaymentAccount",
    }),
    transferAccount: one(accounts, {
      fields: [scheduledPayments.transferAccountId],
      references: [accounts.id],
      relationName: "scheduledPaymentTransferAccount",
    }),
    category: one(categories, {
      fields: [scheduledPayments.categoryId],
      references: [categories.id],
    }),
    envelope: one(envelopes, {
      fields: [scheduledPayments.envelopeId],
      references: [envelopes.id],
    }),
    occurrences: many(scheduledPaymentOccurrences),
  }),
);

export const scheduledPaymentOccurrencesRelations = relations(
  scheduledPaymentOccurrences,
  ({ one }) => ({
    user: one(authUsers, {
      fields: [scheduledPaymentOccurrences.userId],
      references: [authUsers.id],
    }),
    scheduledPayment: one(scheduledPayments, {
      fields: [scheduledPaymentOccurrences.scheduledPaymentId],
      references: [scheduledPayments.id],
    }),
    transaction: one(transactions, {
      fields: [scheduledPaymentOccurrences.transactionId],
      references: [transactions.id],
    }),
  }),
);

export const goalsRelations = relations(goals, ({ one }) => ({
  user: one(authUsers, {
    fields: [goals.userId],
    references: [authUsers.id],
  }),
  convertedEnvelope: one(envelopes, {
    fields: [goals.convertedEnvelopeId],
    references: [envelopes.id],
  }),
}));
