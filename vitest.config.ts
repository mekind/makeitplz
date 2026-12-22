import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    pool: "forks",
    execArgv: ["--experimental-sqlite"],
    testTimeout: 20000,
    include: ["test/**/*.spec.ts"],
  },
});
