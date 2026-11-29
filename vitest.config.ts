import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: [
            "packages/**/src/**/*.unit.test.ts",
            "apps/**/src/**/*.unit.test.ts",
          ],
          environment: "node",
        },
      },
      {
        test: {
          name: "integration",
          include: [
            "packages/**/src/**/*.integration.test.ts",
            "apps/**/src/**/*.integration.test.ts",
            "apps/**/src/**/*.contract.test.ts",
          ],
          environment: "node",
          globalSetup: ["./vitest.global-setup.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
