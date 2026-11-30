/**
 * Suíte completa contra PostgreSQL descartável (0001..0008 + suítes SQL 01..03 + concorrência real).
 * Requer DOCKER_PG_CONTAINER=<nome> (nunca apontar para produção/HospedeAqui).
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const ROOT_DIR = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT_DIR, "supabase", "migrations");
const TESTS_DIR = path.join(ROOT_DIR, "supabase", "tests");

const dockerContainer = process.env.DOCKER_PG_CONTAINER?.trim() ?? "";

if (!dockerContainer) {
  console.log("DOCKER_PG_CONTAINER não definido. Testes comerciais descartáveis ignorados.");
  process.exit(0);
}

if (/hospedeaqui|0088dcc3|7e5dd90e/i.test(dockerContainer)) {
  console.error("BLOQUEIO DE SEGURANÇA: DOCKER_PG_CONTAINER não pode apontar para contêineres remotos.");
  process.exit(1);
}

function runPsqlSync(sqlText, label, extraArgs = []) {
  const res = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      dockerContainer,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      ...extraArgs,
    ],
    { input: sqlText, encoding: "utf8" },
  );
  if (res.status !== 0) {
    console.error(`Falha em ${label}:\n${res.stderr || res.stdout}`);
    process.exit(res.status ?? 1);
  }
  return res.stdout.trim();
}

function runPsqlAsync(sqlText) {
  return new Promise((resolve) => {
    const child = spawn(
      "docker",
      [
        "exec",
        "-i",
        dockerContainer,
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-At",
        "-F",
        "|",
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => {
      resolve({ status: code ?? 1, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    child.stdin.write(sqlText);
    child.stdin.end();
  });
}

async function runConcurrencyTests() {
  console.log("Preparando fixture de concorrência comercial e estoque...");
  const fixtureRaw = runPsqlSync(
    `
    WITH adm AS (
      INSERT INTO auth.users (id, email)
      VALUES ('99999999-9999-4999-8999-999999999901', 'conc-admin@varejomix.test')
      ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email
      RETURNING id
    ),
    adm_role AS (
      INSERT INTO public.admin_users (user_id, role, is_active)
      SELECT id, 'admin', true FROM adm
      ON CONFLICT (user_id) DO UPDATE SET role = 'admin', is_active = true
      RETURNING user_id
    ),
    cat AS (
      INSERT INTO public.categories (name, slug)
      VALUES ('Concorrencia Cat', 'concorrencia-cat-08')
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    ),
    prod AS (
      INSERT INTO public.products (category_id, name, slug, status)
      SELECT id, 'Produto Concorrencia', 'produto-concorrencia-08', 'published' FROM cat
      RETURNING id
    ),
    var AS (
      INSERT INTO public.product_variants (
        product_id, sku, title, price_cents, weight_grams, height_cm, width_cm, length_cm
      )
      SELECT id, 'CONC-SKU-08', 'Padrão', 15000, 300, 10, 10, 10 FROM prod
      RETURNING id
    ),
    loc AS (
      SELECT id FROM public.admin_create_inventory_location(
        'CD-CONC', 'CD Concorrencia', '01001000', true, true, '99999999-9999-4999-8999-999999999901'
      )
    )
    SELECT adm_role.user_id || '|' || prod.id || '|' || var.id || '|' || loc.id
    FROM adm_role, prod, var, loc;
    `,
    "fixture concorrência",
    ["-At"],
  );

  const [adminId, prodId, varId, locId] = fixtureRaw.split("|");
  if (!adminId || !prodId || !varId || !locId) {
    throw new Error(`Fixture inválida: ${fixtureRaw}`);
  }

  console.log("Teste 1: Concorrência em public.admin_stock_entry com mesma idempotency_key...");
  const sameIdemSql = `SELECT movement_id, physical_qty, applied FROM public.admin_stock_entry('${varId}', '${locId}', 10, 'purchase_order', 'NF-CONC-1', 'same-idem-key-08', 'Entrada concorrente idempotente', '${adminId}');`;
  const [e1, e2] = await Promise.all([runPsqlAsync(sameIdemSql), runPsqlAsync(sameIdemSql)]);
  if (e1.status !== 0 || e2.status !== 0) {
    throw new Error(`Falha na concorrência idempotente: ${e1.stderr || e2.stderr}`);
  }
  const appliedFlags = [e1.stdout.split("|")[2], e2.stdout.split("|")[2]];
  const appliedCount = appliedFlags.filter((v) => v === "t").length;
  if (appliedCount !== 1) {
    throw new Error(`Esperado exatamente 1 applied=t na mesma chave, obtido: ${appliedFlags.join(",")}`);
  }

  console.log("Teste 2: Concorrência paralela em admin_stock_entry com chaves distintas (sem lost update)...");
  const [d1, d2] = await Promise.all([
    runPsqlAsync(
      `SELECT physical_qty FROM public.admin_stock_entry('${varId}', '${locId}', 7, 'purchase_order', 'NF-A', 'diff-idem-key-a-08', 'Lote A', '${adminId}');`,
    ),
    runPsqlAsync(
      `SELECT physical_qty FROM public.admin_stock_entry('${varId}', '${locId}', 8, 'purchase_order', 'NF-B', 'diff-idem-key-b-08', 'Lote B', '${adminId}');`,
    ),
  ]);
  if (d1.status !== 0 || d2.status !== 0) {
    throw new Error(`Falha no incremento paralelo: ${d1.stderr || d2.stderr}`);
  }
  const finalQty = runPsqlSync(
    `SELECT physical_qty FROM public.inventory_balances WHERE variant_id = '${varId}' AND location_id = '${locId}';`,
    "verifica saldo final",
    ["-At"],
  );
  if (finalQty !== "25") {
    throw new Error(`Lost update detectado! Saldo esperado = 25 (10 + 7 + 8), obtido = ${finalQty}`);
  }

  console.log("Teste 3: Concorrência otimista em public.products (version=1)...");
  const [u1, u2] = await Promise.all([
    runPsqlAsync(
      `UPDATE public.products SET name = 'Edit A' WHERE id = '${prodId}' AND version = 1 RETURNING version;`,
    ),
    runPsqlAsync(
      `UPDATE public.products SET name = 'Edit B' WHERE id = '${prodId}' AND version = 1 RETURNING version;`,
    ),
  ]);
  const updatedSuccesses = [u1.stdout, u2.stdout].filter((out) => out === "2").length;
  if (updatedSuccesses !== 1) {
    throw new Error(`Controle otimista falhou: esperado 1 vencedor com version=2, saídas: ${u1.stdout} | ${u2.stdout}`);
  }

  console.log("OK: Todos os testes paralelos de concorrência (idempotência, saldo e versão otimista) passaram.");
}

async function main() {
  runPsqlSync(fs.readFileSync(path.join(TESTS_DIR, "00_bootstrap_disposable_supabase_stubs.sql"), "utf8"), "stubs");

  const migrationFiles = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of migrationFiles) {
    runPsqlSync(fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"), file, ["--single-transaction"]);
  }

  for (const testFile of [
    "01_schema_rls_inventory_tests.sql",
    "02_admin_bootstrap_security_tests.sql",
    "03_catalog_commercial_and_inventory_tests.sql",
  ]) {
    runPsqlSync(fs.readFileSync(path.join(TESTS_DIR, testFile), "utf8"), testFile);
  }

  await runConcurrencyTests();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
