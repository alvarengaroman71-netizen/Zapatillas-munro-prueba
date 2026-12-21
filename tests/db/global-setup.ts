import { execFileSync } from "node:child_process";
import path from "node:path";

// Recrea la base de pruebas antes de correr las pruebas de base de datos.
export default function setup() {
  const db = process.env.ZM_TEST_DB ?? "zm_vitest";
  execFileSync(path.join(__dirname, "../../scripts/db-local-reset.sh"), [db], {
    stdio: "inherit",
    env: { ...process.env, PGHOST: process.env.PGHOST ?? "/tmp", PGPORT: process.env.PGPORT ?? "54329" },
  });
}
