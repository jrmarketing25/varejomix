/**
 * Suíte isolada para homologar a Migration 0007 (bootstrap seguro, concorrência simultânea,
 * rate limiting persistente, auditoria imutável e proteção do último administrador).
 * Requer DOCKER_PG_CONTAINER=<nome> ou TEST_DATABASE_URL=<uri local>.
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const ROOT_DIR = process.cwd();
const TEST_02_PATH = path.join(
  ROOT_DIR,
  "supabase",
  "tests",
  "02_admin_bootstrap_security_tests.sql",
);

const dockerContainer = process.env.DOCKER_PG_CONTAINER?.trim() ?? "";
const dbUrl = process.env.TEST_DATABASE_URL?.trim() ?? "";

if (!dockerContainer && !dbUrl) {
  console.log(
    "Nem DOCKER_PG_CONTAINER nem TEST_DATABASE_URL definidos. Testes de bootstrap ignorados.",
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

function runPsqlSync(sqlText, label, extraArgs = []) {
  const { cmd, cmdArgs } = buildPsqlCommand(extraArgs);
  const res = spawnSync(cmd, cmdArgs, { input: sqlText, encoding: "utf8" });
  if (res.status !== 0) {
    console.error(`Falha em ${label}:\n${res.stderr || res.stdout}`);
    process.exit(res.status ?? 1);
  }
  return res.stdout.trim();
}

function runPsqlAsync(sqlCommand) {
  return new Promise((resolve) => {
    const { cmd, cmdArgs } = buildPsqlCommand(["-At", "-F", "|"]);
    const child = spawn(cmd, cmdArgs, { stdio: ["pipe", "pipe", "pipe"] });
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

function assert(cond, msg) {
  if (!cond) {
    console.error(`FALHA DE ASSERÇÃO: ${msg}`);
    process.exit(1);
  }
}

async function main() {
  console.log("=== Executando suíte SQL 02 (Bootstrap, Rate Limit, Auditoria, RBAC) ===");
  const sql02 = fs.readFileSync(TEST_02_PATH, "utf8");
  runPsqlSync(sql02, "02_admin_bootstrap_security_tests.sql");
  console.log("- Suíte transacional 02: OK");

  console.log("=== Executando teste REAL de concorrência do bootstrap (2 conexões) ===");
  runPsqlSync(
    `
    UPDATE public.admin_bootstrap_state
    SET status = 'pending', lock_token = NULL, locked_until = NULL, secret_hash_used = NULL, bootstrapped_user_id = NULL, completed_at = NULL
    WHERE id = true;
    DELETE FROM public.auth_rate_limits WHERE bucket = 'conc_test';
    `,
    "reset estado de concorrência",
  );

  // 2 conexões simultâneas tentando reservar o bootstrap inicial
  const [claimA, claimB] = await Promise.all([
    runPsqlAsync(
      "SELECT claimed, reason, (lock_token IS NOT NULL)::text FROM public.admin_claim_bootstrap('hash_conc', 60);",
    ),
    runPsqlAsync(
      "SELECT claimed, reason, (lock_token IS NOT NULL)::text FROM public.admin_claim_bootstrap('hash_conc', 60);",
    ),
  ]);

  assert(claimA.status === 0 && claimB.status === 0, "Ambas chamadas claim devem retornar sem erro SQL");
  const claims = [claimA.stdout, claimB.stdout];
  const winners = claims.filter((line) => line.startsWith("t|claimed|t"));
  const losers = claims.filter((line) => line.startsWith("f|in_progress|f"));
  assert(
    winners.length === 1 && losers.length === 1,
    `Esperado exatamente 1 vencedor e 1 bloqueado na corrida de bootstrap, obtido: ${JSON.stringify(claims)}`,
  );
  console.log("- Corrida simultânea no bootstrap (2 conexões): OK (1 claimed, 1 bloqueado)");

  // 2 conexões simultâneas testando rate limit persistente sob limite=1
  const [rlA, rlB] = await Promise.all([
    runPsqlAsync("SELECT allowed, remaining FROM public.admin_check_rate_limit('conc_test', 'same_ip', 1, 900);"),
    runPsqlAsync("SELECT allowed, remaining FROM public.admin_check_rate_limit('conc_test', 'same_ip', 1, 900);"),
  ]);
  assert(rlA.status === 0 && rlB.status === 0, "Ambas chamadas rate limit devem retornar sem erro SQL");
  const rls = [rlA.stdout, rlB.stdout];
  assert(
    rls.filter((line) => line.startsWith("t|")).length === 1 &&
      rls.filter((line) => line.startsWith("f|")).length === 1,
    `Esperado exatamente 1 permitido e 1 bloqueado no rate limit simultâneo, obtido: ${JSON.stringify(rls)}`,
  );
  console.log("- Serialização simultânea do rate limit persistente (2 conexões): OK");

  // 2 conexões simultâneas tentando desativar os 2 únicos admins ativos (corrida último admin)
  runPsqlSync(
    `
    INSERT INTO auth.users (id, email)
    VALUES
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'conc-adm-1@local.invalid'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'conc-adm-2@local.invalid')
    ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.admin_users (user_id, role, is_active, granted_by)
    VALUES
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'admin', true, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'admin', true, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1')
    ON CONFLICT (user_id) DO UPDATE SET role = 'admin', is_active = true;
    `,
    "seed corrida ultimo admin",
  );

  const [admA, admB] = await Promise.all([
    runPsqlAsync(
      "SELECT public.admin_update_operator('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'admin', false, NULL, 'ip-c', 'ua-c');",
    ),
    runPsqlAsync(
      "SELECT public.admin_update_operator('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'admin', false, NULL, 'ip-c', 'ua-c');",
    ),
  ]);
  const admSuccesses = [admA, admB].filter((r) => r.status === 0);
  const admBlocked = [admA, admB].filter(
    (r) => r.status !== 0 && r.stderr.includes("LAST_ACTIVE_ADMIN_PROTECTED"),
  );
  assert(
    admSuccesses.length === 1 && admBlocked.length === 1,
    `Esperado exatamente 1 sucesso e 1 bloqueio LAST_ACTIVE_ADMIN_PROTECTED na corrida simultânea, obtido: ${JSON.stringify([admA, admB])}`,
  );
  const remainingAdmins = runPsqlSync(
    "SELECT count(*)::text FROM public.admin_users WHERE role = 'admin' AND is_active = true;",
    "contagem admins ativos pos-corrida",
    ["-At"],
  );
  assert(
    remainingAdmins === "1",
    `Esperado exatamente 1 admin ativo restante após corrida, obtido ${remainingAdmins}`,
  );
  console.log("- Corrida simultânea no último administrador ativo (2 conexões): OK (1 preservado, zero deadlock)");

  // Limpeza do estado transacional reutilizável no banco descartável
  runPsqlSync(
    `
    UPDATE public.admin_bootstrap_state
    SET status = 'pending', lock_token = NULL, locked_until = NULL, secret_hash_used = NULL, bootstrapped_user_id = NULL, compensation_user_id = NULL, completed_at = NULL
    WHERE id = true;
    DELETE FROM public.auth_rate_limits WHERE bucket = 'conc_test';
    `,
    "limpeza pós-teste concorrência",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
