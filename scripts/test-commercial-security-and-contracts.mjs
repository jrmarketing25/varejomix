/**
 * Testes não destrutivos de contratos, segurança operacional e isolamento de bundle
 * contra o servidor Next.js local + Supabase online da HospedeAqui.
 * Nenhuma escrita comercial é realizada nas tabelas do banco remoto.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const EXPECTED_ENDPOINT = "https://varejomix.ecee0f1d.vps.hospedeaqui.cloud";
const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:3013").replace(/\/+$/, "");

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  assert.ok(fs.existsSync(envPath), ".env.local não encontrado.");
  const out = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const eq = line.indexOf("=");
    out[line.slice(0, eq).trim()] = line
      .slice(eq + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
  }
  return out;
}

function walkJsFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      files.push(full);
    }
  }
  return files;
}

async function main() {
  const env = loadEnvLocal();

  // 1. Verificar ausência de ADMIN_BOOTSTRAP_SECRET e endpoint remoto oficial
  assert.equal(
    (env.ADMIN_BOOTSTRAP_SECRET ?? "").trim(),
    "",
    "ADMIN_BOOTSTRAP_SECRET deve estar ausente após o cadastro inicial.",
  );
  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  assert.equal(supabaseUrl, EXPECTED_ENDPOINT);

  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  assert.ok(anonKey.length > 20, "NEXT_PUBLIC_SUPABASE_ANON_KEY ausente.");
  assert.ok(serviceRoleKey.length > 20, "SUPABASE_SERVICE_ROLE_KEY ausente.");

  // 2. Verificar ausência total de segredos ou nomes de RPCs privilegiadas no bundle de browser (.next/static)
  const staticChunksDir = path.join(process.cwd(), ".next", "static");
  const chunkFiles = walkJsFiles(staticChunksDir);
  assert.ok(chunkFiles.length > 0, "Build .next/static ausente. Execute npm run build antes.");

  const forbiddenTerms = [
    serviceRoleKey,
    "SUPABASE_SERVICE_ROLE_KEY",
    "admin_create_inventory_location",
    "admin_stock_entry",
    "admin_stock_adjustment",
  ];
  for (const file of chunkFiles) {
    const content = fs.readFileSync(file, "utf8");
    for (const term of forbiddenTerms) {
      assert.ok(
        !content.includes(term),
        `VAZAMENTO DE SEGURANÇA: termo proibido encontrado no bundle cliente (${path.basename(file)})`,
      );
    }
  }
  console.log(`PASS client-bundle-scan (${chunkFiles.length} chunks sem segredos/RPCs internas)`);

  // 3. JWT forjado deve ser rejeitado (401 + Cache-Control no-store) em todas as APIs admin
  const forgedCookie = "sb-varejomix-auth-token=forged.invalid.jwt";
  const adminEndpoints = [
    { method: "GET", path: "/api/admin/users" },
    { method: "GET", path: "/api/admin/categories" },
    { method: "POST", path: "/api/admin/categories", body: "{}" },
    { method: "GET", path: "/api/admin/brands" },
    { method: "POST", path: "/api/admin/brands", body: "{}" },
    { method: "GET", path: "/api/admin/products" },
    { method: "POST", path: "/api/admin/products", body: "{}" },
    { method: "POST", path: "/api/admin/products/bulk", body: "{}" },
    { method: "GET", path: "/api/admin/inventory" },
    { method: "POST", path: "/api/admin/inventory/locations", body: "{}" },
    { method: "POST", path: "/api/admin/inventory/entry", body: "{}" },
    { method: "POST", path: "/api/admin/inventory/adjustment", body: "{}" },
    { method: "POST", path: "/api/admin/media/upload" },
  ];

  for (const endpoint of adminEndpoints) {
    const res = await fetch(`${BASE_URL}${endpoint.path}`, {
      method: endpoint.method,
      headers: {
        Cookie: forgedCookie,
        ...(endpoint.body ? { "Content-Type": "application/json" } : {}),
      },
      body: endpoint.body,
      redirect: "manual",
    });
    assert.equal(
      res.status,
      401,
      `${endpoint.method} ${endpoint.path} com cookie forjado retornou ${res.status} (esperado 401)`,
    );
    const cacheControl = (res.headers.get("cache-control") ?? "").toLowerCase();
    assert.ok(
      cacheControl.includes("no-store"),
      `${endpoint.method} ${endpoint.path} sem header Cache-Control no-store`,
    );
  }
  console.log(`PASS forged-jwt-rejected (${adminEndpoints.length} APIs retornaram 401 + no-store)`);

  // 4. Login inválido -> 400 e bootstrap bloqueado -> nunca 200/201
  const badLogin = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "invalido", password: "" }),
  });
  assert.equal(badLogin.status, 400, `Login malformado retornou ${badLogin.status} (esperado 400)`);

  const closedBootstrap = await fetch(`${BASE_URL}/api/admin/auth/bootstrap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.ok(
    closedBootstrap.status !== 200 && closedBootstrap.status !== 201,
    `Bootstrap não pode aceitar criação pós-instalação (status ${closedBootstrap.status})`,
  );
  console.log(`PASS auth-guards (login=400, bootstrap=${closedBootstrap.status})`);

  // 5. Busca e ordenação na vitrine pública sem vazamento de cost_cents
  const searchRes = await fetch(`${BASE_URL}/produtos?q=fone&sort=menor-preco`);
  assert.equal(searchRes.status, 200);
  const searchHtml = await searchRes.text();
  assert.ok(!searchHtml.includes("cost_cents"), "Vitrine /produtos vazou cost_cents.");
  console.log("PASS storefront-search (/produtos?q=fone&sort=menor-preco -> 200 sem cost_cents)");

  // 6. Bloqueio direto das 3 RPCs da Migration 0008 via anon client no Supabase remoto
  const anonClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const rpc1 = await anonClient.rpc("admin_create_inventory_location", {
    p_code: "CD-TEST",
    p_name: "Blocked",
    p_postal_code: "01001000",
  });
  assert.ok(rpc1.error, "anon não pode executar admin_create_inventory_location");

  const rpc2 = await anonClient.rpc("admin_stock_entry", {
    p_variant_id: "00000000-0000-0000-0000-000000000000",
    p_location_id: "00000000-0000-0000-0000-000000000000",
    p_quantity: 1,
    p_reference_type: "test",
    p_reference_id: null,
    p_idempotency_key: "anon-block-1",
    p_reason: "test",
    p_actor_user_id: "00000000-0000-0000-0000-000000000000",
  });
  assert.ok(rpc2.error, "anon não pode executar admin_stock_entry");

  const rpc3 = await anonClient.rpc("admin_stock_adjustment", {
    p_variant_id: "00000000-0000-0000-0000-000000000000",
    p_location_id: "00000000-0000-0000-0000-000000000000",
    p_quantity_delta: 1,
    p_reference_type: "test",
    p_reference_id: null,
    p_idempotency_key: "anon-block-2",
    p_reason: "test reason",
    p_actor_user_id: "00000000-0000-0000-0000-000000000000",
  });
  assert.ok(rpc3.error, "anon não pode executar admin_stock_adjustment");
  console.log("PASS remote-rpc-isolation (3 RPCs Migration 0008 bloqueadas para anon)");

  // 7. Estado remoto somente leitura (bootstrap completed + bucket catalog-media ativo)
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const { data: bootstrapRow, error: bootstrapErr } = await adminClient
    .from("admin_bootstrap_state")
    .select("status")
    .eq("id", true)
    .single();
  assert.ok(!bootstrapErr && bootstrapRow?.status === "completed", "Bootstrap remoto deve estar completed.");

  const { data: buckets, error: bucketErr } = await adminClient.storage.listBuckets();
  assert.ok(!bucketErr && buckets?.some((b) => b.id === "catalog-media"), "Bucket catalog-media deve existir.");
  console.log("PASS remote-operational-state (bootstrap=completed, bucket=catalog-media)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
