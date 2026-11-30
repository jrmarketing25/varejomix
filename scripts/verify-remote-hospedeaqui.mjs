/**
 * Verificação 100% SOMENTE LEITURA da infraestrutura operacional remota
 * VarejoMix V2 na HospedeAqui (Auth, REST/PostgREST, Storage, RLS e prontidão de schema).
 * Nunca grava registros, nunca executa DDL e nunca imprime segredos.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const EXPECTED_ENDPOINT = "https://varejomix.ecee0f1d.vps.hospedeaqui.cloud";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error("Arquivo .env.local não encontrado.");
  }

  const parsed = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const eqIndex = line.indexOf("=");
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^['"]|['"]$/g, "");
    parsed[key] = val;
  }
  return parsed;
}

async function main() {
  const env = loadEnvLocal();
  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";

  assert.equal(
    supabaseUrl,
    EXPECTED_ENDPOINT,
    `NEXT_PUBLIC_SUPABASE_URL deve apontar exclusivamente para ${EXPECTED_ENDPOINT} (obtido: ${supabaseUrl || "VAZIO"})`,
  );
  assert.ok(anonKey.length > 20, "NEXT_PUBLIC_SUPABASE_ANON_KEY ausente em .env.local.");
  assert.ok(serviceRoleKey.length > 20, "SUPABASE_SERVICE_ROLE_KEY ausente em .env.local.");

  console.log("=== Verificação Remota Somente Leitura (HospedeAqui) ===");
  console.log(`Endpoint oficial: ${supabaseUrl}`);

  // 1. Healthchecks HTTP Auth, REST e Storage + bloqueio do schema private
  const [authRes, restRes, storageRes, privateRes] = await Promise.all([
    fetch(`${supabaseUrl}/auth/v1/health`, { headers: { apikey: anonKey } }),
    fetch(`${supabaseUrl}/rest/v1/`, { headers: { apikey: anonKey } }),
    fetch(`${supabaseUrl}/storage/v1/status`, { headers: { apikey: anonKey } }),
    fetch(`${supabaseUrl}/rest/v1/`, {
      headers: { apikey: anonKey, "Accept-Profile": "private" },
    }),
  ]);

  assert.equal(authRes.status, 200, `Auth health retornou HTTP ${authRes.status}`);
  assert.equal(restRes.status, 200, `REST OpenAPI retornou HTTP ${restRes.status}`);
  assert.equal(storageRes.status, 200, `Storage status retornou HTTP ${storageRes.status}`);
  assert.equal(
    privateRes.status,
    406,
    `Schema private deve retornar HTTP 406 (PGRST106), obtido ${privateRes.status}`,
  );
  console.log("HTTP Health: Auth=200 | REST=200 | Storage=200 | Accept-Profile:private=406");

  const anonClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  // 2. Leituras permitidas para anon e bloqueios obrigatórios de RLS/coluna
  for (const pubTable of [
    "categories",
    "brands",
    "products",
    "product_images",
    "storefront_variants_v",
  ]) {
    const res = await anonClient.from(pubTable).select("*", { count: "exact", head: true });
    assert.ok(!res.error, `Falha na leitura anônima de ${pubTable}: ${res.error?.message}`);
  }
  console.log("RLS Pública (anon): categories, brands, products, product_images, storefront_variants_v = OK");

  for (const restrictedTable of ["inventory_balances", "stock_movements", "admin_users"]) {
    const res = await anonClient
      .from(restrictedTable)
      .select("*", { count: "exact", head: true });
    assert.ok(
      Boolean(res.error),
      `FALHA DE SEGURANÇA: anon conseguiu consultar ${restrictedTable}`,
    );
  }

  const costProbe = await anonClient.from("product_variants").select("cost_cents").limit(1);
  assert.ok(
    Boolean(costProbe.error),
    "FALHA DE SEGURANÇA: anon conseguiu selecionar product_variants.cost_cents",
  );
  console.log("Bloqueio RLS/Colunas (anon): inventory_balances, stock_movements, admin_users, cost_cents = BLOQUEADOS");

  // 3. Contagens reais via service_role
  const tables = [
    "categories",
    "brands",
    "products",
    "product_variants",
    "product_images",
    "inventory_locations",
    "inventory_balances",
    "stock_movements",
    "admin_users",
    "admin_bootstrap_state",
  ];
  const counts = {};
  for (const table of tables) {
    const res = await adminClient.from(table).select("*", { count: "exact", head: true });
    assert.ok(!res.error, `Erro ao consultar ${table} com service_role: ${res.error?.message}`);
    counts[table] = res.count ?? 0;
  }
  console.log("Contagens reais remotas:", JSON.stringify(counts));

  // 4. Prontidão da Migration 0008 (somente leitura)
  const bucketsRes = await adminClient.storage.listBuckets();
  assert.ok(!bucketsRes.error, `Erro ao listar buckets Storage: ${bucketsRes.error?.message}`);
  const bucketIds = (bucketsRes.data ?? []).map((b) => b.id);
  const hasCatalogBucket = bucketIds.includes("catalog-media");

  const cat08Probe = await adminClient.from("categories").select("id, icon_name").limit(1);
  const prod08Probe = await adminClient.from("products").select("id, version").limit(1);
  const cols08Applied = !cat08Probe.error && !prod08Probe.error;

  console.log(
    `Migration 0008 remota: colunas=${cols08Applied ? "APPLIED" : "PENDING"} | bucket_catalog_media=${hasCatalogBucket ? "PRESENT" : "PENDING"}`,
  );
  console.log("Verificação remota concluída sem alterações.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
