import { defineConfig } from "vitest/config";

// Pruebas de base de datos: PostgreSQL 16 real con las migraciones del proyecto.
export default defineConfig({
  test: {
    include: ["tests/db/**/*.test.ts"],
    globalSetup: ["tests/db/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 120000,
  },
});
