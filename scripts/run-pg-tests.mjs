/**
 * Runner controlado para executar migrations, suíte SQL e testes REAIS de concorrência
 * (2 conexões PostgreSQL simultâneas e independentes) exclusivamente contra banco descartável.
 *
 * Modos suportados:
 * 1) DOCKER_PG_CONTAINER=<nome>  (executa via `docker exec -i <nome> psql -U postgres -d postgres`)
 * 2) TEST_DATABASE_URL=<uri>     (executa via `psql <uri>`, bloqueando hosts remotos/produção)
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

const dockerContainer = process.env.DOCKER_PG_CONTAINER?.trim() ?? "";
const dbUrl = process.env.TEST_DATABASE_URL?.trim() ?? "";

if (!dockerContainer && !dbUrl) {
  console.log(
    "Nem DOCKER_PG_CONTAINER nem TEST_DATABASE_URL definidos. Execução em PostgreSQL descartável ignorada.",
  );
  process.exit(0);
}

if (dbUrl && /hospedeaqui|varejomix\.shop|supabase\.co/i.test(dbUrl)) {
  console.error(
    "BLOQUEIO DE SEGURANÇA: TEST_DATABASE_URL não pode apontar para ambientes remotos/produção.",
  );
  process.exit(1);
}

function buildPsqlCommand(args) {
  if (dockerContainer) {
    return {
      cmd: "docker",
      cmdArgs: [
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
        ...args,
      ],
    };
  }
  return {
    cmd: "psql",
    cmdArgs: [dbUrl, "-v", "ON_ERROR_STOP=1", ...args],
  };
}

function runPsqlSqlSync(sqlText, label, extraArgs = []) {
  const { cmd, cmdArgs } = buildPsqlCommand(extraArgs);
  const result = spawnSync(cmd, cmdArgs, {
    input: sqlText,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    console.error(`Falha em ${label}:\n${result.stderr || result.stdout}`);
    process.exit(result.status ?? 1);
  }
  return result.stdout.trim();
}

function runPsqlFile(filePath, label) {
  console.log(`Executando ${label}...`);
  const sqlText = fs.readFileSync(filePath, "utf8");
  return runPsqlSqlSync(sqlText, label);
}

function runPsqlAsync(sqlCommand) {
  return new Promise((resolve) => {
    const { cmd, cmdArgs } = buildPsqlCommand(["-At", "-F", "|"]);
    const child = spawn(cmd, cmdArgs, {
      stdio: ["pipe", "pipe", "pipe"],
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
      resolve({ status: code ?? 1, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    child.stdin.write(sqlCommand);
    child.stdin.end();
  });
}

function assertCondition(condition, message) {
  if (!condition) {
    console.error(`FALHA DE ASSERÇÃO: ${message}`);
    process.exit(1);
  }
}

async function runConcurrencySuite() {
  console.log("\n=== Iniciando suíte REAL de concorrência (2 conexões simultâneas) ===");

  const locId = "99999999-9999-9999-9999-999999999901";
  const catId = "99999999-9999-9999-9999-999999999902";
  const prodId = "99999999-9999-9999-9999-999999999903";
  const varLastUnit = "99999999-9999-9999-9999-999999999904";
  const varMix = "99999999-9999-9999-9999-999999999905";

  // Setup limpo idempotente para o lote de concorrência
  runPsqlSqlSync(
    `
    BEGIN;
    INSERT INTO public.inventory_locations (id, code, name, postal_code, is_default, is_active)
      VALUES ('${locId}', 'CONC_CD', 'CD Concorrencia', '01001000', false, true)
      ON CONFLICT (code) DO NOTHING;
    INSERT INTO public.categories (id, name, slug, is_active)
      VALUES ('${catId}', 'Cat Conc', 'cat-conc', true)
      ON CONFLICT (slug) DO NOTHING;
    INSERT INTO public.products (id, category_id, name, slug, status)
      VALUES ('${prodId}', '${catId}', 'Prod Conc', 'prod-conc', 'published')
      ON CONFLICT (slug) DO NOTHING;
    INSERT INTO public.product_variants (id, product_id, sku, title, price_cents, weight_grams, height_cm, width_cm, length_cm, is_active)
      VALUES
        ('${varLastUnit}', '${prodId}', 'SKU-CONC-LAST', 'Ultima Unidade', 1990, 200, 5, 5, 5, true),
        ('${varMix}', '${prodId}', 'SKU-CONC-MIX', 'Entrada e Ajuste', 2990, 300, 5, 5, 5, true)
      ON CONFLICT (sku) DO NOTHING;
    SELECT private.stock_entry('${varLastUnit}', '${locId}', 1, 'test', 'CONC-INIT-1', 'idem-conc-init-last', 'Carga inicial ultima unidade');
    SELECT private.stock_entry('${varMix}', '${locId}', 10, 'test', 'CONC-INIT-2', 'idem-conc-init-mix', 'Carga inicial entrada/ajuste');
    COMMIT;
    `,
    "setup de concorrência",
  );

  // Cenário A: Duas reservas simultâneas disputando a última unidade
  const [resLastA, resLastB] = await Promise.all([
    runPsqlAsync(
      `SELECT reservation_id, status, available_qty, applied FROM private.reserve_stock('${varLastUnit}', '${locId}', 1, 300, 'order', 'CONC-LAST-A', 'idem-conc-last-a');`,
    ),
    runPsqlAsync(
      `SELECT reservation_id, status, available_qty, applied FROM private.reserve_stock('${varLastUnit}', '${locId}', 1, 300, 'order', 'CONC-LAST-B', 'idem-conc-last-b');`,
    ),
  ]);
  const lastSuccesses = [resLastA, resLastB].filter((r) => r.status === 0);
  assertCondition(
    lastSuccesses.length === 1,
    `Cenário A: esperado exatamente 1 sucesso na última unidade, obtido ${lastSuccesses.length}.`,
  );
  const winningResId = lastSuccesses[0].stdout.split("|")[0];
  console.log(`- Cenário A (última unidade simultânea): OK (1 aprovada: ${winningResId}, 1 bloqueada)`);

  // Cenário B: Dupla confirmação simultânea da mesma reserva
  const [confA, confB] = await Promise.all([
    runPsqlAsync(
      `SELECT status, physical_qty, reserved_qty, applied FROM private.confirm_reservation('${winningResId}', 'MP-CONC-1', 'idem-conc-conf-1');`,
    ),
    runPsqlAsync(
      `SELECT status, physical_qty, reserved_qty, applied FROM private.confirm_reservation('${winningResId}', 'MP-CONC-1', 'idem-conc-conf-1');`,
    ),
  ]);
  assertCondition(confA.status === 0 && confB.status === 0, "Cenário B: ambas chamadas confirm devem retornar sem erro.");
  const confAppliedCount = [confA, confB].filter((r) => r.stdout.endsWith("|t")).length;
  assertCondition(
    confAppliedCount === 1,
    `Cenário B: esperado exatamente 1 applied=t na dupla confirmação, obtido ${confAppliedCount}.`,
  );
  console.log("- Cenário B (dupla confirmação simultânea): OK (1 aplicada, 1 idempotente)");

  // Cenário C: Duplo cancelamento simultâneo da mesma reserva ativa
  const resForCancelOut = runPsqlSqlSync(
    `SELECT reservation_id FROM private.reserve_stock('${varMix}', '${locId}', 2, 300, 'order', 'CONC-CANC', 'idem-conc-for-cancel');`,
    "reserva para duplo cancelamento",
  );
  const cancelResId = resForCancelOut.split("\n")[2]?.trim() || resForCancelOut.trim();
  const [cancA, cancB] = await Promise.all([
    runPsqlAsync(
      `SELECT status, available_qty, released FROM private.cancel_reservation('${cancelResId}', 'Cancel simultaneo A');`,
    ),
    runPsqlAsync(
      `SELECT status, available_qty, released FROM private.cancel_reservation('${cancelResId}', 'Cancel simultaneo B');`,
    ),
  ]);
  assertCondition(cancA.status === 0 && cancB.status === 0, "Cenário C: ambas chamadas cancel devem retornar sem erro.");
  const cancelReleasedCount = [cancA, cancB].filter((r) => r.stdout.endsWith("|t")).length;
  assertCondition(
    cancelReleasedCount === 1,
    `Cenário C: esperado exatamente 1 released=t no duplo cancelamento, obtido ${cancelReleasedCount}.`,
  );
  console.log("- Cenário C (duplo cancelamento simultâneo): OK (1 liberada, 1 idempotente)");

  // Cenário D: Entrada (+5) e ajuste (-2) simultâneos na mesma variante
  const [entRes, adjRes] = await Promise.all([
    runPsqlAsync(
      `SELECT physical_qty, applied FROM private.stock_entry('${varMix}', '${locId}', 5, 'purchase', 'NF-CONC-5', 'idem-conc-ent-5', 'Entrada concorrente +5');`,
    ),
    runPsqlAsync(
      `SELECT physical_qty, applied FROM private.stock_adjustment('${varMix}', '${locId}', -2, 'audit', 'ADJ-CONC-2', 'idem-conc-adj-2', 'Ajuste concorrente -2');`,
    ),
  ]);
  assertCondition(entRes.status === 0 && adjRes.status === 0, "Cenário D: entrada e ajuste simultâneos falharam.");
  console.log("- Cenário D (entrada +5 e ajuste -2 simultâneos): OK (sem lost update)");

  // Cenário E: Idempotency keys repetidas simultaneamente em reserve_stock
  const [idemA, idemB] = await Promise.all([
    runPsqlAsync(
      `SELECT reservation_id, applied FROM private.reserve_stock('${varMix}', '${locId}', 1, 300, 'order', 'CONC-IDEM', 'idem-conc-repeat');`,
    ),
    runPsqlAsync(
      `SELECT reservation_id, applied FROM private.reserve_stock('${varMix}', '${locId}', 1, 300, 'order', 'CONC-IDEM', 'idem-conc-repeat');`,
    ),
  ]);
  assertCondition(idemA.status === 0 && idemB.status === 0, "Cenário E: idempotência simultânea falhou.");
  const [idA, appA] = idemA.stdout.split("|");
  const [idB, appB] = idemB.stdout.split("|");
  assertCondition(idA === idB && [appA, appB].filter((v) => v === "t").length === 1, "Cenário E: esperado mesmo reservation_id e apenas 1 applied=t.");
  console.log("- Cenário E (idempotency_key repetida simultaneamente): OK");

  // Cenário F: Auditoria global de saldos e ledger (zero negativos e soma dos deltas == saldo físico)
  const auditOut = runPsqlSqlSync(
    `
    SELECT
      (SELECT count(*) FROM public.inventory_balances WHERE physical_qty < 0 OR reserved_qty < 0 OR reserved_qty > physical_qty OR available_qty < 0) AS invalid_balances,
      (SELECT physical_qty FROM public.inventory_balances WHERE variant_id = '${varLastUnit}' AND location_id = '${locId}') AS last_phys,
      (SELECT physical_qty FROM public.inventory_balances WHERE variant_id = '${varMix}' AND location_id = '${locId}') AS mix_phys,
      (SELECT reserved_qty FROM public.inventory_balances WHERE variant_id = '${varMix}' AND location_id = '${locId}') AS mix_resv,
      (SELECT COALESCE(sum(quantity_delta), 0) FROM public.stock_movements WHERE variant_id = '${varMix}' AND location_id = '${locId}') AS mix_ledger_sum;
    `,
    "auditoria final de concorrência",
  );
  const lastLine = auditOut.split(/\r?\n/).find((l) => /^\s*\d+\s*\|/.test(l)) || "";
  // Re-run with -At for clean parsing
  const cleanAudit = await runPsqlAsync(
    `
    SELECT
      (SELECT count(*) FROM public.inventory_balances WHERE physical_qty < 0 OR reserved_qty < 0 OR reserved_qty > physical_qty OR available_qty < 0),
      (SELECT physical_qty FROM public.inventory_balances WHERE variant_id = '${varLastUnit}' AND location_id = '${locId}'),
      (SELECT physical_qty FROM public.inventory_balances WHERE variant_id = '${varMix}' AND location_id = '${locId}'),
      (SELECT reserved_qty FROM public.inventory_balances WHERE variant_id = '${varMix}' AND location_id = '${locId}'),
      (SELECT COALESCE(sum(quantity_delta), 0) FROM public.stock_movements WHERE variant_id = '${varMix}' AND location_id = '${locId}');
    `,
  );
  const [invalidBalances, lastPhys, mixPhys, mixResv, mixLedgerSum] =
    cleanAudit.stdout.split("|");
  assertCondition(invalidBalances === "0", `Saldo inválido encontrado: ${invalidBalances}`);
  assertCondition(lastPhys === "0", `Esperado lastPhys=0, obtido ${lastPhys}`);
  assertCondition(mixPhys === "13", `Esperado mixPhys=13 (10+5-2), obtido ${mixPhys}`);
  assertCondition(mixResv === "1", `Esperado mixResv=1, obtido ${mixResv}`);
  assertCondition(
    mixLedgerSum === mixPhys,
    `Ledger (${mixLedgerSum}) diverge do saldo físico (${mixPhys}).`,
  );
  console.log(
    `- Cenário F (auditoria global): OK (invalid_balances=${invalidBalances}, last_phys=${lastPhys}, mix_phys=${mixPhys}, mix_resv=${mixResv}, ledger_sum=${mixLedgerSum}; ${lastLine ? "verificado" : "ok"})`,
  );
}

async function main() {
  if (process.env.APPLY_BOOTSTRAP === "1") {
    runPsqlFile(BOOTSTRAP_SQL_PATH, "bootstrap Supabase stubs em banco descartável");
  }

  if (process.env.APPLY_MIGRATIONS_ATOMIC === "1") {
    const migrations = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const combinedSql = migrations
      .map((file) => fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"))
      .join("\n\n");
    console.log(
      `Aplicando ${migrations.length} migrations em transação única (--single-transaction)...`,
    );
    runPsqlSqlSync(combinedSql, "migrations em transação única", [
      "--single-transaction",
    ]);
  } else if (process.env.APPLY_MIGRATIONS === "1") {
    const migrations = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const file of migrations) {
      runPsqlFile(path.join(MIGRATIONS_DIR, file), `migration ${file}`);
    }
  }

  runPsqlFile(TEST_SQL_PATH, "suíte SQL de schema, RLS, rollback, idempotência e imutabilidade");
  await runConcurrencySuite();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
