import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT_DIR, "supabase", "migrations");
const TESTS_DIR = path.join(ROOT_DIR, "supabase", "tests");

const EXPECTED_PUBLIC_TABLES = [
  "admin_users",
  "admin_bootstrap_state",
  "auth_rate_limits",
  "admin_audit_logs",
  "categories",
  "brands",
  "products",
  "product_variants",
  "product_images",
  "inventory_locations",
  "inventory_balances",
  "stock_movements",
  "stock_reservations",
];

const EXPECTED_PRIVATE_FUNCTIONS = [
  "private.has_admin_role",
  "private.stock_entry",
  "private.stock_adjustment",
  "private.reserve_stock",
  "private.confirm_reservation",
  "private.cancel_reservation",
  "private.release_expired_reservations",
];

const EXPECTED_SERVER_ONLY_PUBLIC_FUNCTIONS = [
  "public.admin_check_rate_limit",
  "public.admin_record_audit_log",
  "public.admin_claim_bootstrap",
  "public.admin_complete_bootstrap",
  "public.admin_release_bootstrap_lock",
  "public.admin_mark_bootstrap_compensation_failed",
  "public.admin_create_operator_link",
  "public.admin_update_operator",
  "public.admin_create_inventory_location",
  "public.admin_stock_entry",
  "public.admin_stock_adjustment",
];

function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--.*$/gm, "");
}

function stripDollarQuotedBodies(sql) {
  return sql.replace(/\$\$[\s\S]*?\$\$|\$[a-zA-Z_][a-zA-Z0-9_]*\$[\s\S]*?\$[a-zA-Z_][a-zA-Z0-9_]*\$/g, " ");
}

function checkBalancedDelimiters(fileName, sql) {
  const errors = [];
  const cleaned = stripSqlComments(sql);

  const dollarTags = cleaned.match(/\$\$|\$[a-zA-Z_][a-zA-Z0-9_]*\$/g) ?? [];
  const tagCounts = new Map();
  for (const tag of dollarTags) {
    tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  for (const [tag, count] of tagCounts.entries()) {
    if (count % 2 !== 0) {
      errors.push(`${fileName}: delimitador ${tag} desbalanceado (${count} ocorrências).`);
    }
  }

  let depth = 0;
  let inSingleQuote = false;
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === "'" && cleaned[i - 1] !== "\\") {
      inSingleQuote = !inSingleQuote;
      continue;
    }
    if (inSingleQuote) continue;
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (depth < 0) {
      errors.push(`${fileName}: parêntese de fechamento excedente.`);
      break;
    }
  }
  if (depth !== 0) {
    errors.push(`${fileName}: parênteses desbalanceados (saldo ${depth}).`);
  }

  return errors;
}

function main() {
  const errors = [];

  if (!fs.existsSync(MIGRATIONS_DIR)) {
    console.error("Diretório supabase/migrations não encontrado.");
    process.exit(1);
  }

  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (migrationFiles.length === 0) {
    console.error("Nenhuma migration SQL encontrada.");
    process.exit(1);
  }

  let combinedMigrations = "";

  for (const file of migrationFiles) {
    const fullPath = path.join(MIGRATIONS_DIR, file);
    const content = fs.readFileSync(fullPath, "utf8");
    combinedMigrations += `\n${content}`;

    if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(file)) {
      errors.push(`${file}: nome deve seguir o padrão YYYYMMDDHHMMSS_descricao.sql.`);
    }

    errors.push(...checkBalancedDelimiters(file, content));

    if (/\bBYPASSRLS\b/i.test(content)) {
      errors.push(`${file}: uso proibido de BYPASSRLS detectado.`);
    }

    if (/\b(CREATE|ALTER|DROP)\s+(TABLE|FUNCTION|TRIGGER|POLICY)\s+(auth|storage|realtime)\./i.test(content)) {
      errors.push(`${file}: alteração proibida em schema interno do Supabase (auth/storage/realtime).`);
    }

    const topLevelSql = stripDollarQuotedBodies(stripSqlComments(content));
    if (/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im.test(topLevelSql)) {
      errors.push(`${file}: contém BEGIN/COMMIT/ROLLBACK de nível superior; migrations devem rodar juntas sob --single-transaction.`);
    }

    if (/\b(CREATE\s+(UNIQUE\s+)?INDEX\s+CONCURRENTLY|VACUUM|ALTER\s+SYSTEM)\b/i.test(topLevelSql)) {
      errors.push(`${file}: comando incompatível com execução em transação única (--single-transaction).`);
    }
  }

  for (const table of EXPECTED_PUBLIC_TABLES) {
    const rlsRegex = new RegExp(
      `ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
      "i",
    );
    if (!rlsRegex.test(combinedMigrations)) {
      errors.push(`RLS não habilitada para public.${table}.`);
    }
  }

  const fnBlocks = combinedMigrations.split(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+/i).slice(1);
  for (const block of fnBlocks) {
    const fnName = block.split("(")[0]?.trim() ?? "desconhecida";
    if (/SECURITY\s+DEFINER/i.test(block)) {
      const searchPathMatch = block.match(/SET\s+search_path\s*=\s*([^\r\n;]+)/i);
      if (!searchPathMatch) {
        errors.push(`Função SECURITY DEFINER ${fnName} sem SET search_path fixo.`);
      } else if (/\bpublic\b/i.test(searchPathMatch[1] ?? "")) {
        errors.push(
          `Função SECURITY DEFINER ${fnName} inclui schema gravável 'public' no search_path (${searchPathMatch[1]?.trim()}).`,
        );
      }
    }
  }

  for (const fn of [...EXPECTED_PRIVATE_FUNCTIONS, ...EXPECTED_SERVER_ONLY_PUBLIC_FUNCTIONS]) {
    const revokeRegex = new RegExp(
      `REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+${fn.replace(".", "\\.")}\\([^)]*\\)\\s+FROM\\s+PUBLIC,\\s*anon,\\s*authenticated`,
      "i",
    );
    if (!revokeRegex.test(combinedMigrations)) {
      errors.push(`Função ${fn} sem REVOKE ALL FROM PUBLIC, anon, authenticated.`);
    }
  }

  const revokeViewRegex =
    /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.storefront_variants_v\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i;
  if (!revokeViewRegex.test(combinedMigrations)) {
    errors.push(
      "View public.storefront_variants_v sem REVOKE ALL FROM PUBLIC, anon, authenticated.",
    );
  }

  if (fs.existsSync(TESTS_DIR)) {
    const testFiles = fs.readdirSync(TESTS_DIR).filter((f) => f.endsWith(".sql")).sort();
    for (const file of testFiles) {
      const content = fs.readFileSync(path.join(TESTS_DIR, file), "utf8");
      errors.push(...checkBalancedDelimiters(`tests/${file}`, content));
    }
  }

  if (errors.length > 0) {
    console.error("Falhas na validação estática SQL:");
    for (const err of errors) {
      console.error(`- ${err}`);
    }
    process.exit(1);
  }

  console.log(`Validação estática SQL concluída: ${migrationFiles.length} migrations e testes verificados sem erros.`);
}

main();
