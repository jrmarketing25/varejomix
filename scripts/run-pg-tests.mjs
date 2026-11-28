/**
 * Runner controlado para executar bootstrap de teste, migrations, suíte SQL e teste real de concorrência
 * exclusivamente contra um PostgreSQL descartável (nunca contra HospedeAqui/produção).
 *
 * Pré-requisitos para execução real:
 * - Banco PostgreSQL descartável acessível via TEST_DATABASE_URL (ex.: contêiner postgres:17 local).
 * - Binário `psql` disponível no PATH.
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const ROOT_DIR = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT_DIR, "supabase", "migrations");
const BOOTSTRAP_SQL_PATH = path.join(
  ROOT_DIR,
  "supabase",
  "tests",
  "00_bootstrap_disposable_supabase_stubs.sql",
);
const TEST_SQL_PATH = path.join(
  ROOT_DIR,
  "supabase",
  "tests",
  "01_schema_rls_inventory_tests.sql",
);

const dbUrl = process.env.TEST_DATABASE_URL?.trim();

if (!dbUrl) {
  console.log("TEST_DATABASE_URL não definida. Execução em PostgreSQL descartável ignorada.");
  console.log("Configure TEST_DATABASE_URL apontando para um PostgreSQL descartável local para rodar este teste.");
  process.exit(0);
}

if (/hospedeaqui|varejomix\.shop|supabase\.co/i.test(dbUrl)) {
  console.error("BLOQUEIO DE SEGURANÇA: TEST_DATABASE_URL não pode apontar para ambientes remotos/produção.");
  process.exit(1);
}

function runPsqlFile(filePath, label) {
  console.log(`Executando ${label}...`);
  const result = spawnSync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1", "-f", filePath], {
    stdio: "inherit",
  });
  if (result.status !== 0) {
    console.error(`Falha em ${label}.`);
    process.exit(result.status ?? 1);
  }
}

function runPsqlAsync(sqlCommand) {
  return new Promise((resolve) => {
    const child = spawn("psql", [dbUrl, "-v", "ON_ERROR_STOP=1", "-c", sqlCommand], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => {
      resolve({ status: code ?? 1, stdout, stderr });
    });
  });
}

async function runConcurrencyTest() {
  console.log("Executando teste de concorrência com 2 conexões simultâneas na última unidade...");

  const setupSql = `
    BEGIN;
    INSERT INTO public.inventory_locations (id, code, name, postal_code, is_default, is_active)
      VALUES ('99999999-9999-9999-9999-999999999901', 'CONC_CD', 'CD Concorrencia', '01001000', false, true)
      ON CONFLICT (code) DO NOTHING;
    INSERT INTO public.categories (id, name, slug, is_active)
      VALUES ('99999999-9999-9999-9999-999999999902', 'Cat Conc', 'cat-conc', true)
      ON CONFLICT (slug) DO NOTHING;
    INSERT INTO public.products (id, category_id, name, slug, status)
      VALUES ('99999999-9999-9999-9999-999999999903', '99999999-9999-9999-9999-999999999902', 'Prod Conc', 'prod-conc', 'published')
      ON CONFLICT (slug) DO NOTHING;
    INSERT INTO public.product_variants (id, product_id, sku, title, price_cents, weight_grams, height_cm, width_cm, length_cm, is_active)
      VALUES ('99999999-9999-9999-9999-999999999904', '99999999-9999-9999-9999-999999999903', 'SKU-CONC-1', 'Unico', 1990, 200, 5, 5, 5, true)
      ON CONFLICT (sku) DO NOTHING;
    SELECT private.stock_entry('99999999-9999-9999-9999-999999999904', '99999999-9999-9999-9999-999999999901', 1, 'test', 'CONC-INIT', 'idem-conc-init', 'Carga teste concorrencia');
    COMMIT;
  `;

  const setupRes = await runPsqlAsync(setupSql);
  if (setupRes.status !== 0) {
    console.error("Falha ao preparar cenário de concorrência:", setupRes.stderr);
    process.exit(1);
  }

  const reserve1 = `SELECT * FROM private.reserve_stock('99999999-9999-9999-9999-999999999904', '99999999-9999-9999-9999-999999999901', 1, 300, 'order', 'CONC-A', 'idem-conc-a');`;
  const reserve2 = `SELECT * FROM private.reserve_stock('99999999-9999-9999-9999-999999999904', '99999999-9999-9999-9999-999999999901', 1, 300, 'order', 'CONC-B', 'idem-conc-b');`;

  const [resA, resB] = await Promise.all([
    runPsqlAsync(reserve1),
    runPsqlAsync(reserve2),
  ]);

  const successes = [resA, resB].filter((r) => r.status === 0).length;
  if (successes !== 1) {
    console.error(`Esperado exatamente 1 sucesso em concorrência, obtido ${successes}.`);
    process.exit(1);
  }

  console.log("Concorrência validada: exatamente 1 reserva aprovada e 1 bloqueada sem overselling.");
}

async function main() {
  if (process.env.SKIP_BOOTSTRAP !== "1") {
    runPsqlFile(BOOTSTRAP_SQL_PATH, "bootstrap Supabase stubs em banco descartável");
  }

  const migrations = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const file of migrations) {
    runPsqlFile(path.join(MIGRATIONS_DIR, file), `migration ${file}`);
  }

  runPsqlFile(TEST_SQL_PATH, "suíte SQL de schema, RLS, idempotência e imutabilidade");
  await runConcurrencyTest();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
