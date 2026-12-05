export const queryKeys = {
  session: ["session"] as const,
  settings: ["settings"] as const,
  workspace: (period: string) => ["workspace", period] as const,
  accounts: ["accounts"] as const,
  categories: ["categories"] as const,
  envelopes: ["envelopes"] as const,
  transactions: (filters?: Record<string, unknown>) =>
    ["transactions", filters ?? {}] as const,
};
